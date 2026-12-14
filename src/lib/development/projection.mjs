// Pure synthetic projection pilot. Caller MUST authenticate and authorize server-side.
const sha = x => typeof x === "string" && /^[a-f0-9]{40}$/.test(x);
const str = x => typeof x === "string" && x.length > 0 && x.length <= 240;
const id = x => str(x) && /^[a-zA-Z0-9_-]+$/.test(x);
const priorities = ["P0","P1","P2","P3"];
const integer = x => Number.isInteger(x) && x >= 1 && x <= 5;
const taskValid = t => t && id(t.id) && str(t.title) && priorities.includes(t.priority) &&
  [t.impact,t.urgency,t.unlocks,t.effort].every(integer) && typeof t.blocked === "boolean" &&
  str(t.accept) && str(t.reason);
const productValid = p => p && id(p.id) && str(p.name) &&
  ["planned","implemented","tested","deployed"].includes(p.stage) &&
  ["unknown","success","failure"].includes(p.ci) &&
  (p.repo === null || str(p.repo)) && (p.head === null || sha(p.head)) &&
  Array.isArray(p.dependencies) && p.dependencies.every(id) && taskValid(p.task);
const unavailable = () => ({status:503,body:{state:"unavailable",products:[],queue:[],recommendation:null}});
export function project(snapshot, access, {now=Date.now(),sourceError=false}={}) {
  if (!access || access.authorized !== true || access.revoked !== false ||
      !Array.isArray(access.allowedIds) || !access.allowedIds.every(id))
    return {status:403,body:{error:"forbidden"}};
  if (!snapshot || snapshot.schemaVersion !== 1 || !sha(snapshot.sourceSha) ||
      typeof snapshot.observedAt !== "string" || !Array.isArray(snapshot.products) ||
      !snapshot.products.every(productValid)) return unavailable();
  const elapsed = now-Date.parse(snapshot.observedAt);
  if (!Number.isFinite(elapsed) || elapsed < 0) return unavailable();
  const ids = new Set(snapshot.products.map(p=>p.id));
  const taskIds = new Set(snapshot.products.map(p=>p.task.id));
  if (ids.size !== snapshot.products.length || taskIds.size !== snapshot.products.length ||
      snapshot.products.some(p=>p.dependencies.some(d=>!ids.has(d)))) return unavailable();
  const state = sourceError || elapsed > 3600000 ? "stale" : "fresh";
  const allowed = new Set(access.allowedIds);
  const products = snapshot.products.filter(p=>allowed.has(p.id)).map(p=>{
    const t=p.task;
    return {id:p.id,name:p.name,stage:p.stage,ci:p.ci,repo:p.repo,head:p.head,
      dependencies:p.dependencies.filter(d=>allowed.has(d)),
      task:{id:t.id,title:t.title,priority:t.priority,blocked:t.blocked,accept:t.accept,reason:t.reason,
        score:4*t.impact+3*t.urgency+2*t.unlocks-t.effort}};
  });
  const queue=products.filter(p=>!p.task.blocked).map(p=>({...p.task,productId:p.id}))
    .sort((a,b)=>priorities.indexOf(a.priority)-priorities.indexOf(b.priority)||b.score-a.score||a.id.localeCompare(b.id));
  return {status:200,body:{schemaVersion:1,sourceSha:snapshot.sourceSha,observedAt:snapshot.observedAt,
    ageMinutes:Math.floor(elapsed/60000),state,products,queue,recommendation:state==="fresh"?queue[0]??null:null}};
}
