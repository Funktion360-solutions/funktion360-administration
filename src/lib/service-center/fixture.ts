import type { Snapshot } from "./model";

// Entirely invented scenario; no provider, account, actor or live cost is represented.
export const demoSnapshot: Snapshot = {
  source: "synthetic", asOf: "2026-12-20",
  vendors: [
    { id: "v1", name: "Eksempel Cloud", category: "Hosting", owner: "Demo · Drift" },
    { id: "v2", name: "Eksempel Register", category: "Domæner", owner: null },
    { id: "v3", name: "Eksempel Analyse", category: "Software", owner: "Demo · Produkt" },
  ],
  services: [
    { id: "s1", vendorId: "v1", name: "Compute Demo", owner: "Demo · Drift", account: "created",
      integration: "verified", operation: "unknown", integrationEvidence: "demonstrated", operationEvidence: "unknown",
      integrationCheckedOn: "2026-12-18", operationCheckedOn: null, price: { minor: 12000, currency: "DKK" },
      billingPeriod: "month", renewalOn: "2027-01-03", autoRenew: true, licenseTerms: "Demo: én arbejdsgruppe" },
    { id: "s2", vendorId: "v2", name: "Register Demo", owner: null, account: "created",
      integration: "unknown", operation: "unknown", integrationEvidence: "unknown", operationEvidence: "unknown",
      integrationCheckedOn: null, operationCheckedOn: null, price: { minor: 24000, currency: "DKK" },
      billingPeriod: "year", renewalOn: "2027-07-01", autoRenew: null, licenseTerms: null },
    { id: "s3", vendorId: "v3", name: "Analyse Demo", owner: "Demo · Produkt", account: "planned",
      integration: "not_connected", operation: "unknown", integrationEvidence: "reported", operationEvidence: "unknown",
      integrationCheckedOn: null, operationCheckedOn: null, price: null, billingPeriod: null,
      renewalOn: null, autoRenew: null, licenseTerms: null },
  ],
  budgets: [
    { serviceId: "s1", limit: { minor: 10000, currency: "DKK" }, consumed: { minor: 11000, currency: "DKK" },
      credit: { minor: 2000, currency: "DKK" }, period: "2026-12" },
    { serviceId: "s3", limit: null, consumed: null, credit: null, period: null },
  ],
  domains: [{ id: "d1", serviceId: "s2", name: "service.example.invalid", expiresOn: "2026-12-19", autoRenew: null }],
  risks: [
    { id: "r1", serviceId: "s1", severity: "high", description: "Budgetoverskridelse i scenariet", mitigation: "Afklar forbrugsgrænse" },
    { id: "r2", serviceId: "s2", severity: "medium", description: "Ansvar og domænefornyelse uafklaret", mitigation: "Tildel ejer og gennemgå udløb" },
  ],
  audit: [{ id: "a1", serviceId: "s1", date: "2026-12-18", actor: "Demo · System", action: "Simuleret integrationskontrol registreret" }],
};
