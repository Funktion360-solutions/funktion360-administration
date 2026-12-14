// Offline, injected transport contract. Not connected to the active DAL or GitHub.
import {performance} from "node:perf_hooks";
const repoPattern=/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const repoName=x=>typeof x==="string"&&x.length<=200&&repoPattern.test(x)&&x.split("/").every(p=>p!=="."&&p!=="..");
const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
const positive=x=>Number.isSafeInteger(x)&&x>0;
const ref=x=>typeof x==="string"&&x.length>0&&x.length<=240&&[...x].every(c=>c.charCodeAt(0)>32&&c.charCodeAt(0)!==127);
const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T/.test(x)&&Number.isFinite(Date.parse(x));
const unique=(rows,key)=>new Set(rows.map(key)).size===rows.length;
class SourceError extends Error {constructor(kind){super(kind);this.kind=kind}}
const fail=kind=>{throw new SourceError(kind)};
const requireValid=ok=>{if(!ok)fail("invalid-source")};
const empty=(state,reason)=>({state,reason,repositories:[],observedAt:null});
const states=["queued","in_progress","completed","waiting","requested","pending"];
const conclusions=["success","failure","cancelled","skipped","neutral","timed_out","action_required","stale","startup_failure"];
const safeRepo=x=>{requireValid(x&&repoName(x.full_name)&&["public","private","internal"].includes(x.visibility)&&
  (x.default_branch===null||ref(x.default_branch))&&typeof x.archived==="boolean");return {name:x.full_name,visibility:x.visibility,defaultBranch:x.default_branch,archived:x.archived,repositoryId:positive(x.id)?x.id:null}};
const safeBranch=x=>{requireValid(x&&ref(x.name)&&sha(x.commit?.sha)&&typeof x.protected==="boolean");return {name:x.name,head:x.commit.sha,protected:x.protected}};
const safeCommit=x=>{requireValid(x&&sha(x.sha)&&date(x.commit?.committer?.date));return {sha:x.sha,committedAt:x.commit.committer.date}};
const safePull=x=>{requireValid(x&&positive(x.number)&&sha(x.head?.sha)&&["open","closed"].includes(x.state)&&typeof x.draft==="boolean"&&date(x.updated_at));return {number:x.number,head:x.head.sha,state:x.state,draft:x.draft,updatedAt:x.updated_at}};
const safeRun=x=>{requireValid(x&&positive(x.id)&&positive(x.workflow_id)&&sha(x.head_sha)&&states.includes(x.status)&&
  (x.status==="completed"?conclusions.includes(x.conclusion):x.conclusion===null)&&["push","pull_request","workflow_dispatch","schedule","other"].includes(x.event)&&date(x.updated_at));return {id:x.id,workflowId:x.workflow_id,head:x.head_sha,status:x.status,conclusion:x.conclusion,event:x.event,updatedAt:x.updated_at}};

function summarizeRuns(runs,head){
  const relevant=runs.filter(r=>r.head===head&&r.event==="push");
  const latest=new Map();
  for(const r of relevant){const prior=latest.get(r.workflowId);if(!prior||Date.parse(r.updatedAt)>Date.parse(prior.updatedAt)||r.updatedAt===prior.updatedAt&&r.id>prior.id)latest.set(r.workflowId,r)}
  const observed=[...latest.values()];
  const state=!observed.length?"unknown":observed.some(r=>r.status==="completed"&&["failure","timed_out","action_required","startup_failure"].includes(r.conclusion))?"observed_failure":
    observed.some(r=>r.status!=="completed")?"pending":observed.every(r=>r.conclusion==="success")?"observed_success":"inconclusive";
  return {state,observedWorkflows:observed.length,requiredChecksVerified:false,releaseVerified:false};
}

// transport receives fixed operation identifiers, never caller-controlled URLs.
// checkInstallation must be a trusted, current authorization check for the exact scope.
export function createGitHubDataEngine({installationId,allowedRepositories,transport,checkInstallation,clock=Date.now,maxPages=10,perPage=100,maxRepositories=20,timeoutMs=5000,maxRequests=200,totalTimeoutMs=30000,historyPages=null}){
  if(!positive(installationId)||!Array.isArray(allowedRepositories)||!allowedRepositories.every(repoName)||!unique(allowedRepositories,x=>x.toLowerCase())||
     typeof transport!=="function"||typeof checkInstallation!=="function"||typeof clock!=="function"||
     !positive(maxPages)||maxPages>50||!positive(perPage)||perPage>100||!positive(maxRepositories)||maxRepositories>100||
     allowedRepositories.length>maxRepositories||!positive(timeoutMs)||timeoutMs>60000||
     !positive(maxRequests)||maxRequests>2000||!positive(totalTimeoutMs)||totalTimeoutMs>120000||(historyPages!==null&&(!positive(historyPages)||historyPages>maxPages)))throw new TypeError("Invalid provider configuration");
  const approved=new Map(allowedRepositories.map(n=>[n.toLowerCase(),n]));
  return async function read(requestedRepositories,{signal:externalSignal}={}){
    if(!Array.isArray(requestedRepositories)||requestedRepositories.length>maxRepositories||!requestedRepositories.every(repoName)||
       !unique(requestedRepositories,x=>x.toLowerCase())||requestedRepositories.some(n=>!approved.has(n.toLowerCase())))return empty("denied","scope");
    const scope=requestedRepositories.map(n=>approved.get(n.toLowerCase()));
    const controller=new AbortController();
    const signal=controller.signal;
    const abort=()=>controller.abort();
    if(externalSignal?.aborted)return empty("unavailable","cancelled");
    externalSignal?.addEventListener("abort",abort,{once:true});
    const deadline=performance.now()+totalTimeoutMs;
    let requests=0;
    async function bounded(fn){
      if(signal.aborted)fail("cancelled");
      const remaining=deadline-performance.now();
      if(remaining<=0)fail("timeout");
      let timer;
      try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new SourceError("timeout")),Math.min(timeoutMs,remaining))})])}
      finally{clearTimeout(timer)}
    }
    const authorize=async()=>{try{if(await bounded(()=>checkInstallation({installationId,repositories:[...scope],signal}))!==true)fail("source-access")}catch{fail("source-access")}};
    const request=async(kind,repository,extra={})=>{
      if(++requests>maxRequests)fail("request-budget");
      let x;try{x=await bounded(()=>transport({installationId,kind,repository,signal,...extra}))}catch(e){if(e instanceof SourceError)throw e;fail("transport")}
      requireValid(x&&Number.isInteger(x.status));
      if([401,403,404].includes(x.status))fail("source-access");
      if(x.status===429)fail("rate-limit");
      if(x.status>=500&&x.status<=599)fail("upstream");
      if(x.status!==200)fail("invalid-source");
      return x;
    };
    const pages=async(kind,repository,normalize,key,extra={})=>{
      const rows=[];
      const limit=kind==="branches"||historyPages===null?maxPages:historyPages;
      for(let page=1;page<=limit;page++){
        const x=await request(kind,repository,{...extra,page,perPage});
        requireValid(Array.isArray(x.items)&&x.items.length<=perPage&&typeof x.hasNext==="boolean"&&(!x.hasNext||x.items.length>0));
        rows.push(...x.items.map(normalize));
        requireValid(unique(rows,key));
        if(!x.hasNext)return {rows,coverage:"complete"};
        if(kind!=="branches"&&historyPages!==null&&page===limit)return {rows,coverage:"windowed"};
      }
      fail("pagination-limit");
    };
    try{
      await authorize();
      const repositories=[];
      for(const name of scope){
        const meta=safeRepo((await request("repository",name)).item);
        if(meta.name.toLowerCase()!==name.toLowerCase())fail("source-access");
        const branchResult=await pages("branches",name,safeBranch,b=>b.name);
        const branches=branchResult.rows;
        const defaultHead=branches.find(b=>b.name===meta.defaultBranch)?.head??null;
        if(branches.length&&!defaultHead)fail("invalid-source");
        const commitResult=defaultHead?await pages("commits",name,safeCommit,c=>c.sha,{head:defaultHead}):{rows:[],coverage:"complete"};
        const commits=commitResult.rows;
        if(defaultHead&&commits[0]?.sha!==defaultHead)fail("invalid-source");
        const pullResult=await pages("pulls",name,safePull,p=>p.number);
        const runResult=await pages("runs",name,safeRun,r=>r.id);
        const pulls=pullResult.rows,runs=runResult.rows;
        // No supplied URLs, titles, user identities, commit messages, bodies or tokens are projected.
        repositories.push({...meta,defaultHead,branches,commits,pulls,runs,coverage:{branches:branchResult.coverage,commits:commitResult.coverage,pulls:pullResult.coverage,runs:runResult.coverage},ci:summarizeRuns(runs,defaultHead)});
      }
      // Re-read identity and branch heads after the collection. This detects drift, not an atomic snapshot.
      for(const row of repositories){
        const meta=safeRepo((await request("repository",row.name)).item);
        if(meta.name!==row.name||meta.repositoryId!==row.repositoryId||meta.visibility!==row.visibility)fail("source-access");
        if(meta.defaultBranch!==row.defaultBranch||meta.archived!==row.archived)fail("source-changed");
        const latest=(await pages("branches",row.name,safeBranch,b=>b.name)).rows;
        const canonical=rows=>JSON.stringify([...rows].sort((a,b)=>a.name.localeCompare(b.name)));
        if(canonical(latest)!==canonical(row.branches))fail("source-changed");
      }
      await authorize();
      if(signal.aborted)fail("cancelled");
      const now=clock();requireValid(Number.isFinite(now)&&now>=0&&now<=8640000000000000);
      return {state:"fresh",reason:null,repositories,observedAt:new Date(now).toISOString()};
    }catch(e){const kind=signal.aborted?"cancelled":e instanceof SourceError?e.kind:"invalid-source";return empty(kind==="source-access"?"denied":"unavailable",kind)}
    finally{externalSignal?.removeEventListener("abort",abort);controller.abort()}
  };
}
