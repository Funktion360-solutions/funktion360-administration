import test from "node:test";
import assert from "node:assert/strict";
import { budgetState, effectiveIntegration, effectiveOperation, renewalState, summarize } from "../src/lib/service-center/model.ts";
import { demoSnapshot } from "../src/lib/service-center/fixture.ts";
const money = (minor, currency = "DKK") => ({ minor, currency });
test("renewals handle inclusive 30 days, expired, unknown and invalid dates", () => {
  assert.deepEqual(renewalState("2027-01-19", "2026-12-20"), { state: "due", days: 30 });
  assert.equal(renewalState("2027-01-20", "2026-12-20").state, "later");
  assert.equal(renewalState("2026-12-19", "2026-12-20").state, "expired");
  assert.equal(renewalState("2027-02-30", "2026-12-20").state, "unknown");
  assert.equal(renewalState("2026-12-20", "2026-12-20").days, 0);
  assert.equal(renewalState(null, "2026-12-20").state, "unknown");
});
test("budget separates unknown, currency mismatch, zero, thresholds and overrun", () => {
  const b = { serviceId: "x", limit: money(100), consumed: money(80), credit: money(1000), period: "2026-12" };
  assert.deepEqual(budgetState(b), { state: "warning", percent: 80, remaining: 20 });
  assert.equal(budgetState({ ...b, consumed: money(101) }).state, "exceeded");
  assert.equal(budgetState({ ...b, consumed: money(0) }).state, "within");
  assert.equal(budgetState({ ...b, limit: money(1000), consumed: money(795) }).state, "within");
  assert.equal(budgetState({ ...b, limit: money(0), consumed: money(0) }).percent, null);
  assert.equal(budgetState({ ...b, limit: money(0), consumed: money(1) }).state, "exceeded");
  assert.equal(budgetState({ ...b, consumed: money(80, "USD") }).state, "unknown");
  assert.equal(budgetState({ ...b, consumed: null }).state, "unknown");
  assert.equal(budgetState({ ...b, period: null }).state, "unknown");
});
test("account, integration and operation are independent; evidence is required", () => {
  const s = demoSnapshot.services[0];
  assert.equal(effectiveIntegration(s), "verified");
  assert.equal(effectiveOperation(s), "unknown");
  assert.equal(effectiveIntegration({ ...s, integrationEvidence: "reported" }), "unknown");
  assert.equal(effectiveIntegration({ ...s, integrationCheckedOn: null }), "unknown");
  assert.equal(effectiveOperation({ ...s, operation: "operational" }), "unknown");
  assert.equal(effectiveOperation({ ...s, operation: "operational", operationEvidence: "demonstrated", operationCheckedOn: "2026-12-18" }), "operational");
});
test("dashboard preserves missing amounts and currencies; does not mix costs with credit", () => {
  const d = summarize(demoSnapshot);
  assert.deepEqual(d.monthly, { DKK: 14000 });
  assert.equal(d.unknownPriceCount, 1);
  assert.equal(d.urgentCount, 2);
  assert.equal(d.unknownRenewalCount, 1);
  assert.equal(d.budgetAlerts, 1);
  assert.equal(d.unknownBudgets, 1);
  assert.equal(d.accountCreatedCount, 2);
  assert.equal(d.integratedCount, 1);
  assert.equal(d.operationalCount, 0);
  assert.deepEqual(summarize({ ...demoSnapshot, services: [{ ...demoSnapshot.services[0], price: money(100, "USD") }, demoSnapshot.services[1]] }).monthly, { USD: 100, DKK: 2000 });
});
test("synthetic snapshot references are consistent and domain is reserved", () => {
  const vendors = new Set(demoSnapshot.vendors.map(v => v.id));
  const services = new Set(demoSnapshot.services.map(s => s.id));
  assert.equal(demoSnapshot.source, "synthetic");
  for (const s of demoSnapshot.services) assert.ok(vendors.has(s.vendorId));
  for (const row of [...demoSnapshot.budgets, ...demoSnapshot.domains, ...demoSnapshot.risks, ...demoSnapshot.audit]) assert.ok(services.has(row.serviceId));
  for (const d of demoSnapshot.domains) assert.ok(d.name.endsWith(".invalid"));
});
