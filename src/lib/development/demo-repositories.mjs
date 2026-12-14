// Fictional repository metadata for the gated Administration pilot, never live GitHub.
import {createHash} from "node:crypto";
import {DEMO_PRODUCT_IDS} from "./demo-catalog.mjs";
import {createGitHubDataEngine} from "./github-data-engine.mjs";
export const DEMO_INSTALLATION=1;
export const demoRepositories=Object.freeze(DEMO_PRODUCT_IDS.map(id=>"fixture/"+id));
export const repositoryForProduct=id=>"fixture/"+id;
const hash=x=>createHash("sha1").update("synthetic:"+x).digest("hex");
const time="2026-01-01T10:00:00Z";
const status=["failure",null,"success","success",null];
const transport=async({repository,kind,page,perPage})=>{
 const index=demoRepositories.indexOf(repository);
 if(index<0)return {status:404};
 const head=hash(repository+":main"),feature=hash(repository+":feature");
 if(kind==="repository")return {status:200,item:{id:index+1,full_name:repository,visibility:"private",default_branch:"main",archived:false}};
 const lists={
 branches:[{name:"main",commit:{sha:head},protected:true},{name:"feature/pilot",commit:{sha:feature},protected:false}],
 commits:[{sha:head,commit:{committer:{date:time}}},{sha:hash(repository+":previous"),commit:{committer:{date:time}}}],
 pulls:[{number:index+1,head:{sha:feature},state:"open",draft:true,updated_at:time}],
 runs:status[index]?[{id:index+100,workflow_id:index+1,head_sha:head,status:"completed",conclusion:status[index],event:"push",updated_at:time}]:[]
 };
 if(!Object.hasOwn(lists,kind))return {status:422};
 const rows=lists[kind],start=(page-1)*perPage;
 return {status:200,items:rows.slice(start,start+perPage),hasNext:start+perPage<rows.length};
};
export const readDemoRepositories=createGitHubDataEngine({installationId:DEMO_INSTALLATION,allowedRepositories:demoRepositories,transport,checkInstallation:async()=>true,historyPages:2});
