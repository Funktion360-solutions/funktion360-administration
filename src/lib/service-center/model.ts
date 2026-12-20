export type Evidence = "unknown" | "reported" | "demonstrated";
export type AccountState = "unknown" | "planned" | "created";
export type IntegrationState = "unknown" | "not_connected" | "verified";
export type OperationState = "unknown" | "operational" | "degraded" | "outage";
export type Money = { minor: number; currency: "DKK" | "EUR" | "USD" };
export type Vendor = { id: string; name: string; category: string; owner: string | null };
export type Service = {
  id: string; vendorId: string; name: string; owner: string | null;
  account: AccountState; integration: IntegrationState; operation: OperationState;
  integrationEvidence: Evidence; operationEvidence: Evidence;
  integrationCheckedOn: string | null; operationCheckedOn: string | null;
  price: Money | null; billingPeriod: "month" | "year" | null;
  renewalOn: string | null; autoRenew: boolean | null; licenseTerms: string | null;
};
export type Budget = {
  serviceId: string; limit: Money | null; consumed: Money | null;
  credit: Money | null; period: string | null;
};
export type Domain = { id: string; serviceId: string; name: string; expiresOn: string | null; autoRenew: boolean | null };
export type Risk = { id: string; serviceId: string; severity: "low" | "medium" | "high"; description: string; mitigation: string };
export type AuditEvent = { id: string; serviceId: string; date: string; actor: string; action: string };
export type Snapshot = {
  source: "synthetic"; asOf: string; vendors: Vendor[]; services: Service[];
  budgets: Budget[]; domains: Domain[]; risks: Risk[]; audit: AuditEvent[];
};

const DAY = 86_400_000;
function dateNumber(value: string | null): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : null;
}

export function renewalState(date: string | null, asOf: string) {
  const end = dateNumber(date), today = dateNumber(asOf);
  if (end === null || today === null) return { state: "unknown", days: null } as const;
  const days = (end - today) / DAY;
  return { state: days < 0 ? "expired" : days <= 30 ? "due" : "later", days } as const;
}
function validMoney(value: Money | null): value is Money {
  return value !== null && Number.isSafeInteger(value.minor) && value.minor >= 0 &&
    ["DKK", "EUR", "USD"].includes(value.currency);
}
export function budgetState(budget: Budget) {
  const { limit, consumed } = budget;
  if (!budget.period || !validMoney(limit) || !validMoney(consumed) || limit.currency !== consumed.currency) {
    return { state: "unknown", percent: null, remaining: null } as const;
  }
  const remaining = limit.minor - consumed.minor;
  // Zero limit is meaningful, but no finite percentage exists.
  const percent = limit.minor === 0 ? null : Math.round(100 * consumed.minor / limit.minor);
  const state = remaining < 0 ? "exceeded" : remaining === 0 || (limit.minor > 0 && consumed.minor / limit.minor >= 0.8) ? "warning" : "within";
  return { state, percent, remaining };
}
export function effectiveIntegration(service: Service): IntegrationState {
  return service.integration === "verified" &&
    (service.integrationEvidence !== "demonstrated" || dateNumber(service.integrationCheckedOn) === null)
    ? "unknown" : service.integration;
}
export function effectiveOperation(service: Service): OperationState {
  return service.operation !== "unknown" &&
    (service.operationEvidence !== "demonstrated" || dateNumber(service.operationCheckedOn) === null)
    ? "unknown" : service.operation;
}
export function summarize(snapshot: Snapshot) {
  const renewals = [
    ...snapshot.services.map(s => ({ id: s.id, name: s.name, kind: "Abonnement", date: s.renewalOn, autoRenew: s.autoRenew })),
    ...snapshot.domains.map(d => ({ id: d.id, name: d.name, kind: "Domæne", date: d.expiresOn, autoRenew: d.autoRenew })),
  ].map(item => ({ ...item, ...renewalState(item.date, snapshot.asOf) }))
    .sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity));
  const monthly: Partial<Record<Money["currency"], number>> = {};
  let unknownPriceCount = 0;
  for (const service of snapshot.services) {
    if (!validMoney(service.price) || !service.billingPeriod) { unknownPriceCount++; continue; }
    const value = service.billingPeriod === "year" ? service.price.minor / 12 : service.price.minor;
    monthly[service.price.currency] = (monthly[service.price.currency] ?? 0) + value;
  }
  return {
    vendorCount: snapshot.vendors.length, serviceCount: snapshot.services.length,
    renewals, urgentCount: renewals.filter(r => r.state === "due" || r.state === "expired").length,
    unknownRenewalCount: renewals.filter(r => r.state === "unknown").length,
    unknownOwnerCount: snapshot.services.filter(s => !s.owner).length,
    budgetAlerts: snapshot.budgets.filter(b => ["warning", "exceeded"].includes(budgetState(b).state)).length,
    unknownBudgets: snapshot.budgets.filter(b => budgetState(b).state === "unknown").length,
    monthly, unknownPriceCount,
    accountCreatedCount: snapshot.services.filter(s => s.account === "created").length,
    integratedCount: snapshot.services.filter(s => effectiveIntegration(s) === "verified").length,
    operationalCount: snapshot.services.filter(s => effectiveOperation(s) === "operational").length,
    highRiskCount: snapshot.risks.filter(r => r.severity === "high").length,
  };
}
