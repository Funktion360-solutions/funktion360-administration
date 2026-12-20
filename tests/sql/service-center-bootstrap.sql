-- Disposable standalone PostgreSQL CI contract, NOT the Supabase auth implementation.
-- No actual account/session/permission/tenant data. Run only on a fresh isolated database.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema crm;
create table crm.staff_users (
  id uuid primary key,
  auth_user_id uuid not null unique,
  status text not null
);
create table crm.fixture_permissions (auth_user_id uuid not null, permission text not null, primary key(auth_user_id, permission));
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt()->>'sub', '')::uuid
$$;
create function crm.has_permission(required text) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from crm.fixture_permissions where auth_user_id=auth.uid() and permission=required)
$$;
