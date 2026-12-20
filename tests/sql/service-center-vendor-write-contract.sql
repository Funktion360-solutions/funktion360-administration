-- Disposable synthetic database; full test runs in transaction.
begin;
insert into crm.staff_users values
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','active'),
 ('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','active');
insert into crm.fixture_permissions values
 ('20000000-0000-0000-0000-000000000001','service_center.read'),
 ('20000000-0000-0000-0000-000000000001','service_center.vendor.write'),
 ('20000000-0000-0000-0000-000000000001','service_center.audit.read'),
 ('20000000-0000-0000-0000-000000000002','service_center.read');
insert into service_center_private.scopes values
 ('30000000-0000-0000-0000-000000000001','Synthetic A'),
 ('30000000-0000-0000-0000-000000000002','Synthetic B');
insert into service_center_private.scope_access values
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001'),
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000001","aal":"aal2"}',true);
do $$
declare a uuid := '30000000-0000-0000-0000-000000000001';
        b uuid := '30000000-0000-0000-0000-000000000002';
        v uuid := '40000000-0000-0000-0000-000000000001';
begin
  if service_center_private.save_vendor(a,v,0,' Synthetic vendor ','Demo') <> 1 then raise exception 'create failed'; end if;
  if service_center_private.save_vendor(a,v,1,'Renamed','Demo') <> 2 then raise exception 'update failed'; end if;
  if not exists(select 1 from service_center_private.vendors where id=v and name='Renamed' and revision=2) then raise exception 'vendor state mismatch'; end if;
  if (select count(*) from service_center_private.vendor_audit where vendor_id=v and actor_staff_id='10000000-0000-0000-0000-000000000001')<>2 then raise exception 'audit actor/count mismatch'; end if;
  if not exists(select 1 from service_center_private.vendor_audit where vendor_id=v and revision=1 and action='created')
    or not exists(select 1 from service_center_private.vendor_audit where vendor_id=v and revision=2 and action='updated') then raise exception 'audit action mismatch'; end if;
  raise notice 'PASS vendor create/update and transaction-linked audit';
  begin
    perform service_center_private.save_vendor(a,v,1,'Stale','Demo');
    raise exception 'stale overwrite accepted';
  exception when serialization_failure then null; end;
  begin
    perform service_center_private.save_vendor(a,v,0,'Duplicate','Demo');
    raise exception 'duplicate create accepted';
  exception when serialization_failure then null; end;
  begin
    perform service_center_private.save_vendor(a,v,2,' ','Demo');
    raise exception 'invalid input accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform service_center_private.save_vendor(b,v,0,'Cross scope','Demo');
    raise exception 'cross scope accepted';
  exception when insufficient_privilege then null; end;
  if (select count(*) from service_center_private.vendor_audit)<>2 then raise exception 'failed operation wrote audit'; end if;
  raise notice 'PASS stale revision, duplicate, validation and cross-scope denied without audit';
  begin
    update service_center_private.vendor_audit set action='updated';
    raise exception 'audit update accepted';
  exception when insufficient_privilege then null; end;
  begin
    delete from service_center_private.vendor_audit;
    raise exception 'audit delete accepted';
  exception when insufficient_privilege then null; end;
  begin
    insert into service_center_private.vendor_audit(scope_id,vendor_id,revision,action,actor_staff_id)
      values(a,v,3,'updated','10000000-0000-0000-0000-000000000001');
    raise exception 'audit forged';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS audit append-only to application roles';
end $$;

select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000002","aal":"aal2"}',true);
do $$ begin
  if (select count(*) from service_center_private.vendors)<>1 or exists(select 1 from service_center_private.vendor_audit) then raise exception 'read/audit permission separation failed'; end if;
  begin
    perform service_center_private.save_vendor('30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',2,'Denied','Demo');
    raise exception 'read-only write accepted';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS registry read-only role cannot write or read audit';
end $$;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000001","aal":"aal1"}',true);
do $$ begin
  if exists(select 1 from service_center_private.vendor_audit) then raise exception 'AAL1 audit read accepted';end if;
  begin
    perform service_center_private.save_vendor('30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',2,'Denied','Demo');
    raise exception 'AAL1 write accepted';
  exception when insufficient_privilege then null;end;
  raise notice 'PASS MFA required for audit and mutation';
end $$;
reset role;
-- Force an audit conflict at the next revision: SQL failure must roll back vendor DML.
insert into service_center_private.vendor_audit(scope_id,vendor_id,revision,action,actor_staff_id)
values('30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',3,'updated','10000000-0000-0000-0000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000001","aal":"aal2"}',true);
do $$ begin
  begin
    perform service_center_private.save_vendor('30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',2,'Must roll back','Demo');
    raise exception 'audit conflict accepted';
  exception when unique_violation then null;end;
  if not exists(select 1 from service_center_private.vendors where revision=2 and name='Renamed') then raise exception 'vendor mutation survived audit failure';end if;
  raise notice 'PASS audit failure atomically rolls back vendor mutation';
end $$;
reset role;
delete from crm.fixture_permissions where permission='service_center.vendor.write';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000001","aal":"aal2"}',true);
do $$ begin
  begin
    perform service_center_private.save_vendor('30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',2,'Revoked','Demo');
    raise exception 'revoked permission accepted';
  exception when insufficient_privilege then null;end;
  raise notice 'PASS write permission revocation';
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon','service_center_private.save_vendor(uuid,uuid,integer,text,text)','EXECUTE')
    or has_function_privilege('service_role','service_center_private.save_vendor(uuid,uuid,integer,text,text)','EXECUTE')
    or has_table_privilege('service_role','service_center_private.vendor_audit','SELECT')
    or has_table_privilege('authenticated','service_center_private.vendor_audit','INSERT,UPDATE,DELETE,TRUNCATE')
  then raise exception 'unexpected audit/write grant'; end if;
  raise notice 'PASS anon/service role and direct audit grants denied';
end $$;
rollback;
select 'SSC vendor write contract passed; synthetic rows rolled back' as result;
