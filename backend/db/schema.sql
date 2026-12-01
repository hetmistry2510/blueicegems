-- =====================================================================
-- Aurum ERP - Supabase Postgres schema
--   Run in: Supabase Studio → SQL Editor → New query → paste → run
--   Idempotent: safe to re-run during development.
-- =====================================================================

-- --------- Extensions ---------
create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- =====================================================================
-- ORDER NOTE: roles + departments must exist before profiles (FK).
-- departments.manager_id → profiles is circular, so we add it via
-- ALTER TABLE after profiles is defined.
-- =====================================================================

-- =====================================================================
-- 1. ROLES + PERMISSIONS (dynamic - managed in Team & Permissions UI)
-- =====================================================================
create table if not exists public.roles (
  id          text primary key,           -- "owner","sales","junior_designer"
  name        text not null,
  icon        text default '👤',
  color       text default '#475569',
  description text,
  is_system   boolean default false,      -- system roles cannot be deleted
  created_at  timestamptz default now()
);
-- If an older/MVP roles table already existed, CREATE IF NOT EXISTS skips columns.
alter table public.roles add column if not exists icon text default '👤';
alter table public.roles add column if not exists color text default '#475569';
alter table public.roles add column if not exists description text;
alter table public.roles add column if not exists is_system boolean default false;
alter table public.roles add column if not exists created_at timestamptz default now();

-- =====================================================================
-- 2. DEPARTMENTS (manager_id FK added after profiles below)
-- =====================================================================
create table if not exists public.departments (
  id          text primary key,
  name        text not null,
  icon        text default '🏢',
  color       text default '#475569',
  description text,
  manager_id  uuid,        -- FK added later (circular with profiles)
  created_at  timestamptz default now()
);

-- =====================================================================
-- 3. PROFILES (extends auth.users; auto-created on signup via trigger)
-- =====================================================================
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  code          text unique,                          -- EMP-001
  name          text not null,
  email         text not null,
  phone         text,
  role_id       text references public.roles(id),    -- "owner","sales",...
  department_id text references public.departments(id),
  hourly_cost   numeric(10,2) default 0,
  specialty     text[] default '{}',
  avatar_color  text default '#1e2a5e',
  initials      text,
  is_active     boolean default true,
  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
);

-- Now that profiles exists, wire the deferred manager FK on departments
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'departments_manager_fk') then
    alter table public.departments
      add constraint departments_manager_fk
      foreign key (manager_id) references public.profiles(id) on delete set null;
  end if;
end $$;

create table if not exists public.role_permissions (
  role_id        text not null references public.roles(id) on delete cascade,
  permission_key text not null,
  primary key (role_id, permission_key)
);
create index if not exists role_permissions_role_idx on public.role_permissions(role_id);

-- =====================================================================
-- 3. CLIENTS + sub-users + pricing tiers
-- =====================================================================
create table if not exists public.pricing_tiers (
  id        text primary key,
  name      text not null,
  discount  numeric(5,2) not null default 0
);

create table if not exists public.clients (
  id            uuid primary key default uuid_generate_v4(),
  code          text unique not null,             -- CL-001
  name          text not null,
  contact       text,
  email         text,
  phone         text,
  city          text,
  tier          text references public.pricing_tiers(id),
  credit_limit  numeric(14,2) default 0,
  outstanding   numeric(14,2) default 0,
  terms         text default 'Advance only',
  since         date,
  status        text check (status in ('active','credit-hold','suspended')) default 'active',
  metadata      jsonb default '{}'::jsonb,
  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
);
create index if not exists clients_code_idx on public.clients(code);

create table if not exists public.client_sub_users (
  id          uuid primary key default uuid_generate_v4(),
  client_id   uuid not null references public.clients(id) on delete cascade,
  -- For sub-users who log in, this links to auth.users; else they're contacts only
  auth_user_id uuid references auth.users(id) on delete set null,
  name        text not null,
  email       text,
  role        text check (role in ('full_access','order_tracking_only','view_only')) default 'view_only',
  is_active   boolean default true,
  created_at  timestamptz default now()
);

-- Portal checkboxes for a client's own team login. Missing on older
-- databases; the API still works and keeps these on the auth user.
alter table public.client_sub_users
  add column if not exists permissions jsonb not null default '{}'::jsonb;

-- =====================================================================
-- 4. CATALOG (categories + products)
-- =====================================================================
create table if not exists public.catalog_categories (
  id          text primary key,
  name        text not null,
  icon        text,
  color       text,
  description text,
  sort_order  int default 0,
  created_at  timestamptz default now()
);

create table if not exists public.catalog_products (
  id              uuid primary key default uuid_generate_v4(),
  sku             text unique not null,
  name            text not null,
  category_id     text references public.catalog_categories(id),
  metal           text,                       -- yellow/white/rose/platinum/silver
  icon            text default '💎',
  base_price      numeric(14,2) not null,
  stones          text,
  description     text,
  weight          text,
  hallmark        text,
  tags            text[] default '{}',
  inventory       int default 0,
  status          text check (status in ('active','draft','archived')) default 'active',
  client_visible  boolean default true,
  featured        boolean default false,
  cover_file_id   uuid,    -- FK added below after files table exists
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);

-- =====================================================================
-- 5. BOARDS + COLUMNS + CARDS
-- =====================================================================
create table if not exists public.boards (
  id          uuid primary key default uuid_generate_v4(),
  name        text not null,
  description text,
  icon        text,
  background  text default 'navy',
  color       text,
  starred_by  uuid[] default '{}',      -- list of profile.ids who starred it
  visibility  text check (visibility in ('private','internal','public')) default 'internal',
  archived    boolean default false,
  created_by  uuid references public.profiles(id),
  created_at  timestamptz default now()
);

create table if not exists public.board_columns (
  id          uuid primary key default uuid_generate_v4(),
  board_id    uuid not null references public.boards(id) on delete cascade,
  name        text not null,
  color       text default '#6b7280',
  wip_limit   int,
  sort_order  int not null default 0,
  created_at  timestamptz default now()
);
create index if not exists board_columns_board_idx on public.board_columns(board_id, sort_order);

create table if not exists public.board_members (
  board_id   uuid not null references public.boards(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  added_at   timestamptz default now(),
  primary key (board_id, user_id)
);

create table if not exists public.cards (
  id              uuid primary key default uuid_generate_v4(),
  code            text unique,                  -- DES-101, PRD-201, etc.
  board_id        uuid not null references public.boards(id) on delete cascade,
  column_id       uuid not null references public.board_columns(id) on delete restrict,
  title           text not null,
  description     text,
  client_id       uuid references public.clients(id) on delete set null,
  priority        text check (priority in ('low','medium','high','urgent')) default 'medium',
  metal           text,
  icon            text,
  labels          text[] default '{}',
  opportunity_pct int default 0,
  budget          numeric(14,2),
  final_price     numeric(14,2),
  due_date        date,
  diamond_type    text,
  gemstone        text,
  size            text,
  length          text,
  width           text,
  height          text,
  weight          text,
  estimate_hours  numeric(6,2) default 0,
  cover_file_id   uuid,
  voice_note_file_id uuid,   -- FK added below after files table exists (see files section)
  archived        boolean default false,
  position        int default 0,                -- ordering within column
  approval_status text check (approval_status is null or approval_status in ('pending','approved','rejected')),
  rejection_reason text,
  created_by      uuid references public.profiles(id),
  created_at      timestamptz default now(),
  updated_at      timestamptz default now()
);
create index if not exists cards_board_column_idx on public.cards(board_id, column_id, position);
-- Existing databases were created before these columns. CREATE TABLE above
-- does not add them to a table that already exists.
alter table public.cards add column if not exists approval_status text;
alter table public.cards add column if not exists rejection_reason text;
alter table public.cards add column if not exists length text;
alter table public.cards add column if not exists width text;
alter table public.cards add column if not exists height text;
alter table public.cards add column if not exists weight text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cards_approval_status_check') then
    alter table public.cards
      add constraint cards_approval_status_check
      check (approval_status is null or approval_status in ('pending','approved','rejected'));
  end if;
end $$;

create table if not exists public.card_assignees (
  card_id  uuid not null references public.cards(id) on delete cascade,
  user_id  uuid not null references public.profiles(id) on delete cascade,
  primary key (card_id, user_id)
);

create table if not exists public.card_watchers (
  card_id  uuid not null references public.cards(id) on delete cascade,
  user_id  uuid not null references public.profiles(id) on delete cascade,
  primary key (card_id, user_id)
);

create table if not exists public.card_comments (
  id         uuid primary key default uuid_generate_v4(),
  card_id    uuid not null references public.cards(id) on delete cascade,
  author_id  uuid references public.profiles(id) on delete set null,
  author_kind text check (author_kind in ('staff','client')) default 'staff',
  body       text not null,
  created_at timestamptz default now(),
  updated_at timestamptz
);
-- Existing databases were created before updated_at. CREATE TABLE above
-- does not add it to a table that already exists.
alter table public.card_comments add column if not exists updated_at timestamptz;

create table if not exists public.card_activity (
  id         uuid primary key default uuid_generate_v4(),
  card_id    uuid not null references public.cards(id) on delete cascade,
  actor_id   uuid references public.profiles(id) on delete set null,
  action     text not null,            -- "moved","commented","assigned","status_changed"
  meta       jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
create index if not exists card_activity_card_idx on public.card_activity(card_id, created_at desc);

create table if not exists public.card_checklists (
  id         uuid primary key default uuid_generate_v4(),
  card_id    uuid not null references public.cards(id) on delete cascade,
  name       text not null default 'Sub-tasks',
  sort_order int default 0,
  created_at timestamptz default now()
);

create table if not exists public.card_checklist_items (
  id          uuid primary key default uuid_generate_v4(),
  checklist_id uuid not null references public.card_checklists(id) on delete cascade,
  text        text not null,
  done        boolean default false,
  done_by     uuid references public.profiles(id) on delete set null,
  done_at     timestamptz,
  sort_order  int default 0
);

create table if not exists public.card_time_logs (
  id        uuid primary key default uuid_generate_v4(),
  card_id   uuid not null references public.cards(id) on delete cascade,
  user_id   uuid references public.profiles(id) on delete set null,
  hours     numeric(6,2) not null,
  billable  boolean default true,
  note      text,
  logged_at date not null default current_date,
  created_at timestamptz default now()
);

-- =====================================================================
-- 6. INVOICES + PAYMENTS
-- =====================================================================
create table if not exists public.invoices (
  id              uuid primary key default uuid_generate_v4(),
  invoice_number  text unique not null,            -- INV-2026-0050
  client_id       uuid not null references public.clients(id),
  card_id         uuid references public.cards(id) on delete set null,
  issue_date      date not null default current_date,
  due_date        date not null,
  amount          numeric(14,2) not null,
  paid            numeric(14,2) default 0,
  currency        text default 'INR',
  status          text check (status in ('draft','unpaid','partial','paid','overdue','cancelled')) default 'unpaid',
  tax_amount      numeric(14,2) default 0,
  cgst            numeric(14,2) default 0,
  sgst            numeric(14,2) default 0,
  igst            numeric(14,2) default 0,
  discount        numeric(14,2) default 0,
  notes           text,
  pdf_spaces_key  text,
  metadata        jsonb default '{}'::jsonb,
  created_by      uuid references public.profiles(id),
  created_at      timestamptz default now()
);
create index if not exists invoices_client_idx on public.invoices(client_id, issue_date desc);

create table if not exists public.invoice_items (
  id          uuid primary key default uuid_generate_v4(),
  invoice_id  uuid not null references public.invoices(id) on delete cascade,
  description text not null,
  quantity    numeric(10,2) default 1,
  unit_price  numeric(14,2) not null,
  total       numeric(14,2) not null,
  sort_order  int default 0
);

create table if not exists public.payments (
  id               uuid primary key default uuid_generate_v4(),
  receipt_number   text unique,                    -- PAY-001 (or auto-generated)
  invoice_id       uuid references public.invoices(id) on delete set null,
  client_id        uuid not null references public.clients(id),
  amount           numeric(14,2) not null,
  mode             text check (mode in ('cash','bank_transfer','upi','cheque','card','online_gateway')) not null,
  paid_at          timestamptz not null default now(),
  recorded_by      uuid references public.profiles(id),
  notes            text,
  created_at       timestamptz default now()
);

-- Auto-generate receipt numbers
create or replace function public.set_receipt_number() returns trigger as $$
begin
  if new.receipt_number is null then
    new.receipt_number := 'PAY-' || lpad(nextval('public.payments_seq')::text, 6, '0');
  end if;
  return new;
end;
$$ language plpgsql;

create sequence if not exists public.payments_seq start 1;
drop trigger if exists payments_receipt_trg on public.payments;
create trigger payments_receipt_trg before insert on public.payments
  for each row execute function public.set_receipt_number();

-- =====================================================================
-- 7. FILES (metadata; binary lives on DO Spaces)
-- =====================================================================
create table if not exists public.files (
  id            uuid primary key default uuid_generate_v4(),
  owner_type    text not null check (owner_type in ('card','catalog','client','invoice','user','comment')),
  owner_id      text not null,         -- string so it can hold UUIDs OR custom codes
  filename      text not null,
  content_type  text not null,
  size_bytes    bigint not null,
  spaces_key    text unique not null,  -- the S3 object key in DO Spaces
  visibility    text check (visibility in ('public','private')) default 'private',
  uploaded_by   uuid references public.profiles(id) on delete set null,
  created_at    timestamptz default now()
);
create index if not exists files_owner_idx on public.files(owner_type, owner_id);

-- Now wire the deferred FKs
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'catalog_products_cover_fk') then
    alter table public.catalog_products
      add constraint catalog_products_cover_fk
      foreign key (cover_file_id) references public.files(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cards_cover_fk') then
    alter table public.cards
      add constraint cards_cover_fk
      foreign key (cover_file_id) references public.files(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cards_voice_note_fk') then
    alter table public.cards
      add constraint cards_voice_note_fk
      foreign key (voice_note_file_id) references public.files(id) on delete set null;
  end if;
end $$;

-- =====================================================================
-- 8. PERSONAL TO-DO LIST (per user)
-- =====================================================================
create table if not exists public.personal_todos (
  id          uuid primary key default uuid_generate_v4(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  text        text not null,
  done        boolean default false,
  priority    text check (priority in ('low','medium','high','urgent')) default 'medium',
  due_date    date,
  -- Who the task is for, who sent it, and who was @mentioned.
  -- user_id stays the person who must do the task (their My To-Do list).
  assigned_to uuid references public.profiles(id) on delete set null,
  assigned_by uuid references public.profiles(id) on delete set null,
  mentions    uuid[] default '{}',
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);
-- Existing databases: CREATE TABLE IF NOT EXISTS will not add new columns.
alter table public.personal_todos add column if not exists assigned_to uuid references public.profiles(id) on delete set null;
alter table public.personal_todos add column if not exists assigned_by uuid references public.profiles(id) on delete set null;
alter table public.personal_todos add column if not exists mentions uuid[] default '{}';
create index if not exists personal_todos_user_idx on public.personal_todos(user_id, done);
create index if not exists personal_todos_assigned_to_idx on public.personal_todos(assigned_to);
create index if not exists personal_todos_assigned_by_idx on public.personal_todos(assigned_by);

-- =====================================================================
-- 9. NOTIFICATIONS
-- =====================================================================
create table if not exists public.notifications (
  id          uuid primary key default uuid_generate_v4(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  level       text check (level in ('info','success','warning','danger')) default 'info',
  title       text,
  body        text not null,
  link        text,
  read        boolean default false,
  created_at  timestamptz default now()
);
alter table public.notifications add column if not exists title text;
create index if not exists notifications_user_idx on public.notifications(user_id, read, created_at desc);

create table if not exists public.push_devices (
  token       text primary key,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  platform    text not null default 'android' check (platform in ('android','ios','web')),
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);
create index if not exists push_devices_user_idx on public.push_devices(user_id);

-- =====================================================================
-- 10. AUDIT LOG (immutable - no UPDATE/DELETE policy)
-- =====================================================================
create table if not exists public.audit_log (
  id          bigserial primary key,
  actor_id    uuid references public.profiles(id) on delete set null,
  action      text not null,
  entity_type text not null,
  entity_id   text,
  meta        jsonb default '{}'::jsonb,
  created_at  timestamptz default now()
);
create index if not exists audit_log_entity_idx on public.audit_log(entity_type, entity_id, created_at desc);
create index if not exists audit_log_actor_idx on public.audit_log(actor_id, created_at desc);

-- =====================================================================
-- 11. AUTOMATION RULES
-- =====================================================================
create table if not exists public.automation_rules (
  id         uuid primary key default uuid_generate_v4(),
  trigger    text not null,
  action     text not null,
  is_active  boolean default true,
  config     jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);

-- =====================================================================
-- 12. AUTO-CREATE PROFILE ON SIGNUP
-- =====================================================================
create or replace function public.handle_new_auth_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, name, role_id, initials)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'role_id', 'client'),  -- default lowest privilege
    upper(left(coalesce(new.raw_user_meta_data->>'name', new.email), 2))
  )
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- =====================================================================
-- 13. UPDATED_AT TRIGGERS
-- =====================================================================
create or replace function public.set_updated_at() returns trigger as $$
begin new.updated_at = now(); return new; end;
$$ language plpgsql;

do $$
declare t text;
begin
  for t in select unnest(array['profiles','clients','cards','catalog_products','personal_todos']) loop
    execute format('drop trigger if exists %I_set_updated_at on public.%I', t, t);
    execute format('create trigger %I_set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;

-- =====================================================================
-- 14. ATTENDANCE (owner, designer, production)
-- =====================================================================
create table if not exists public.attendance_days (
  id          uuid primary key default uuid_generate_v4(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  work_date   date not null,
  check_in    timestamptz,
  lunch_in    timestamptz,
  lunch_out   timestamptz,
  check_out   timestamptz,
  location    text,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now(),
  unique (user_id, work_date)
);
create index if not exists attendance_days_date_idx on public.attendance_days(work_date);

create table if not exists public.leave_requests (
  id          uuid primary key default uuid_generate_v4(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  leave_type  text not null,
  starts_on   date not null,
  ends_on     date not null,
  reason      text,
  status      text not null default 'submitted'
              check (status in ('submitted','pending','approved','rejected')),
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);
create index if not exists leave_requests_user_idx on public.leave_requests(user_id);

create table if not exists public.company_holidays (
  id          uuid primary key default uuid_generate_v4(),
  name        text not null,
  subtitle    text,
  holiday_on  date not null,
  icon        text default '🎉',
  fixed       boolean default true,
  created_at  timestamptz default now(),
  unique (name, holiday_on)
);

insert into public.company_holidays (name, subtitle, holiday_on, icon, fixed) values
  ('Diwali', 'Diwali', '2026-11-09', '🪔', true),
  ('Vikram Samvat New Year', 'Vikram Samvat New Year Day', '2026-11-10', '✨', true),
  ('Bhai Bij', 'Bhai Bij', '2026-11-11', '🤝', true),
  ('Christmas', 'Christmas Day', '2026-12-25', '🎄', true),
  ('Gandhi Jayanti', 'Mahatma Gandhi Birthday', '2026-10-02', '👓', true),
  ('Janmashtami', 'Janmashtami (Shravan Vad 8)', '2026-09-04', '🦚', true),
  ('Raksha Bandhan', 'Raksha Bandhan', '2026-08-28', '🎀', true),
  ('Independence Day', 'Independence Day', '2026-08-15', '🇮🇳', true),
  ('Holi - Dhulati', 'Hol 2nd Day (Dhulati)', '2026-03-04', '🎨', true),
  ('Republic Day', 'Republic Day', '2026-01-26', '🏛️', true)
on conflict (name, holiday_on) do nothing;

do $$
declare t text;
begin
  for t in select unnest(array['attendance_days','leave_requests']) loop
    execute format('drop trigger if exists %I_set_updated_at on public.%I', t, t);
    execute format('create trigger %I_set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;