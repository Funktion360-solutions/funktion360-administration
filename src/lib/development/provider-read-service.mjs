// Server-host contract. One instance per approved installation; no shared/global cache.
import {performance} from "node:perf_hooks";
const validName=x=>typeof x==="string"&&x.length<=200&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(x)&&x.split("/").every(p=>p!=="."&&p!=="..");
const positive=x=>Number.isSafeInteger(x)&&x>0;
const empty=(state,reason)=>({state,reason,repositories:[],observedAt:null,cache:"none"});
export function createProviderReadService({installationId,allowedRepositories,authorize,checkSource,readProvider,clock=Date.now,ttlMs=60000,maxEntries=32,checkTimeoutMs=3000,readTimeoutMs=35000}){
 if(!positive(installationId)||!Array.isArray(allowedRepositories)||allowedRepositories.length>100||!allowedRepositories.every(validName)||new Set(allowedRepositories.map(x=>x.toLowerCase())).size!==allowedRepositories.length||
 ![authorize,checkSource,readProvider,clock].every(x=>typeof x==="function")||![ttlMs,maxEntries,checkTimeoutMs,readTimeoutMs].every(positive)||maxEntries>256||ttlMs>300000||checkTimeoutMs>10000||readTimeoutMs>120000)throw TypeError("Invalid provider service configuration");
 const approved=new Map(allowedRepositories.map(x=>[x.toLowerCase(),x]));
 const cache=new Map();
 let generation=0;
 function invalidate(){generation++;cache.clear()}
 async function bounded(fn,ms){
   const controller=new AbortController();let timer;
   try{return await Promise.race([Promise.resolve().then(()=>fn(controller.signal)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("timeout")),ms)})])}
   finally{clearTimeout(timer);controller.abort()}
 }
 async function scope(context){
   try{
     const a=await bounded(signal=>authorize(context,{signal}),checkTimeoutMs);
     if(a?.authorized!==true||a.installationId!==installationId||!Array.isArray(a.repositories)||!a.repositories.every(validName)||a.repositories.some(n=>!approved.has(n.toLowerCase()))||new Set(a.repositories.map(n=>n.toLowerCase())).size!==a.repositories.length)return null;
     return a.repositories.map(n=>approved.get(n.toLowerCase())).sort();
   }catch{return null}
 }
 async function source(names){
   try{return await bounded(signal=>checkSource({installationId,repositories:[...names],signal}),checkTimeoutMs)===true}catch{return false}
 }
 function valid(result,names,now){
   return result?.state==="fresh"&&Array.isArray(result.repositories)&&result.repositories.length===names.length&&
     result.repositories.every(r=>validName(r?.name))&&
     JSON.stringify(result.repositories.map(r=>r.name.toLowerCase()).sort())===JSON.stringify(names.map(n=>n.toLowerCase()).sort())&&
     typeof result.observedAt==="string"&&Number.isFinite(Date.parse(result.observedAt))&&Date.parse(result.observedAt)<=now&&now-Date.parse(result.observedAt)<=ttlMs;
 }
 async function read(context){
   const start=performance.now();
   const scopeBefore=await scope(context);
   if(!scopeBefore)return empty("denied","user-access");
   const key=JSON.stringify(scopeBefore),epoch=generation;
   if(!await source(scopeBefore)){invalidate();return empty("denied","source-access")}
   if(epoch!==generation)return empty("denied","source-access");
   const now=clock();
   if(!Number.isFinite(now)||now<0){invalidate();return empty("unavailable","clock")}
   const entry=cache.get(key);
   let candidate,hit=false;
   if(entry&&now>=entry.checkedAt&&now-entry.checkedAt<=ttlMs&&valid(entry.result,scopeBefore,now)){candidate=entry.result;hit=true}
   else{
     cache.delete(key);
     try{candidate=await bounded(signal=>readProvider([...scopeBefore],{signal}),readTimeoutMs)}
     catch{invalidate();return empty("unavailable","provider")}
     if(candidate?.state==="denied"){invalidate();return empty("denied","source-access")}
     if(!valid(candidate,scopeBefore,clock())){invalidate();return empty("unavailable","provider")}
     try{candidate=structuredClone(candidate)}catch{invalidate();return empty("unavailable","provider")}
   }
   if(!await source(scopeBefore)){invalidate();return empty("denied","source-access")}
   const scopeAfter=await scope(context);
   if(!scopeAfter||JSON.stringify(scopeAfter)!==key)return empty("denied","user-access");
   if(epoch!==generation)return empty("denied","source-access");
   const finished=clock();
   if(!Number.isFinite(finished)||finished<now||!valid(candidate,scopeBefore,finished)||performance.now()-start>readTimeoutMs+4*checkTimeoutMs){invalidate();return empty("unavailable","expired")}
   if(!hit){
     cache.set(key,{result:structuredClone(candidate),checkedAt:finished});
     while(cache.size>maxEntries)cache.delete(cache.keys().next().value);
   }
   return {...structuredClone(candidate),cache:hit?"hit":"miss"};
 }
 return {read,invalidate};
}
