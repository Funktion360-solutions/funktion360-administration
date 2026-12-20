# Service & Subscription Center · v0.1 synthetic foundation

An internal operations view at /systems/service-center, linked from Systemer & integrationer when the server-side FUNCTION360_SERVICE_CENTER_PILOT flag is exactly true. Default off. Independent of customer-facing /subscriptions and the unmerged Development Center changes.

- Read-only server-side data access reuses existing staff, MFA policy and systems.read checks. No database or provider calls for inventory, no writes, no secrets. All records and dates are invented and explicitly labelled. Unknown is distinct from false, zero or operational. Account state, integration evidence and operation evidence are independent.
- Dashboard, vendors, subscriptions, credit/usage budgets, domains, renewals, integrations, responsibility/licence terms, risks and sample audit history. Date-only renewal thresholds use UTC calendar days against the fixed demo reference date. Known monthly price estimate separates currencies and excludes missing prices and usage/credits.
- No persistent registry, actual audit log, verified provider, or real commercial agreement. Do not copy real inventory into this public repo or enable the pilot in production. Real data needs approved private storage, role/resource scope, tenant tests, audit and data lifecycle review, staging acceptance and release sign-off. The flag is not an entitlement.

Verification: node --test tests/*.test.mjs; targeted eslint and tsc --noEmit; Next build; tests/service-center-auth-contract.mjs with loopback-only fake Supabase (see workflow). The harness exercises anonymous, authorized, unauthorized, permission failure, MFA, nonstaff, revocation and disabled flag; it is not real DB/RLS validation. Revert the isolated PR or keep flag off for rollback; no migration.
