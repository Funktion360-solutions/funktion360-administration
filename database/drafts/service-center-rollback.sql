-- REVIEW DRAFT. Destructive only on an empty/disposable SSC test schema.
-- Never use for production or after real inventory is loaded; design a reviewed
-- data-preserving rollback/backup instead. No CASCADE: external dependencies fail closed.
begin;
lock table service_center_private.scopes, service_center_private.scope_access,
  service_center_private.vendors, service_center_private.services,
  service_center_private.budgets, service_center_private.domains,
  service_center_private.risks in access exclusive mode;
do $$
begin
  if exists(select 1 from service_center_private.scopes)
     or exists(select 1 from service_center_private.scope_access)
     or exists(select 1 from service_center_private.vendors)
     or exists(select 1 from service_center_private.services)
     or exists(select 1 from service_center_private.budgets)
     or exists(select 1 from service_center_private.domains)
     or exists(select 1 from service_center_private.risks)
  then raise exception 'SSC rollback refused: inventory is not empty' using errcode='55000';
  end if;
end $$;
drop table service_center_private.risks;
drop table service_center_private.domains;
drop table service_center_private.budgets;
drop table service_center_private.services;
drop table service_center_private.vendors;
-- Remove policies that reference the predicate before dropping it.
drop policy ssc_scope_read on service_center_private.scopes;
drop function service_center_private.can_read_scope(uuid);
drop table service_center_private.scope_access;
drop table service_center_private.scopes;
drop schema service_center_private;
commit;
