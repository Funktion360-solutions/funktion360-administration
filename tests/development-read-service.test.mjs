import {test} from "node:test";
import assert from "node:assert/strict";
import {createReadService} from "../src/lib/development/read-service.mjs";
import {fixture} from "./fixtures/development-catalog.mjs";
const epoch=Date.parse(fixture.observedAt);
const access=ids=>({authorized:true,revoked:false,allowedIds:ids});
function setup(){
  let now=epoch+1000, calls=0, policy=access(["demo-a","demo-b"]), source=async()=>fixture;
  const read=createReadService({authorize:async()=>typeof policy==="function"?policy():policy,loadSnapshot:async o=>{calls++;return source(o)},clock:()=>now,refreshMs:1000,maxAgeMs:7200000,timeoutMs:20});
  return {read,calls:()=>calls,time:n=>{now=n},policy:p=>{policy=p},source:s=>{source=s}};
}
test("denied does not load source",async()=>{const s=setup();s.policy(null);assert.equal((await s.read({})).status,403);assert.equal(s.calls(),0)});
test("auth errors fail closed",async()=>{const s=setup();s.policy(()=>{throw Error("internal")});assert.equal((await s.read({})).status,403);assert.equal(s.calls(),0)});
test("shared cache never shares projected scope",async()=>{const s=setup();s.policy(access(["demo-a"]));assert.deepEqual((await s.read({})).body.products.map(p=>p.id),["demo-a"]);s.policy(access(["demo-b"]));assert.deepEqual((await s.read({})).body.products.map(p=>p.id),["demo-b"]);assert.equal(s.calls(),1)});
test("revocation after load denies",async()=>{const s=setup();s.source(async()=>{s.policy(null);return fixture});assert.equal((await s.read({})).status,403)});
test("narrowed scope after load respected",async()=>{const s=setup();s.source(async()=>{s.policy(access(["demo-b"]));return fixture});assert.deepEqual((await s.read({})).body.products.map(p=>p.id),["demo-b"])});
test("revoked cache reader denied",async()=>{const s=setup();await s.read({});s.policy({...access(["demo-a"]),revoked:true});assert.equal((await s.read({})).status,403);assert.equal(s.calls(),1)});
test("refresh failure serves stale without recommendation",async()=>{const s=setup();await s.read({});s.time(epoch+2000);s.source(async()=>{throw Error("secret")});const x=await s.read({});assert.equal(x.body.state,"stale");assert.equal(x.body.recommendation,null);assert.ok(!JSON.stringify(x).includes("secret"))});
test("source failure without cache unavailable",async()=>{const s=setup();s.source(async()=>{throw Error("secret")});assert.equal((await s.read({})).status,503)});
test("malformed refresh preserves last good snapshot",async()=>{const s=setup();await s.read({});s.time(epoch+2000);s.source(async()=>({schemaVersion:1}));const x=await s.read({});assert.equal(x.body.state,"stale");assert.equal(x.body.sourceSha,fixture.sourceSha)});
test("hard expiry denies stale data",async()=>{const s=setup();await s.read({});s.time(epoch+7200001);s.source(async()=>{throw Error("offline")});assert.equal((await s.read({})).status,503)});
test("timeout unavailable without cache",async()=>{const s=setup();s.source(()=>new Promise(()=>{}));assert.equal((await s.read({})).status,503)});
test("caller cannot mutate cached source",async()=>{const s=setup();const candidate=structuredClone(fixture);s.source(async()=>candidate);await s.read({});candidate.products[0].name="Changed";assert.equal((await s.read({})).body.products[0].name,"Demo A")});
test("older source cannot replace newer cached data",async()=>{const s=setup();await s.read({});s.time(epoch+2000);s.source(async()=>({...fixture,observedAt:new Date(epoch-1000).toISOString(),sourceSha:"2".repeat(40)}));const x=await s.read({});assert.equal(x.body.sourceSha,fixture.sourceSha);assert.equal(x.body.state,"stale")});
test("expired recommendation suppressed on cached data",async()=>{const s=setup();s.time(epoch+3600001);assert.equal((await s.read({})).body.recommendation,null)});
