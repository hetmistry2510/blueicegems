-- =====================================================================
-- Aurum ERP - Seed: roles, permissions, departments, pricing tiers, categories
-- Run AFTER schema.sql + rls.sql, BEFORE creating real users.
-- =====================================================================

-- Pricing tiers
insert into public.pricing_tiers(id, name, discount) values
  ('retail', 'Retail', 0),
  ('ws-a',   'Wholesale-A', 10),
  ('ws-b',   'Wholesale-B', 15),
  ('vip',    'VIP', 22)
on conflict (id) do update set name = excluded.name, discount = excluded.discount;

-- Roles (system roles first; team can add custom roles later)
insert into public.roles(id, name, icon, color, description, is_system) values
  ('owner',      'Owner',          '👑', '#1e2a5e', 'Full system access. Business owner.',                true),
  ('sales',      'Sales',          '💼', '#b46b00', 'Handles client requests, approvals, follow-ups.',    false),
  ('hod',        'Head of Design', '🎨', '#6d28d9', 'Assigns work, tracks designer workload and progress.', false),
  ('designer',   'Designer',       '✏️', '#117a4d', 'Executes assigned designs, logs time, uploads files.', false),
  ('accountant', 'Accountant',     '📊', '#1a5fb4', 'Manages invoices, payments, reconciliation, tax reports.', false),
  ('client',     'Client',         '🙋', '#c9a86c', 'External customer - submits orders, tracks progress.', true)
on conflict (id) do update set name = excluded.name, icon = excluded.icon, color = excluded.color, description = excluded.description;

-- Role → permission keys
-- Owner gets everything (loop below). Other roles get a starter set.
insert into public.role_permissions(role_id, permission_key) values
  -- Sales
  ('sales','view_all_boards'),('sales','create_cards'),('sales','edit_cards'),('sales','approve_designs'),('sales','manage_columns'),
  ('sales','view_clients'),('sales','create_clients'),('sales','edit_clients'),('sales','view_opportunity'),
  ('sales','view_invoices'),('sales','create_invoices'),('sales','edit_invoices'),('sales','record_payment'),('sales','send_invoice'),
  ('sales','view_catalog'),('sales','view_reports'),('sales','view_gst'),('sales','export_data'),('sales','view_audit_log'),

  -- HOD
  ('hod','view_all_boards'),('hod','create_cards'),('hod','edit_cards'),('hod','assign_designers'),('hod','manage_columns'),
  ('hod','view_clients'),('hod','view_catalog'),('hod','view_reports'),('hod','export_data'),

  -- Designer (workspace only: boards, cards. No catalog, clients, orders, or finance.)
  ('designer','view_all_boards'),('designer','create_cards'),('designer','edit_cards'),

  -- Accountant
  ('accountant','view_invoices'),('accountant','create_invoices'),('accountant','edit_invoices'),('accountant','record_payment'),
  ('accountant','send_invoice'),('accountant','issue_refunds'),
  ('accountant','view_clients'),('accountant','view_reports'),('accountant','view_gst'),('accountant','export_data'),
  ('accountant','view_audit_log'),

  -- Client
  ('client','view_catalog')
on conflict do nothing;

-- Designers must not keep catalog access from an older seed.
delete from public.role_permissions
where role_id = 'designer' and permission_key = 'view_catalog';

-- Owner: grant every permission ever referenced
insert into public.role_permissions(role_id, permission_key)
select 'owner', permission_key
from (
  values
    ('view_all_boards'),('create_boards'),('edit_boards'),('delete_boards'),
    ('create_cards'),('edit_cards'),('delete_cards'),('assign_designers'),
    ('approve_designs'),('manage_columns'),
    ('view_clients'),('create_clients'),('edit_clients'),('delete_clients'),('view_opportunity'),
    ('view_invoices'),('create_invoices'),('edit_invoices'),('record_payment'),('issue_refunds'),
    ('set_credit_limits'),('override_credit_hold'),('view_cost_data'),('view_margin'),('send_invoice'),
    ('view_catalog'),('manage_catalog'),('manage_pricing_tiers'),
    ('view_reports'),('view_pnl'),('view_gst'),('export_data'),
    ('invite_members'),('edit_members'),('remove_members'),('manage_roles'),('manage_departments'),('view_salary'),
    ('manage_automations'),('view_audit_log'),('manage_settings')
) as p(permission_key)
on conflict do nothing;

-- Departments
insert into public.departments(id, name, icon, color, description) values
  ('d1','Executive',       '👑','#1e2a5e','Business leadership & ownership'),
  ('d2','Sales & CRM',     '💼','#b46b00','Client relationships, deals, follow-ups'),
  ('d4','Production',      '🏭','#a87a1e','Manufacturing - wax, casting, setting, polish, QC'),
  ('d5','Finance & Admin', '📊','#1a5fb4','Accounts, tax, invoicing, operations')
on conflict (id) do update set name = excluded.name, icon = excluded.icon;

-- Design Studio is no longer a department. Clear members, then delete it.
update public.profiles
set department_id = null
where department_id in (
  select id from public.departments
  where id = 'd3' or lower(trim(name)) = 'design studio'
);
delete from public.departments
where id = 'd3' or lower(trim(name)) = 'design studio';

-- Catalog categories
insert into public.catalog_categories(id, name, icon, color, description, sort_order) values
  ('cat_ring',     'Rings',     '💍','#b46b00','Engagement, cocktail, bands & solitaires', 1),
  ('cat_necklace', 'Necklaces', '📿','#6d28d9','Riviera, polki, chokers, mangalsutras',    2),
  ('cat_earring',  'Earrings',  '👂','#117a4d','Studs, drops, chandeliers, jhumkas',       3),
  ('cat_pendant',  'Pendants',  '📍','#1a5fb4','Solitaire, gemstone, motif pendants',      4),
  ('cat_bracelet', 'Bracelets', '💎','#0f766e','Tennis, bangles, charm, kada',             5)
on conflict (id) do update set name = excluded.name, icon = excluded.icon, sort_order = excluded.sort_order;

-- Default automations
insert into public.automation_rules(trigger, action, is_active) values
  ('Sales approves design',            'Move to New Design Request, notify HOD',   true),
  ('Sales approval pending > 1 day',   'Send reminder to assigned salesperson',     true),
  ('Sales approval pending > 2 days',  'Escalate to manager + Owner',               true),
  ('Designer marks Done',              'Move to Design Done, notify Sales',         true),
  ('Client confirms order',            'Move to Confirmed Order, auto-generate invoice', true),
  ('Customer reaches 80% credit',      'Notify Owner + Sales',                      true),
  ('Customer exceeds credit limit',    'Block order, set Credit Hold, notify Owner',true),
  ('Payment received',                 'Update outstanding, auto-release held orders', true),
  ('Invoice overdue',                  'Send reminder day 1, 7, 14, 30',            true),
  ('Shipping tracking added',          'Notify client via SMS + Email',             true)
on conflict do nothing;

-- Older seeds moved an approved design straight into Design in Progress.
update public.automation_rules
set action = 'Move to New Design Request, notify HOD'
where trigger = 'Sales approves design'
  and action ilike '%in progress%';
