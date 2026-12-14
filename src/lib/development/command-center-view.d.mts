export type CenterState = "fresh" | "stale" | "denied" | "unavailable" | "disabled";
export type CenterTask = {
  id:string; title:string; priority:"P0"|"P1"|"P2"|"P3"; blocked:boolean;
  reason:string; accept:string; score:number;
};
export type CenterProduct = {
  id:string; name:string; stage:"planned"|"implemented"|"tested"|"deployed";
  ci:"unknown"|"success"|"failure"; dependencies:string[]; task:CenterTask;
};
export type QueueTask = CenterTask & {productId:string;productName:string};
export type CenterView = {
  state:CenterState;
  source:{fixtureId:string;observedAt:string;ageMinutes:number}|null;
  summary:{products:number;ready:number;blocked:number;failedCi:number}|null;
  products:CenterProduct[]; queue:QueueTask[]; recommendation:QueueTask|null;
};
export function toCommandCenterView(result:unknown):CenterView;
