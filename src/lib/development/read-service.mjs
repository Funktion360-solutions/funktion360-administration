// Node-only synthetic pilot. The host must supply trusted per-request authorization.
import { setTimeout as delay } from "node:timers/promises";
import { project } from "./projection.mjs";

const denied = () => ({status:403,body:{error:"forbidden"}});
const unavailable = () => project(null,{authorized:true,revoked:false,allowedIds:[]});
const scopeValid = a => a?.authorized === true && a.revoked === false &&
  Array.isArray(a.allowedIds) && a.allowedIds.every(x=>typeof x==="string" && /^[a-zA-Z0-9_-]+$/.test(x) && x.length<=240);
const validTime = n => Number.isFinite(n) && n>=0;

export function createReadService({authorize,loadSnapshot,clock=Date.now,refreshMs=300000,maxAgeMs=86400000,timeoutMs=5000}) {
  if (![authorize,loadSnapshot,clock].every(fn=>typeof fn==="function") ||
      ![refreshMs,maxAgeMs,timeoutMs].every(n=>Number.isSafeInteger(n)&&n>0) || refreshMs>maxAgeMs) throw new TypeError("Invalid service configuration");
  let cache=null;
  let generation=0;
  let latestAttempt=0;
  async function check(context) {
    try { const a=await authorize(context); return scopeValid(a)?{authorized:true,revoked:false,allowedIds:[...a.allowedIds]}:null; }
    catch { return null; }
  }
  async function load() {
    const controller=new AbortController();
    try {
      return await Promise.race([
        Promise.resolve().then(()=>loadSnapshot({signal:controller.signal})),
        delay(timeoutMs,undefined,{signal:controller.signal}).then(()=>{throw new Error("Source timeout")})
      ]);
    } finally { controller.abort(); }
  }
  return async function read(context) {
    if (!await check(context)) return denied();
    const started=clock();
    if (!validTime(started)) return unavailable();
    let sourceError=false;
    if (!cache || started<cache.checkedAt || started-cache.checkedAt>=refreshMs || cache.failed) {
      const attempt=++generation;
      try {
        const candidate=structuredClone(await load());
        const now=clock();
        if (!validTime(now) || project(candidate,{authorized:true,revoked:false,allowedIds:[]},{now}).status!==200 || now-Date.parse(candidate.observedAt)>maxAgeMs) throw new Error("Invalid snapshot");
        if (attempt>=latestAttempt) {
          latestAttempt=attempt;
          if (!cache || Date.parse(candidate.observedAt)>=Date.parse(cache.snapshot.observedAt)) cache={snapshot:candidate,checkedAt:now,failed:false};
          else { cache={...cache,failed:true}; sourceError=true; }
        }
      } catch {
        sourceError=true;
        if (attempt>=latestAttempt) { latestAttempt=attempt; if(cache) cache={...cache,failed:true}; }
      }
    }
    // Re-check after async load: never use a previously granted scope to return data.
    const access=await check(context);
    if (!access) return denied();
    const now=clock();
    if (!validTime(now) || !cache || now-Date.parse(cache.snapshot.observedAt)>maxAgeMs) return unavailable();
    return project(cache.snapshot,access,{now,sourceError:sourceError||cache.failed});
  };
}
