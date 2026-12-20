-- SSC-B02 REVIEW DRAFT ONLY. Not a Supabase migration, not for production.
-- Depends on the existing Administration auth.uid(), auth.jwt(), crm.staff_users
-- and crm.has_permission(text) contracts. Does not install permission keys or grants to staff.
begin;

create schema service_center_private;
revoke all on schema service_center_private from public, anon, authenticated, service_role;
grant usage on schema service_center_private to authenticated;

create table service_center_private.scopes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200)
);
-- The scope is an internal inventory partition, not a customer or identity tenant.
-- Access can only be provisioned by a reviewed administrative workflow outside this draft.
create table service_center_private.scope_access (
  scope_id uuid not null references service_center_private.scopes(id) on delete restrict,
  staff_user_id uuid not null references crm.staff_users(id) on delete restrict,
  primary key (scope_id, staff_user_id)
);
create index ssc_scope_access_staff_idx on service_center_private.scope_access(staff_user_id, scope_id);

create table service_center_private.vendors (
  scope_id uuid not null references service_center_private.scopes(id) on delete restrict,
  id uuid not null default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  category text not null check (length(btrim(category)) between 1 and 120),
  owner_staff_id uuid references crm.staff_users(id) on delete restrict,
  primary key (scope_id, id)
);
create table service_center_private.services (
  scope_id uuid not null,
  id uuid not null default gen_random_uuid(),
  vendor_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 200),
  owner_staff_id uuid references crm.staff_users(id) on delete restrict,
  account_state text not null default 'unknown' check (account_state in ('unknown','planned','created')),
  integration_state text not null default 'unknown' check (integration_state in ('unknown','not_connected','verified')),
  operation_state text not null default 'unknown' check (operation_state in ('unknown','operational','degraded','outage')),
  integration_evidence text not null default 'unknown' check (integration_evidence in ('unknown','reported','demonstrated')),
  operation_evidence text not null default 'unknown' check (operation_evidence in ('unknown','reported','demonstrated')),
  integration_checked_at timestamptz,
  operation_checked_at timestamptz,
  -- Opaque approved source identifiers, not credentials, URLs or evidence payloads.
  integration_source_ref uuid,
  operation_source_ref uuid,
  price_minor bigint check (price_minor between 0 and 9007199254740991),
  price_currency text check (price_currency in ('DKK','EUR','USD')),
  billing_period text check (billing_period in ('month','year')),
  renewal_on date,
  auto_renew boolean,
  license_terms text check (length(license_terms) <= 4000),
  primary key (scope_id, id),
  foreign key (scope_id, vendor_id) references service_center_private.vendors(scope_id, id) on delete restrict,
  check ((price_minor is null) = (price_currency is null)),
  check (integration_state <> 'verified' or (integration_evidence = 'demonstrated' and integration_checked_at is not null and integration_source_ref is not null)),
  check (operation_state = 'unknown' or (operation_evidence = 'demonstrated' and operation_checked_at is not null and operation_source_ref is not null))
);
create index ssc_services_vendor_idx on service_center_private.services(scope_id, vendor_id);

create table service_center_private.budgets (
  scope_id uuid not null,
  id uuid not null default gen_random_uuid(),
  service_id uuid not null,
  period_start date not null,
  period_end date not null,
  currency text not null check (currency in ('DKK','EUR','USD')),
  limit_minor bigint check (limit_minor between 0 and 9007199254740991),
  consumed_minor bigint check (consumed_minor between 0 and 9007199254740991),
  credit_minor bigint check (credit_minor between 0 and 9007199254740991),
  primary key (scope_id, id),
  foreign key (scope_id, service_id) references service_center_private.services(scope_id, id) on delete restrict,
  check (period_end >= period_start),
  unique (scope_id, service_id, period_start, period_end, currency)
);
create table service_center_private.domains (
  scope_id uuid not null,
  id uuid not null default gen_random_uuid(),
  service_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 253),
  expires_on date,
  auto_renew boolean,
  primary key (scope_id, id),
  foreign key (scope_id, service_id) references service_center_private.services(scope_id, id) on delete restrict
);
create index ssc_domains_service_idx on service_center_private.domains(scope_id, service_id);
create unique index ssc_domains_name_idx on service_center_private.domains(scope_id, lower(name));
create table service_center_private.risks (
  scope_id uuid not null,
  id uuid not null default gen_random_uuid(),
  service_id uuid not null,
  severity text not null check (severity in ('low','medium','high')),
  description text not null check (length(btrim(description)) between 1 and 2000),
  mitigation text check (length(mitigation) <= 2000),
  primary key (scope_id, id),
  foreign key (scope_id, service_id) references service_center_private.services(scope_id, id) on delete restrict
);
create index ssc_risks_service_idx on service_center_private.risks(scope_id, service_id);

-- Explicit SELECT-only. Audit/write RPC and grants intentionally absent until SSC-B03.
-- The private predicate exposes only the current caller's boolean entitlement.
-- SECURITY DEFINER is necessary to read the non-granted scope_access table and
-- staff status. No dynamic SQL, unqualified objects or supplied user identity.
create function service_center_private.can_read_scope(requested_scope uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    auth.uid() is not null
    and coalesce(auth.jwt()->>'aal', '') = 'aal2'
    and coalesce(auth.jwt()->>'is_anonymous', 'false') = 'false'
    and crm.has_permission('service_center.read')
    and exists (
      select 1
      from service_center_private.scope_access a
      join crm.staff_users s on s.id = a.staff_user_id
      where a.scope_id = requested_scope
        and s.auth_user_id = auth.uid()
        and s.status = 'active'
    ),
    false
  );
$$;
revoke all on function service_center_private.can_read_scope(uuid) from public, anon, authenticated, service_role;
grant execute on function service_center_private.can_read_scope(uuid) to authenticated;

alter table service_center_private.scopes enable row level security;
alter table service_center_private.scope_access enable row level security;
alter table service_center_private.vendors enable row level security;
alter table service_center_private.services enable row level security;
alter table service_center_private.budgets enable row level security;
alter table service_center_private.domains enable row level security;
alter table service_center_private.risks enable row level security;

-- No policy or grant for reading or mutating scope_access directly.
create policy ssc_scope_read on service_center_private.scopes for select to authenticated
  using (service_center_private.can_read_scope(id));
create policy ssc_vendor_read on service_center_private.vendors for select to authenticated
  using (service_center_private.can_read_scope(scope_id));
create policy ssc_service_read on service_center_private.services for select to authenticated
  using (service_center_private.can_read_scope(scope_id));
create policy ssc_budget_read on service_center_private.budgets for select to authenticated
  using (service_center_private.can_read_scope(scope_id));
create policy ssc_domain_read on service_center_private.domains for select to authenticated
  using (service_center_private.can_read_scope(scope_id));
create policy ssc_risk_read on service_center_private.risks for select to authenticated
  using (service_center_private.can_read_scope(scope_id));
revoke all on all tables in schema service_center_private from public, anon, authenticated, service_role;
grant select on service_center_private.scopes, service_center_private.vendors,
  service_center_private.services, service_center_private.budgets,
  service_center_private.domains, service_center_private.risks to authenticated;
commit;
