// Consume only the result of the trusted read service. Not an authorization boundary.
const empty = state => ({state,source:null,summary:null,products:[],queue:[],recommendation:null});
export function toCommandCenterView(result) {
  if (result?.status === 404) return empty("disabled");
  if (result?.status === 403) return empty("denied");
  if (result?.status !== 200 || !["fresh","stale"].includes(result.body?.state) ||
      !Array.isArray(result.body.products) || !Array.isArray(result.body.queue)) return empty("unavailable");
  const b=result.body;
  const products=b.products.map(p=>({
    id:p.id,name:p.name,stage:p.stage,ci:p.ci,dependencies:[...p.dependencies],
    task:{id:p.task.id,title:p.task.title,priority:p.task.priority,blocked:p.task.blocked,
      reason:p.task.reason,accept:p.task.accept,score:p.task.score}
  }));
  const byId=new Map(products.map(p=>[p.id,p]));
  const queue=b.queue.flatMap(t=>{
    const p=byId.get(t.productId);
    return p && !p.task.blocked && p.task.id===t.id ? [{...p.task,productId:p.id,productName:p.name}] : [];
  });
  const first=queue[0]??null;
  return {
    state:b.state,
    source:{fixtureId:b.sourceSha,observedAt:b.observedAt,ageMinutes:b.ageMinutes},
    summary:{products:products.length,ready:queue.length,blocked:products.filter(p=>p.task.blocked).length,
      failedCi:products.filter(p=>p.ci==="failure").length},
    products,queue,
    recommendation:b.state==="fresh" && first && b.recommendation?.id===first.id &&
      b.recommendation?.productId===first.productId ? first : null
  };
}
