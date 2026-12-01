-- =====================================================================
-- Patch: add columns missing when MVP schema was created first.
-- Run this BEFORE seed.sql. Safe to re-run.
-- =====================================================================

-- roles (MVP lacked icon/color)
alter table public.roles add column if not exists icon text default '👤';
alter table public.roles add column if not exists color text default '#475569';
alter table public.roles add column if not exists description text;
alter table public.roles add column if not exists is_system boolean default false;
alter table public.roles add column if not exists created_at timestamptz default now();

-- profiles (MVP lacked several staff fields)
alter table public.profiles add column if not exists department_id text;
alter table public.profiles add column if not exists hourly_cost numeric(10,2) default 0;
alter table public.profiles add column if not exists specialty text[] default '{}';
alter table public.profiles add column if not exists avatar_color text default '#1e2a5e';
alter table public.profiles add column if not exists initials text;
alter table public.profiles add column if not exists is_active boolean default true;
alter table public.profiles add column if not exists updated_at timestamptz default now();
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists code text;
alter table public.profiles add column if not exists role_id text;

-- Wire profiles.department_id FK if departments exists and FK missing
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='departments')
     and not exists (select 1 from pg_constraint where conname = 'profiles_department_id_fkey') then
    begin
      alter table public.profiles
        add constraint profiles_department_id_fkey
        foreign key (department_id) references public.departments(id);
    exception when others then null;
    end;
  end if;
end $$;

-- clients (MVP lacked commerce fields)
alter table public.clients add column if not exists contact text;
alter table public.clients add column if not exists email text;
alter table public.clients add column if not exists phone text;
alter table public.clients add column if not exists city text;
alter table public.clients add column if not exists tier text;
alter table public.clients add column if not exists credit_limit numeric(14,2) default 0;
alter table public.clients add column if not exists outstanding numeric(14,2) default 0;
alter table public.clients add column if not exists terms text default 'Advance only';
alter table public.clients add column if not exists since date;
alter table public.clients add column if not exists metadata jsonb default '{}'::jsonb;
alter table public.clients add column if not exists updated_at timestamptz default now();

-- status check may differ (MVP: active/suspended; full: active/credit-hold/suspended)
-- Keep existing column; widen by dropping old check if needed
do $$ begin
  alter table public.clients drop constraint if exists clients_status_check;
  alter table public.clients
    add constraint clients_status_check
    check (status in ('active','credit-hold','suspended'));
exception when others then null;
end $$;

-- client_sub_users permissions column used by API
alter table public.client_sub_users
  add column if not exists permissions jsonb not null default '{}'::jsonb;
