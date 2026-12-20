-- SSC-B03 review draft: apply ONLY after service-center-schema.sql in a disposable DB.
-- No public RPC, schema exposure, permission registration or application wiring.
begin;

alter table service_center_private.vendors add column revision integer not null default 1 check (revision > 0);

create table service_center_private.vendor_audit (
  scope_id uuid not null,
  vendor_id uuid not null,
  revision integer not null check (revision > 0),
  action text not null check (action in ('created','updated')),
  actor_staff_id uuid not null references crm.staff_users(id) on delete restrict,
  occurred_at timestamptz not null default clock_timestamp(),
  primary key (scope_id, vendor_id, revision),
  foreign key (scope_id, vendor_id) references service_center_private.vendors(scope_id, id) on delete restrict,
  check ((action = 'created' and revision = 1) or (action = 'updated' and revision > 1))
);
alter table service_center_private.vendor_audit enable row level security;
revoke all on service_center_private.vendor_audit from public, anon, authenticated, service_role;
grant select on service_center_private.vendor_audit to authenticated;
create function service_center_private.can_read_vendor_audit(p_scope uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(service_center_private.can_read_scope(p_scope)
    and crm.has_permission('service_center.audit.read'), false)
$$;
revoke all on function service_center_private.can_read_vendor_audit(uuid) from public, anon, authenticated, service_role;
grant execute on function service_center_private.can_read_vendor_audit(uuid) to authenticated;
create policy ssc_vendor_audit_read on service_center_private.vendor_audit for select to authenticated
  using (service_center_private.can_read_vendor_audit(scope_id));

-- Accept explicit target and expected revision; 0 means create, >0 means update.
-- Actor is derived from the session; no ownership, financial or integration mutation.
-- Errors intentionally do not disclose the existence of an out-of-scope vendor.
create function service_center_private.save_vendor(
  p_scope uuid, p_vendor uuid, p_expected_revision integer, p_name text, p_category text
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid;
  next_revision integer;
begin
  if not service_center_private.can_read_scope(p_scope)
    or not coalesce(crm.has_permission('service_center.vendor.write'), false)
  then raise exception 'SSC vendor write denied' using errcode = '42501'; end if;

  select s.id into actor from crm.staff_users s
    join service_center_private.scope_access a on a.staff_user_id = s.id
    where s.auth_user_id = auth.uid() and s.status = 'active' and a.scope_id = p_scope;
  if actor is null then raise exception 'SSC vendor write denied' using errcode = '42501'; end if;

  if p_vendor is null or p_expected_revision is null or p_expected_revision < 0
    or p_name is null or length(btrim(p_name)) not between 1 and 200
    or p_category is null or length(btrim(p_category)) not between 1 and 120
  then raise exception 'SSC invalid vendor input' using errcode = '22023'; end if;

  if p_expected_revision = 0 then
    insert into service_center_private.vendors(scope_id,id,name,category)
      values (p_scope,p_vendor,btrim(p_name),btrim(p_category))
      on conflict (scope_id,id) do nothing returning revision into next_revision;
  else
    update service_center_private.vendors
      set name = btrim(p_name), category = btrim(p_category), revision = revision + 1
      where scope_id = p_scope and id = p_vendor and revision = p_expected_revision
      returning revision into next_revision;
  end if;
  if next_revision is null then
    raise exception 'SSC vendor missing or revision conflict' using errcode = '40001';
  end if;
  -- Same transaction as the mutation; no payload or operator-supplied actor in the log.
  insert into service_center_private.vendor_audit(scope_id,vendor_id,revision,action,actor_staff_id)
    values (p_scope,p_vendor,next_revision,case when p_expected_revision = 0 then 'created' else 'updated' end,actor);
  return next_revision;
end $$;
revoke all on function service_center_private.save_vendor(uuid,uuid,integer,text,text) from public, anon, authenticated, service_role;
grant execute on function service_center_private.save_vendor(uuid,uuid,integer,text,text) to authenticated;
commit;
