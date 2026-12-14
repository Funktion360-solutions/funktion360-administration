// Isolated HTTP contract harness. No real Supabase, credentials, or deployment.
// The production application is unmodified; only its test environment points to this mock.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {createHmac,randomUUID} from "node:crypto";
import {spawn} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
import {once} from "node:events";

const backend="http://127.0.0.1:3101";
const origin="http://127.0.0.1:3102";
const key="synthetic-ci-not-a-secret";
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,backend);
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,key);
const tokenMap=new Map();
const all=["service","platform","interface","docs","release"].map(x=>"development.read_demo_"+x);
const calls=[];
function session({aal="aal2",staff=true,module=true,grants=all,failResource=false}={}){
  const id=randomUUID();
  const user={id,aud:"authenticated",role:"authenticated",email:"fixture@example.invalid",app_metadata:{},user_metadata:{},created_at:"2026-01-01T00:00:00Z"};
  const exp=Math.floor(Date.now()/1000)+3600;
  const encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
  const unsigned=encode({alg:"HS256",typ:"JWT"})+"."+encode({sub:id,aud:"authenticated",role:"authenticated",aal,exp,iat:exp-3600,iss:backend+"/auth/v1",session_id:randomUUID()});
  const token=unsigned+"."+createHmac("sha256","local-test-key-not-a-secret").update(unsigned).digest("base64url");
  const actor={user,staff,module,grants:new Set(grants),failResource};
  tokenMap.set(token,actor);
  const stored={access_token:token,refresh_token:"fixture-refresh-"+id,token_type:"bearer",expires_at:exp,expires_in:3600,user};
  return {actor,cookie:"sb-127-auth-token=base64-"+encode(stored)};
}
const mock=createServer(async(req,res)=>{
  const reply=(status,data)=>{res.writeHead(status,{"content-type":"application/json","cache-control":"no-store"});res.end(JSON.stringify(data))};
  const path=new URL(req.url,backend).pathname;
  const actor=tokenMap.get((req.headers.authorization??"").replace(/^Bearer /,""));
  let body={};try{let raw="";for await(const chunk of req)raw+=chunk;if(raw)body=JSON.parse(raw)}catch{return reply(400,{message:"invalid request"})}
  if(path==="/auth/v1/logout")return reply(200,{});
  if(!actor)return reply(401,{code:"bad_jwt",message:"Synthetic unknown token"});
  if(path==="/auth/v1/user")return reply(200,actor.user);
  const rpc=path.split("/").at(-1);
  calls.push({actor:actor.user.id,rpc,permission:body.required_permission});
  if(rpc==="get_current_staff_status")return reply(200,actor.staff?[{staff_user_id:actor.user.id,display_name:"Synthetic Staff",email:actor.user.email,status:"active",roles:["fixture"]}]:[]);
  if(rpc==="get_crm_auth_policy")return reply(200,actor.staff?[{staff_mfa_required:true}]:[]);
  if(rpc==="current_user_has_permission"){
    const p=body.required_permission;
    if(actor.failResource && p!=="development.read")return reply(500,{code:"XX000",message:"Synthetic permission failure"});
    return reply(200,actor.staff&&(p==="development.read"?actor.module:actor.grants.has(p)));
  }
  return reply(404,{message:"Unimplemented mock endpoint"});
});
mock.listen(3101,"127.0.0.1");await once(mock,"listening");
let child;let output="";
async function start(enabled){
  output="";
  child=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port","3102"],{env:{...process.env,FUNCTION360_DEVELOPMENT_CENTER_PILOT:enabled?"true":"false"},stdio:["ignore","pipe","pipe"]});
  child.stdout.on("data",x=>output+=x);child.stderr.on("data",x=>output+=x);
  for(let i=0;i<60;i++){if(child.exitCode!==null)break;try{const r=await fetch(origin+"/login");if(r.status<500)return}catch{}await delay(500)}
  throw Error("Isolated Next server failed to start");
}
async function stop(){if(child&&child.exitCode===null){child.kill("SIGTERM");await once(child,"exit")}}
async function read(s,path="/development/center"){
  const response=await fetch(origin+path,{headers:{cookie:s.cookie},redirect:"manual"});
  return {status:response.status,location:response.headers.get("location")??"",cache:response.headers.get("cache-control")??"",html:await response.text()};
}
const tasks=["DEMO-101","DEMO-102","DEMO-103","DEMO-104","DEMO-105"];
function verifyPrivate(r){assert.doesNotMatch(r.cache,/\bpublic\b|\bs-maxage=[1-9]\d*/i);assert.match(r.cache,/no-store|private/i)}
function noTasks(r){for(const t of tasks)assert.ok(!r.html.includes(t),"Unexpected "+t)}
function redirectTo(r,path){assert.ok([307,308].includes(r.status)&&new URL(r.location,origin).pathname===path || r.status===200&&r.html.includes("NEXT_REDIRECT")&&r.html.includes(path),"Expected redirect "+path+" got "+r.status);noTasks(r)}
let passed=0;
function ok(name){passed++;console.log("PASS "+name)}
try{
  await start(true);
  const full=session();let r=await read(full);assert.equal(r.status,200);for(const t of tasks)assert.ok(r.html.includes(t),"Missing "+t);verifyPrivate(r);ok("full scope: all five demo products and private cache");
  const restricted=session({grants:["development.read_demo_docs"]});r=await read(restricted);assert.equal(r.status,200);assert.ok(r.html.includes("DEMO-104"));for(const t of tasks.filter(x=>x!=="DEMO-104"))assert.ok(!r.html.includes(t));verifyPrivate(r);ok("different user after warm cache: only permitted product");
  const empty=session({grants:[]});r=await read(empty);assert.equal(r.status,200);noTasks(r);assert.ok(r.html.includes("Ingen produkter"));verifyPrivate(r);ok("empty scope distinct from error");
  const forbidden=session({module:false});r=await read(forbidden,"/development/center?role=owner&allowedIds=demo-service");assert.equal(r.status,200);noTasks(r);assert.ok(r.html.includes("Adgang afvist"));assert.ok(!calls.some(x=>x.actor===forbidden.actor.user.id&&x.permission?.startsWith("development.read_demo_")));verifyPrivate(r);ok("module denial ignores client role and scope");
  const aal1=session({aal:"aal1"});r=await read(aal1);redirectTo(r,"/login/mfa");ok("MFA required for AAL1 session");
  const nonstaff=session({staff:false});r=await read(nonstaff);redirectTo(r,"/login");ok("nonstaff denied");
  const fault=session({failResource:true});r=await read(fault);assert.equal(r.status,200);noTasks(r);assert.ok(r.html.includes("Adgang afvist"));verifyPrivate(r);ok("resource RPC failure denies response");
  full.actor.grants=new Set(["development.read_demo_interface"]);r=await read(full);assert.equal(r.status,200);assert.ok(r.html.includes("DEMO-103"));for(const t of tasks.filter(x=>x!=="DEMO-103"))assert.ok(!r.html.includes(t));assert.ok(!r.html.includes("Serviceplatform"));verifyPrivate(r);ok("scope narrowed during warm cache");
  full.actor.module=false;r=await read(full);assert.equal(r.status,200);noTasks(r);assert.ok(r.html.includes("Adgang afvist"));verifyPrivate(r);ok("module revoked after warm cache");
  const explorerPath="/development/center/repositories";
  const repos=["service","platform","interface","docs","release"].map(x=>"fixture/demo-"+x);
  const explorerFull=session();r=await read(explorerFull,explorerPath);assert.equal(r.status,200);for(const n of repos)assert.ok(r.html.includes(n),"Missing "+n);assert.ok(r.html.includes("Repository Explorer"));verifyPrivate(r);ok("explorer full scope and evidence");
  r=await read(restricted,explorerPath);assert.equal(r.status,200);assert.ok(r.html.includes(repos[3]));for(const n of repos.filter(x=>x!==repos[3]))assert.ok(!r.html.includes(n));verifyPrivate(r);ok("explorer restricted scope after warm cache");
  r=await read(empty,explorerPath);assert.equal(r.status,200);assert.ok(r.html.includes("Ingen repositories"));for(const n of repos)assert.ok(!r.html.includes(n));verifyPrivate(r);ok("explorer empty scope");
  explorerFull.actor.module=false;r=await read(explorerFull,explorerPath+"?role=owner");assert.equal(r.status,200);assert.ok(r.html.includes("Adgang afvist"));for(const n of repos)assert.ok(!r.html.includes(n));verifyPrivate(r);ok("explorer revoked module no cached data");
  await stop();await start(false);
  const disabled=session();r=await read(disabled);assert.equal(r.status,200);noTasks(r);assert.ok(r.html.includes("Pilot deaktiveret"));assert.ok(!calls.some(x=>x.actor===disabled.actor.user.id&&x.permission?.startsWith("development.read")));verifyPrivate(r);ok("flag disabled: no module or resource permission lookup");
  r=await read(disabled,explorerPath);assert.equal(r.status,200);assert.ok(r.html.includes("Pilot deaktiveret"));for(const n of repos)assert.ok(!r.html.includes(n));verifyPrivate(r);ok("explorer disabled flag");
  console.log("Authenticated contract checks: "+passed+"/15");
}catch(error){console.error(error.message);console.error(output.slice(-3000));process.exitCode=1}
finally{await stop();mock.closeAllConnections();await new Promise(resolve=>mock.close(resolve))}
