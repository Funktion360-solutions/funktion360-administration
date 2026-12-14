import {test} from "node:test";
import assert from "node:assert/strict";
import {createDemoSnapshot,DEMO_PRODUCT_IDS,demoResourcePermission,resolveDemoAccess} from "../src/lib/development/demo-catalog.mjs";
import {project} from "../src/lib/development/projection.mjs";
import {toCommandCenterView} from "../src/lib/development/command-center-view.mjs";

const now=Date.parse("2026-01-01T10:00:00Z");
const snapshot=createDemoSnapshot(now);
const auth=ids=>({authorized:true,revoked:false,allowedIds:ids});
const view=(ids=DEMO_PRODUCT_IDS,opts={})=>toCommandCenterView(project(snapshot,auth(ids),{now,...opts}));
test("fixture is valid, synthetic and hash stable",()=>{
  assert.equal(project(snapshot,auth(DEMO_PRODUCT_IDS),{now}).status,200);
  assert.match(snapshot.sourceSha,/^[a-f0-9]{40}$/);
  assert.equal(createDemoSnapshot(now+1000).sourceSha,snapshot.sourceSha);
  assert.ok(snapshot.products.every(p=>p.name.startsWith("Demo")&&p.repo===null&&p.head===null));
});
test("fixture snapshots cannot mutate future reads",()=>{const p=createDemoSnapshot(now);p.products[0].name="changed";assert.notEqual(createDemoSnapshot(now).products[0].name,"changed")});
test("module denial checks no resource permission",async()=>{let calls=0;assert.equal(await resolveDemoAccess({checkModule:async()=>false,checkResource:async()=>{calls++;return true}}),null);assert.equal(calls,0)});
test("scope uses explicit resource permission only",async()=>{const a=await resolveDemoAccess({checkModule:async()=>true,checkResource:async key=>key===demoResourcePermission("demo-docs")});assert.deepEqual(a.allowedIds,["demo-docs"])});
test("module allowed with zero grants yields empty scope",async()=>{const a=await resolveDemoAccess({checkModule:async()=>true,checkResource:async()=>false});assert.deepEqual(a.allowedIds,[])});
test("resource error or nonboolean denies entire read",async()=>{for(const checkResource of [async()=>{throw Error("x")},async()=>null])assert.equal(await resolveDemoAccess({checkModule:async()=>true,checkResource}),null)});
test("unknown resource key rejected",()=>assert.throws(()=>demoResourcePermission("actual-private-id")));
test("recommendation priority and acceptance",()=>{const x=view();assert.equal(x.recommendation.id,"DEMO-101");assert.ok(x.recommendation.accept);assert.deepEqual(x.summary,{products:5,ready:3,blocked:2,failedCi:1})});
test("scoped view never counts hidden rows",()=>{const x=view(["demo-interface"]);assert.deepEqual(x.summary,{products:1,ready:0,blocked:1,failedCi:0});assert.deepEqual(x.products[0].dependencies,[]);assert.equal(x.recommendation,null)});
test("empty scope separate from unavailable",()=>{assert.equal(view([]).state,"fresh");assert.equal(view([]).summary.products,0);assert.equal(toCommandCenterView({status:503}).summary,null)});
test("stale view retains history but no recommendation",()=>{const x=view(DEMO_PRODUCT_IDS,{sourceError:true});assert.equal(x.state,"stale");assert.equal(x.queue.length,3);assert.equal(x.recommendation,null)});
test("denied or disabled result exposes no body data",()=>{for(const status of [403,404,503]){const x=toCommandCenterView({status,body:{secret:"private",products:snapshot.products}});assert.equal(x.source,null);assert.deepEqual(x.products,[]);assert.ok(!JSON.stringify(x).includes("private"))}});
test("view filters injected queue rows not within product scope",()=>{const result=project(snapshot,auth(["demo-docs"]),{now});result.body.queue.push({id:"DEMO-101",productId:"demo-service",title:"hidden"});assert.equal(toCommandCenterView(result).queue.length,1)});
test("scoped fixture free text does not name a hidden dependency",()=>{const x=view(["demo-interface"]);assert.ok(!JSON.stringify(x).includes("Serviceplatform"))});
