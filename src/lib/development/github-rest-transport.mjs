// Node-only REST adapter; intentionally not wired to the active application.
// The host supplies a trusted, scope-bound installation token provider and fetch.
import {Buffer} from "node:buffer";
const origin="https://api.github.com";
const positive=x=>Number.isSafeInteger(x)&&x>0;
const repo=x=>typeof x==="string"&&x.length<=200&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(x)&&x.split("/").every(p=>p!=="."&&p!=="..");
const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
const suffix={repository:"",branches:"/branches",commits:"/commits",pulls:"/pulls",runs:"/actions/runs"};
const bad=()=>({status:422});
const denied=()=>({status:403});
const digits=x=>typeof x==="string"&&/^\d+$/.test(x)&&Number.isSafeInteger(Number(x));
function nextLink(raw,url,numericPath,page){
  if(raw===null)return false;
  if(!raw||raw.length>16384)throw Error("Invalid pagination");
  let next=false;
  for(const entry of raw.split(",")){
    const match=entry.trim().match(/^<([^>]+)>;\s*rel="(next|prev|first|last)"$/);
    if(!match)throw Error("Invalid pagination");
    if(match[2]!=="next")continue;
    if(next)throw Error("Duplicate next");
    const u=new URL(match[1]);
    if(u.origin!==origin||u.username||u.password||u.hash||![url.pathname,numericPath].includes(u.pathname))throw Error("Invalid pagination target");
    const expected=new URLSearchParams(url.search);expected.set("page",String(page+1));
    if([...u.searchParams].length!==[...expected].length||
       [...expected].some(([k,v])=>u.searchParams.getAll(k).length!==1||u.searchParams.get(k)!==v))throw Error("Invalid pagination parameters");
    next=true;
  }
  return next;
}
async function boundedJSON(response,maxBytes,signal){
  const length=response.headers.get("content-length");
  if(length!==null&&(!digits(length)||Number(length)>maxBytes))throw Error("Response too large");
  if(!response.body||!/^application\/(?:json|vnd\.github\+json)(?:;|$)/i.test(response.headers.get("content-type")??""))throw Error("Invalid body");
  const reader=response.body.getReader();
  const chunks=[];let total=0;
  try{
    while(true){
      signal?.throwIfAborted();
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.byteLength;if(total>maxBytes)throw Error("Response too large");
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
}
function discard(response){void response.body?.cancel().catch(()=>{})}
export function createGitHubRestTransport({installationId,repositories,getToken,fetchImpl,clock=Date.now,maxBytes=4*1024*1024}){
  if(!positive(installationId)||!Array.isArray(repositories)||repositories.length>100||
     repositories.some(r=>!repo(r?.name)||!positive(r.id))||
     new Set(repositories.map(r=>r.name.toLowerCase())).size!==repositories.length||
     new Set(repositories.map(r=>r.id)).size!==repositories.length||
     typeof getToken!=="function"||typeof fetchImpl!=="function"||typeof clock!=="function"||
     !positive(maxBytes)||maxBytes>16*1024*1024)throw new TypeError("Invalid REST configuration");
  const approved=new Map(repositories.map(r=>[r.name.toLowerCase(),{name:r.name,id:r.id}]));
  let retryAt=0;
  return async function transport({installationId:requestedInstallation,kind,repository,page,perPage,head,signal}={}){
    const target=repo(repository)?approved.get(repository.toLowerCase()):null;
    if(requestedInstallation!==installationId||!target||!Object.hasOwn(suffix,kind))return denied();
    if(kind!=="repository"&&(!positive(page)||page>10000||!positive(perPage)||perPage>100))return bad();
    if(kind==="commits"&&!sha(head))return bad();
    const now=clock();
    if(!Number.isFinite(now)||now<0)return bad();
    if(signal?.aborted)return {status:499};
    if(now<retryAt)return {status:429,retryAt};
    const url=new URL("/repos/"+target.name+suffix[kind],origin);
    if(kind!=="repository"){
      url.searchParams.set("per_page",String(perPage));url.searchParams.set("page",String(page));
      if(kind==="commits")url.searchParams.set("sha",head);
      if(kind==="pulls"){url.searchParams.set("state","all");url.searchParams.set("sort","updated");url.searchParams.set("direction","desc")}
    }
    let response;
    try{
      const credential=await getToken({installationId,repositoryId:target.id,signal});
      if(!credential||typeof credential.token!=="string"||!/^[-A-Za-z0-9_]{1,2048}$/.test(credential.token)||
         !Number.isFinite(credential.expiresAt)||credential.expiresAt<=clock()+1000)return {status:401};
      signal?.throwIfAborted();
      response=await fetchImpl(url.href,{method:"GET",redirect:"manual",cache:"no-store",signal,headers:{
        Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",Authorization:"Bearer "+credential.token
      }});
      signal?.throwIfAborted();
      const remaining=response.headers.get("x-ratelimit-remaining"),reset=response.headers.get("x-ratelimit-reset"),retry=response.headers.get("retry-after");
      const rateLimited=response.status===429||response.status===403&&(remaining==="0"||digits(retry));
      if(rateLimited){
        const t=clock();
        const candidates=[t+60000];
        if(digits(retry))candidates.push(t+Number(retry)*1000);
        if(remaining==="0"&&digits(reset))candidates.push(Number(reset)*1000);
        retryAt=Math.max(retryAt,...candidates);
        discard(response);return {status:429,retryAt};
      }
      if(response.status!==200){discard(response);return {status:response.status}}
      const body=await boundedJSON(response,maxBytes,signal);
      if(kind==="repository"){
        if(body?.id!==target.id||typeof body.full_name!=="string"||body.full_name.toLowerCase()!==target.name.toLowerCase())return denied();
        return {status:200,item:body};
      }
      let items=kind==="runs"?body?.workflow_runs:body;
      if(!Array.isArray(items)||items.length>perPage)return bad();
      if(kind==="runs"){
        if(!Number.isSafeInteger(body.total_count)||body.total_count<0||body.total_count<(page-1)*perPage+items.length)return bad();
        items=items.map(x=>({...x,event:["push","pull_request","workflow_dispatch","schedule"].includes(x.event)?x.event:"other"}));
      }
      const hasNext=nextLink(response.headers.get("link"),url,"/repositories/"+target.id+suffix[kind],page);
      if(kind==="runs"&&!hasNext&&body.total_count>(page-1)*perPage+items.length)return bad();
      // Never follow a Link URL. The engine requests the next canonical page.
      return {status:200,items,hasNext};
    }catch{if(response)discard(response);return {status:signal?.aborted?499:502}}
  };
}
