-- Empty audit only; NEVER discard persisted audit history.
begin;
lock table service_center_private.vendors, service_center_private.vendor_audit in access exclusive mode;
do $$
begin
  if exists(select 1 from service_center_private.vendor_audit)
     or exists(select 1 from service_center_private.vendors)
  then raise exception 'SSC vendor rollback refused: inventory or audit is not empty' using errcode='55000';
  end if;
end $$;
drop function service_center_private.save_vendor(uuid,uuid,integer,text,text);
drop table service_center_private.vendor_audit;
drop function service_center_private.can_read_vendor_audit(uuid);
alter table service_center_private.vendors drop column revision;
commit;
