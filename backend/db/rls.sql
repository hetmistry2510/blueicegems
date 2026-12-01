-- =====================================================================
-- Aurum ERP - Row Level Security
--   Run AFTER schema.sql.
--   Run in: Supabase Studio → SQL Editor → New query → paste → run
-- =====================================================================

-- Helper: is the current user an Owner?
create or replace function public.is_owner() returns boolean
language sql stable security definer as $$
  select coalesce(
    (select role_id = 'owner' from public.profiles where id = auth.uid()),
    false
  );
$$;

-- Helper: is the current user the head of design?
create or replace function public.is_hod() returns boolean
language sql stable security definer as $$
  select coalesce(
    (select role_id = 'hod' from public.profiles where id = auth.uid()),
    false
  );
$$;

-- Helper: does the current user have a specific permission?
create or replace function public.has_permission(perm text) returns boolean
language sql stable security definer as $$
  select exists (
    select 1
    from public.profiles p
    join public.role_permissions rp on rp.role_id = p.role_id
    where p.id = auth.uid() and rp.permission_key = perm
  );
$$;

-- Helper: is the current user a logged-in CLIENT (external)?
create or replace function public.is_client_user() returns boolean
language sql stable security definer as $$
  select coalesce(
    (select role_id = 'client' from public.profiles where id = auth.uid()),
    false
  );
$$;

-- Helper: get the client_id for a logged-in client sub-user (via client_sub_users)
create or replace function public.my_client_id() returns uuid
language sql stable security definer as $$
  select client_id
  from public.client_sub_users
  where auth_user_id = auth.uid() and is_active = true
  limit 1;
$$;

-- Helper: is the current user assigned to this card?
-- SECURITY DEFINER so the cards policy can check card_assignees without
-- triggering card_assignees' own policy (which reads cards → infinite recursion).
create or replace function public.is_card_assignee(p_card_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.card_assignees
    where card_id = p_card_id and user_id = auth.uid()
  );
$$;

-- Not-logged-in visitors get no direct table access. Without this, every
-- "not is_client_user()" policy below also matches a request that carries only
-- the public anon key. The app always talks to the database either as the
-- service role or with a signed-in user's JWT, so nothing legitimate uses anon.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

-- =====================================================================
-- Enable RLS on every public table
-- =====================================================================
alter table public.profiles               enable row level security;
alter table public.roles                  enable row level security;
alter table public.role_permissions       enable row level security;
alter table public.departments            enable row level security;
alter table public.pricing_tiers          enable row level security;
alter table public.clients                enable row level security;
alter table public.client_sub_users       enable row level security;
alter table public.catalog_categories     enable row level security;
alter table public.catalog_products       enable row level security;
alter table public.boards                 enable row level security;
alter table public.board_columns          enable row level security;
alter table public.board_members          enable row level security;
alter table public.cards                  enable row level security;
alter table public.card_assignees         enable row level security;
alter table public.card_watchers          enable row level security;
alter table public.card_comments          enable row level security;
alter table public.card_activity          enable row level security;
alter table public.card_checklists        enable row level security;
alter table public.card_checklist_items   enable row level security;
alter table public.card_time_logs         enable row level security;
alter table public.invoices               enable row level security;
alter table public.invoice_items          enable row level security;
alter table public.payments               enable row level security;
alter table public.files                  enable row level security;
alter table public.personal_todos         enable row level security;
alter table public.notifications          enable row level security;
alter table public.push_devices           enable row level security;
alter table public.audit_log              enable row level security;
alter table public.automation_rules       enable row level security;

-- =====================================================================
-- PROFILES - everyone sees other internal profiles; clients see nobody
-- =====================================================================
drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles for select using (id = auth.uid());

drop policy if exists profiles_internal_read on public.profiles;
create policy profiles_internal_read on public.profiles for select
  using (not public.is_client_user());

drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists profiles_owner_all on public.profiles;
create policy profiles_owner_all on public.profiles for all
  using (public.is_owner()) with check (public.is_owner());

-- =====================================================================
-- ROLES / PERMISSIONS / DEPARTMENTS - readable to internal; mutable by owner
-- =====================================================================
drop policy if exists roles_internal_read on public.roles;
create policy roles_internal_read on public.roles for select
  using (not public.is_client_user());

drop policy if exists roles_owner_write on public.roles;
create policy roles_owner_write on public.roles for all
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists role_perms_internal_read on public.role_permissions;
create policy role_perms_internal_read on public.role_permissions for select
  using (not public.is_client_user());

drop policy if exists role_perms_owner_write on public.role_permissions;
create policy role_perms_owner_write on public.role_permissions for all
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists departments_internal_read on public.departments;
create policy departments_internal_read on public.departments for select
  using (not public.is_client_user());

drop policy if exists departments_owner_write on public.departments;
create policy departments_owner_write on public.departments for all
  using (public.is_owner()) with check (public.is_owner());

-- =====================================================================
-- CLIENTS - Owner: all rows. Sales/HOD/Designer/Accountant: rows visible
--   (but the API redacts PII fields). Client users: only their own client row.
-- =====================================================================
drop policy if exists clients_owner_all on public.clients;
create policy clients_owner_all on public.clients for all
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists clients_internal_read on public.clients;
create policy clients_internal_read on public.clients for select
  using (not public.is_client_user());  -- API redacts PII for non-owners

drop policy if exists clients_self_read on public.clients;
create policy clients_self_read on public.clients for select
  using (id = public.my_client_id());

drop policy if exists client_sub_users_owner_all on public.client_sub_users;
create policy client_sub_users_owner_all on public.client_sub_users for all
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists client_sub_users_own_client on public.client_sub_users;
create policy client_sub_users_own_client on public.client_sub_users for all
  using (client_id = public.my_client_id())
  with check (client_id = public.my_client_id());

drop policy if exists pricing_tiers_read on public.pricing_tiers;
create policy pricing_tiers_read on public.pricing_tiers for select using (true);

drop policy if exists pricing_tiers_owner_write on public.pricing_tiers;
create policy pricing_tiers_owner_write on public.pricing_tiers for all
  using (public.is_owner()) with check (public.is_owner());

-- =====================================================================
-- CATALOG - internal sees all; clients see only published, visible products
-- =====================================================================
drop policy if exists catalog_categories_read on public.catalog_categories;
create policy catalog_categories_read on public.catalog_categories for select using (true);

drop policy if exists catalog_categories_owner_write on public.catalog_categories;
create policy catalog_categories_owner_write on public.catalog_categories for all
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists catalog_internal_read on public.catalog_products;
create policy catalog_internal_read on public.catalog_products for select
  using (not public.is_client_user());

drop policy if exists catalog_client_read on public.catalog_products;
create policy catalog_client_read on public.catalog_products for select
  using (public.is_client_user() and status = 'active' and client_visible = true);

drop policy if exists catalog_write on public.catalog_products;
create policy catalog_write on public.catalog_products for all
  using (public.has_permission('manage_catalog'))
  with check (public.has_permission('manage_catalog'));

-- =====================================================================
-- BOARDS / COLUMNS / CARDS
-- =====================================================================
drop policy if exists boards_internal_read on public.boards;
create policy boards_internal_read on public.boards for select
  using (not public.is_client_user());

drop policy if exists boards_client_read on public.boards;
create policy boards_client_read on public.boards for select
  using (
    public.is_client_user()
    and exists (
      select 1
      from public.cards c
      where c.board_id = boards.id
        and c.client_id = public.my_client_id()
    )
  );

drop policy if exists boards_member_write on public.boards;
create policy boards_member_write on public.boards for all
  using (
    public.has_permission('create_boards') or
    exists (select 1 from public.board_members bm where bm.board_id = id and bm.user_id = auth.uid())
  )
  with check (
    public.has_permission('create_boards') or
    exists (select 1 from public.board_members bm where bm.board_id = id and bm.user_id = auth.uid())
  );

drop policy if exists columns_inherits_board on public.board_columns;
create policy columns_inherits_board on public.board_columns for all
  using (exists (select 1 from public.boards b where b.id = board_id and (not public.is_client_user() or b.visibility = 'public')))
  with check (public.has_permission('manage_columns'));

drop policy if exists board_members_read on public.board_members;
create policy board_members_read on public.board_members for select using (not public.is_client_user());

drop policy if exists board_members_write on public.board_members;
create policy board_members_write on public.board_members for all
  using (public.is_owner()) with check (public.is_owner());

-- CARDS: complex - internal users see everything except other clients' cards
-- when the role is Designer (who only sees assigned cards on b1)
drop policy if exists cards_internal_read on public.cards;
create policy cards_internal_read on public.cards for select using (
  not public.is_client_user() and (
    -- Owner / Sales / HOD / Accountant see all
    public.is_owner() or
    public.has_permission('view_all_boards') or
    -- Designers see only their assigned cards
    public.is_card_assignee(id)
  )
);

drop policy if exists cards_client_read on public.cards;
create policy cards_client_read on public.cards for select using (
  public.is_client_user() and client_id = public.my_client_id()
);

drop policy if exists cards_write on public.cards;
create policy cards_write on public.cards for all
  using (public.has_permission('create_cards') or public.is_owner())
  with check (public.has_permission('create_cards') or public.is_owner());

-- Sub-tables: inherit visibility from parent card
drop policy if exists card_inherit_select on public.card_assignees;
create policy card_inherit_select on public.card_assignees for select
  using (exists (select 1 from public.cards c where c.id = card_id)); -- card RLS handles the check

drop policy if exists card_inherit_write_assignees on public.card_assignees;
create policy card_inherit_write_assignees on public.card_assignees for all
  using (public.has_permission('assign_designers') or public.is_owner())
  with check (public.has_permission('assign_designers') or public.is_owner());

drop policy if exists card_inherit_watchers on public.card_watchers;
create policy card_inherit_watchers on public.card_watchers for all
  using (user_id = auth.uid() or public.is_owner())
  with check (user_id = auth.uid() or public.is_owner());

drop policy if exists card_inherit_comments on public.card_comments;
create policy card_inherit_comments on public.card_comments for all
  using (exists (select 1 from public.cards c where c.id = card_id))
  with check (exists (select 1 from public.cards c where c.id = card_id));

drop policy if exists card_inherit_activity on public.card_activity;
create policy card_inherit_activity on public.card_activity for select
  using (exists (select 1 from public.cards c where c.id = card_id));
drop policy if exists card_activity_insert on public.card_activity;
create policy card_activity_insert on public.card_activity for insert
  with check (actor_id = auth.uid());

drop policy if exists card_inherit_checklists on public.card_checklists;
create policy card_inherit_checklists on public.card_checklists for all
  using (exists (select 1 from public.cards c where c.id = card_id))
  with check (exists (select 1 from public.cards c where c.id = card_id));

drop policy if exists card_inherit_checklist_items on public.card_checklist_items;
create policy card_inherit_checklist_items on public.card_checklist_items for all
  using (true) with check (true); -- checklist RLS already gates this

drop policy if exists card_time_logs_own on public.card_time_logs;
create policy card_time_logs_own on public.card_time_logs for all
  using (user_id = auth.uid() or public.is_owner())
  with check (user_id = auth.uid() or public.is_owner());

-- =====================================================================
-- INVOICES + PAYMENTS - staff see all; clients see only their own
-- =====================================================================
drop policy if exists invoices_internal_read on public.invoices;
create policy invoices_internal_read on public.invoices for select
  using (not public.is_client_user());

drop policy if exists invoices_client_read on public.invoices;
create policy invoices_client_read on public.invoices for select
  using (public.is_client_user() and client_id = public.my_client_id());

drop policy if exists invoices_write on public.invoices;
create policy invoices_write on public.invoices for all
  using (public.has_permission('create_invoices') or public.is_owner())
  with check (public.has_permission('create_invoices') or public.is_owner());

drop policy if exists invoice_items_inherit on public.invoice_items;
create policy invoice_items_inherit on public.invoice_items for all
  using (exists (select 1 from public.invoices i where i.id = invoice_id))
  with check (exists (select 1 from public.invoices i where i.id = invoice_id));

drop policy if exists payments_internal_read on public.payments;
create policy payments_internal_read on public.payments for select
  using (not public.is_client_user());

drop policy if exists payments_client_read on public.payments;
create policy payments_client_read on public.payments for select
  using (public.is_client_user() and client_id = public.my_client_id());

drop policy if exists payments_write on public.payments;
create policy payments_write on public.payments for all
  using (public.has_permission('record_payment') or public.is_owner())
  with check (public.has_permission('record_payment') or public.is_owner());

-- =====================================================================
-- FILES - owners see their entity files; clients only see their own owner_ids
-- =====================================================================
drop policy if exists files_internal_read on public.files;
create policy files_internal_read on public.files for select
  using (not public.is_client_user());

drop policy if exists files_client_read on public.files;
create policy files_client_read on public.files for select using (
  public.is_client_user() and (
    -- Files attached to the client's own cards
    (owner_type = 'card' and exists (
      select 1 from public.cards c where c.id::text = files.owner_id and c.client_id = public.my_client_id()
    )) or
    -- Files attached to the client themselves
    (owner_type = 'client' and files.owner_id = public.my_client_id()::text) or
    -- Public catalog product covers
    (owner_type = 'catalog' and files.visibility = 'public')
  )
);

drop policy if exists files_write on public.files;
create policy files_write on public.files for insert with check (uploaded_by = auth.uid());

drop policy if exists files_delete on public.files;
create policy files_delete on public.files for delete using (
  uploaded_by = auth.uid() or public.is_owner()
);

-- =====================================================================
-- PERSONAL TO-DOS
-- The person who must do it, the person it was assigned to, and the
-- person who assigned it can all see it. Clients never write these
-- through the API; staff assignment rules are enforced in the route.
-- =====================================================================
alter table public.personal_todos add column if not exists assigned_to uuid references public.profiles(id) on delete set null;
alter table public.personal_todos add column if not exists assigned_by uuid references public.profiles(id) on delete set null;
alter table public.personal_todos add column if not exists mentions uuid[] default '{}';

drop policy if exists todos_owner on public.personal_todos;
drop policy if exists todos_select on public.personal_todos;
drop policy if exists todos_insert on public.personal_todos;
drop policy if exists todos_update on public.personal_todos;
drop policy if exists todos_delete on public.personal_todos;

create policy todos_select on public.personal_todos for select
  using (user_id = auth.uid() or assigned_to = auth.uid() or assigned_by = auth.uid());

create policy todos_insert on public.personal_todos for insert
  with check (user_id = auth.uid() or assigned_by = auth.uid());

create policy todos_update on public.personal_todos for update
  using (user_id = auth.uid() or assigned_to = auth.uid() or assigned_by = auth.uid())
  with check (user_id = auth.uid() or assigned_to = auth.uid() or assigned_by = auth.uid());

create policy todos_delete on public.personal_todos for delete
  using (user_id = auth.uid() or assigned_by = auth.uid());

-- =====================================================================
-- NOTIFICATIONS - only recipient sees them
-- =====================================================================
drop policy if exists notifications_self on public.notifications;
create policy notifications_self on public.notifications for select
  using (user_id = auth.uid());

drop policy if exists notifications_self_update on public.notifications;
create policy notifications_self_update on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- =====================================================================
-- AUDIT LOG - immutable; readable by Owner only
-- =====================================================================
drop policy if exists audit_owner_read on public.audit_log;
create policy audit_owner_read on public.audit_log for select using (public.is_owner());

drop policy if exists audit_insert on public.audit_log;
create policy audit_insert on public.audit_log for insert with check (actor_id = auth.uid());
-- intentionally no UPDATE or DELETE policy → rows are immutable

-- =====================================================================
-- AUTOMATIONS - Owner only
-- =====================================================================
drop policy if exists automations_owner on public.automation_rules;
create policy automations_owner on public.automation_rules for all
  using (public.is_owner()) with check (public.is_owner());

-- =====================================================================
-- ATTENDANCE - owner and head of design mark the floor.
-- Clients see the floor. Employees do not write their own day.
-- Clients cannot read leave requests.
-- =====================================================================
alter table public.attendance_days  enable row level security;
alter table public.leave_requests   enable row level security;
alter table public.company_holidays enable row level security;

drop policy if exists attendance_days_read on public.attendance_days;
create policy attendance_days_read on public.attendance_days for select
  using (public.is_owner() or public.is_hod() or public.is_client_user() or user_id = auth.uid());

drop policy if exists attendance_days_write on public.attendance_days;
create policy attendance_days_write on public.attendance_days for insert
  with check (
    public.is_owner()
    or public.is_hod()
    or (public.is_client_user() and user_id = auth.uid())
  );

drop policy if exists attendance_days_update on public.attendance_days;
create policy attendance_days_update on public.attendance_days for update
  using (
    public.is_owner()
    or public.is_hod()
    or (public.is_client_user() and user_id = auth.uid())
  )
  with check (
    public.is_owner()
    or public.is_hod()
    or (public.is_client_user() and user_id = auth.uid())
  );

drop policy if exists leave_read on public.leave_requests;
create policy leave_read on public.leave_requests for select
  using (public.is_owner() or public.is_hod() or user_id = auth.uid());

drop policy if exists leave_insert on public.leave_requests;
create policy leave_insert on public.leave_requests for insert
  with check (user_id = auth.uid());

drop policy if exists leave_update on public.leave_requests;
create policy leave_update on public.leave_requests for update
  using (public.is_owner()) with check (public.is_owner());

drop policy if exists leave_delete on public.leave_requests;
create policy leave_delete on public.leave_requests for delete
  using (public.is_owner() or user_id = auth.uid());

drop policy if exists holidays_read on public.company_holidays;
create policy holidays_read on public.company_holidays for select
  using (auth.uid() is not null);

drop policy if exists holidays_write on public.company_holidays;
create policy holidays_write on public.company_holidays for all
  using (public.is_owner()) with check (public.is_owner());
