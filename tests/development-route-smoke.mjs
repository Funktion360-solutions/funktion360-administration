// Run only against the isolated CI Next server with synthetic environment values.
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:3100";
for (const path of ["/development/center","/development","/development/center/repositories"]) {
  const response = await fetch(origin+path,{redirect:"manual"});
  const body = await response.text();
  const location = response.headers.get("location");
  const directRedirect = [307,308].includes(response.status) && location &&
    new URL(location,origin).pathname === "/login";
  const streamedRedirect = response.status===200 && body.includes("NEXT_REDIRECT") && body.includes("/login");
  assert.ok(directRedirect || streamedRedirect, path+" did not enforce anonymous login redirect: "+response.status);
  assert.ok(!body.includes("DEMO-101")&&!body.includes("Demo · Serviceplatform")&&!body.includes("fixture/demo-service"),path+" leaked demo data");
  assert.doesNotMatch(response.headers.get("cache-control")??"",/\bpublic\b|\bs-maxage=[1-9]\d*/i);
  console.log(path+": anonymous access redirected; no demo payload ("+response.status+")");
}
