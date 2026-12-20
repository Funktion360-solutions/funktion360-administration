-- Run after bootstrap and draft DDL, in an isolated CI database.
-- The current session is the test administrator; SET ROLE tests real PostgreSQL grants and RLS.
begin;
insert into crm.staff_users values
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','active'),
 ('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','active'),
 ('10000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000003','active'),
 ('10000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000004','inactive'),
 ('10000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000005','active');
insert into crm.fixture_permissions values
 ('20000000-0000-0000-0000-000000000001','service_center.read'),
 ('20000000-0000-0000-0000-000000000002','service_center.read'),
 ('20000000-0000-0000-0000-000000000003','systems.read'),
 ('20000000-0000-0000-0000-000000000004','service_center.read'),
 ('20000000-0000-0000-0000-000000000005','service_center.read');
insert into service_center_private.scopes values
 ('30000000-0000-0000-0000-000000000001','Synthetic A'),
 ('30000000-0000-0000-0000-000000000002','Synthetic B');
insert into service_center_private.scope_access values
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001'),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002'),
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003'),
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000004');
insert into service_center_private.vendors(scope_id,id,name,category)
select id, gen_random_uuid(), name||' vendor','Synthetic' from service_center_private.scopes;
insert into service_center_private.services(scope_id,id,vendor_id,name,account_state)
select scope_id,gen_random_uuid(),id,name||' service','created' from service_center_private.vendors;
insert into service_center_private.budgets(scope_id,service_id,period_start,period_end,currency,limit_minor,consumed_minor,credit_minor)
select scope_id,id,'2026-12-01','2026-12-31','DKK',0,null,0 from service_center_private.services;
insert into service_center_private.domains(scope_id,service_id,name)
select scope_id,id,case when scope_id='30000000-0000-0000-0000-000000000001' then 'a.example.invalid' else 'b.example.invalid' end from service_center_private.services;
insert into service_center_private.risks(scope_id,service_id,severity,description)
select scope_id,id,'medium','Synthetic risk' from service_center_private.services;
-- Validate constraints even under the administrative role.
do $$
declare a uuid:='30000000-0000-0000-0000-000000000001'; v uuid; s uuid;
begin
  select id into v from service_center_private.vendors where scope_id<>a;
  select id into s from service_center_private.services where scope_id<>a;
  begin
    insert into service_center_private.services(scope_id,vendor_id,name) values(a,v,'Cross-scope');
    raise exception 'cross-scope vendor accepted';
  exception when foreign_key_violation then null; end;
  begin
    insert into service_center_private.domains(scope_id,service_id,name) values(a,s,'cross.invalid');
    raise exception 'cross-scope domain accepted';
  exception when foreign_key_violation then null; end;
  begin
    insert into service_center_private.budgets(scope_id,service_id,period_start,period_end,currency) values(a,s,'2026-01-01','2026-01-02','DKK');
    raise exception 'cross-scope budget accepted';
  exception when foreign_key_violation then null; end;
  begin
    insert into service_center_private.risks(scope_id,service_id,severity,description) values(a,s,'low','Cross-scope');
    raise exception 'cross-scope risk accepted';
  exception when foreign_key_violation then null; end;
  raise notice 'PASS cross-scope composite FK constraints (4)';
  begin
    update service_center_private.services set integration_state='verified' where scope_id=a;
    raise exception 'unproven integration accepted';
  exception when check_violation then null; end;
  begin
    update service_center_private.services set operation_state='operational' where scope_id=a;
    raise exception 'unproven operation accepted';
  exception when check_violation then null; end;
  update service_center_private.services set integration_state='verified',integration_evidence='demonstrated',integration_checked_at=now(),integration_source_ref=gen_random_uuid() where scope_id=a;
  if (select operation_state from service_center_private.services where scope_id=a)<>'unknown' then raise exception 'integration changes operation'; end if;
  raise notice 'PASS independent evidence gates and operation remains unknown';
  begin
    update service_center_private.services set price_minor=0 where scope_id=a;
    raise exception 'partial amount accepted';
  exception when check_violation then null; end;
  begin
    update service_center_private.budgets set consumed_minor=-1 where scope_id=a;
    raise exception 'negative amount accepted';
  exception when check_violation then null; end;
  if not exists(select 1 from service_center_private.budgets where scope_id=a and limit_minor=0 and consumed_minor is null and credit_minor=0) then raise exception 'null/zero collapsed'; end if;
  raise notice 'PASS money constraints preserve null versus zero';
end $$;

-- Every inventory table must have RLS enabled; scope grants never readable.
do $$
declare t text;
begin
  foreach t in array array['scopes','scope_access','vendors','services','budgets','domains','risks'] loop
    if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='service_center_private' and c.relname=t and c.relrowsecurity) then raise exception 'RLS missing %',t;end if;
    if has_table_privilege('anon','service_center_private.'||t,'SELECT') or has_table_privilege('service_role','service_center_private.'||t,'SELECT') then raise exception 'unexpected privilege %',t;end if;
    if has_table_privilege('authenticated','service_center_private.'||t,'INSERT,UPDATE,DELETE,TRUNCATE') then raise exception 'unexpected write grant %',t;end if;
  end loop;
  if has_table_privilege('authenticated','service_center_private.scope_access','SELECT') or has_schema_privilege('anon','service_center_private','USAGE') or has_schema_privilege('service_role','service_center_private','USAGE') then raise exception 'scope table/schema leaked';end if;
  if has_function_privilege('anon','service_center_private.can_read_scope(uuid)','EXECUTE') then raise exception 'anonymous predicate accessible';end if;
  raise notice 'PASS RLS and least privilege catalog checks (7 tables)';
end $$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000001","aal":"aal2"}',true);
do $$
declare t text; n bigint;
begin
  foreach t in array array['scopes','vendors','services','budgets','domains','risks'] loop
    execute format('select count(*) from service_center_private.%I',t) into n;
    if n<>1 then raise exception 'scope read mismatch in %: %',t,n; end if;
  end loop;
  if exists(select 1 from service_center_private.services where scope_id='30000000-0000-0000-0000-000000000002') then raise exception 'other scope exposed'; end if;
  if service_center_private.can_read_scope('30000000-0000-0000-0000-000000000002') then raise exception 'predicate granted other scope';end if;
  raise notice 'PASS authorized A only across all six registry tables';
  begin
    perform * from service_center_private.scope_access;
    raise exception 'scope grants leaked';
  exception when insufficient_privilege then null; end;
  begin
    update service_center_private.services set name='Unauthorized';
    raise exception 'write accepted';
  exception when insufficient_privilege then null; end;
  begin
    delete from service_center_private.services;
    raise exception 'delete accepted';
  exception when insufficient_privilege then null; end;
  begin
    insert into service_center_private.scope_access values('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001');
    raise exception 'self-grant accepted';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS direct write/delete/self-grant and access list denied';
end $$;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000002","aal":"aal2"}',true);
do $$ begin
  if (select count(*) from service_center_private.services)<>1 or exists(select 1 from service_center_private.services where scope_id='30000000-0000-0000-0000-000000000001') then raise exception 'B isolation failed';end if;
  raise notice 'PASS authorized B cannot access A';
end $$;
do $$ declare claims jsonb; label text; begin
  for label, claims in select * from (values
    ('no dedicated permission','{"sub":"20000000-0000-0000-0000-000000000003","aal":"aal2"}'::jsonb),
    ('inactive staff','{"sub":"20000000-0000-0000-0000-000000000004","aal":"aal2"}'::jsonb),
    ('no scope','{"sub":"20000000-0000-0000-0000-000000000005","aal":"aal2"}'::jsonb),
    ('nonstaff','{"sub":"20000000-0000-0000-0000-000000000099","aal":"aal2"}'::jsonb),
    ('AAL1','{"sub":"20000000-0000-0000-0000-000000000001","aal":"aal1"}'::jsonb),
    ('anonymous session','{"sub":"20000000-0000-0000-0000-000000000001","aal":"aal2","is_anonymous":true}'::jsonb),
    ('missing JWT','{}'::jsonb),
    ('user metadata spoof','{"sub":"20000000-0000-0000-0000-000000000003","aal":"aal2","user_metadata":{"permission":"service_center.read","scope_id":"30000000-0000-0000-0000-000000000001"}}'::jsonb)
  ) as x(label,claims) loop
    perform set_config('request.jwt.claims',claims::text,true);
    if exists(select 1 from service_center_private.services) then raise exception 'FAIL denial %',label;end if;
    raise notice 'PASS denial %',label;
  end loop;
end $$;
reset role;
delete from service_center_private.scope_access where staff_user_id='10000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000001","aal":"aal2"}',true);
do $$ begin
  if exists(select 1 from service_center_private.services) then raise exception 'revocation failure';end if;
  raise notice 'PASS scope revocation with same claims';
end $$;
reset role;
insert into service_center_private.scope_access values('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');
delete from crm.fixture_permissions where auth_user_id='20000000-0000-0000-0000-000000000001';
set local role authenticated;
do $$ begin
  if exists(select 1 from service_center_private.services) then raise exception 'permission revocation failure';end if;
  raise notice 'PASS dedicated permission revoked with same claims';
end $$;
reset role;
insert into crm.fixture_permissions values('20000000-0000-0000-0000-000000000001','service_center.read');
update crm.staff_users set status='inactive' where id='10000000-0000-0000-0000-000000000001';
set local role authenticated;
do $$ begin
  if exists(select 1 from service_center_private.services) then raise exception 'staff revocation failure';end if;
  raise notice 'PASS staff inactive with same claims';
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    perform * from service_center_private.services;
    raise exception 'anonymous read accepted';
  exception when insufficient_privilege then null;end;
  raise notice 'PASS anon role denied';
end $$;
reset role;
set local role service_role;
do $$ begin
  begin
    perform * from service_center_private.services;
    raise exception 'service role read accepted';
  exception when insufficient_privilege then null;end;
  raise notice 'PASS service role bypass-RLS role still denied by grants';
end $$;
reset role;
rollback;
select 'SSC SQL contract passed; synthetic rows rolled back' as result;
