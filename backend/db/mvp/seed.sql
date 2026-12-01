-- =====================================================================
-- Blue Ice Gems — MVP seed (system roles + permissions + sample catalog)
--   Run AFTER schema.sql
--   Does NOT create auth users — create the owner in Supabase Auth UI,
--   then run the profile link block at the bottom with that user's UUID.
-- =====================================================================

-- --------- System roles ---------
insert into public.roles (id, name, description, is_system) values
  ('owner',     'Owner',     'Full access including cost and margins', true),
  ('sales',     'Sales',     'Clients, catalog prices, orders', true),
  ('inventory', 'Inventory', 'Stock receive/adjust and product qty', true),
  ('staff',     'Staff',     'Limited read / assigned work', true)
on conflict (id) do update
  set name = excluded.name,
      description = excluded.description,
      is_system = excluded.is_system;

-- --------- Permission keys (MVP) ---------
-- Clear and re-seed role matrix for idempotent re-runs of this file.
delete from public.role_permissions
 where role_id in ('owner', 'sales', 'inventory', 'staff');

insert into public.role_permissions (role_id, permission_key) values
  -- owner
  ('owner', 'users.manage'),
  ('owner', 'roles.manage'),
  ('owner', 'clients.read'),
  ('owner', 'clients.write'),
  ('owner', 'products.read'),
  ('owner', 'products.write'),
  ('owner', 'products.view_cost'),
  ('owner', 'orders.read'),
  ('owner', 'orders.write'),
  ('owner', 'orders.confirm'),
  ('owner', 'inventory.read'),
  ('owner', 'inventory.write'),
  -- sales
  ('sales', 'clients.read'),
  ('sales', 'clients.write'),
  ('sales', 'products.read'),
  ('sales', 'orders.read'),
  ('sales', 'orders.write'),
  ('sales', 'orders.confirm'),
  ('sales', 'inventory.read'),
  -- inventory
  ('inventory', 'products.read'),
  ('inventory', 'products.write'),
  ('inventory', 'inventory.read'),
  ('inventory', 'inventory.write'),
  ('inventory', 'orders.read'),
  -- staff
  ('staff', 'products.read'),
  ('staff', 'orders.read'),
  ('staff', 'inventory.read');

-- --------- Sample client (safe to re-run) ---------
insert into public.clients (code, name, contact, email, city, status)
values ('CL-001', 'Demo Buyer Co', 'Alex Buyer', 'buyer@example.com', 'New York', 'active')
on conflict (code) do update
  set name = excluded.name,
      contact = excluded.contact,
      email = excluded.email,
      city = excluded.city,
      status = excluded.status,
      deleted_at = null,
      updated_at = now();

-- --------- Sample products ---------
insert into public.products (sku, name, stone_type, unit_price, cost_price, weight_ct, qty_on_hand, status)
values
  ('SKU-DIA-010', 'Round Diamond 1.0ct', 'diamond', 5200.00, 4100.00, 1.000, 10, 'active'),
  ('SKU-SAP-025', 'Blue Sapphire 2.5ct', 'sapphire', 1800.00, 1200.00, 2.500, 6, 'active'),
  ('SKU-EME-015', 'Emerald Oval 1.5ct', 'emerald', 2400.00, 1750.00, 1.500, 4, 'active')
on conflict (sku) do update
  set name = excluded.name,
      stone_type = excluded.stone_type,
      unit_price = excluded.unit_price,
      cost_price = excluded.cost_price,
      weight_ct = excluded.weight_ct,
      -- do not clobber live stock on re-seed if already moved
      qty_on_hand = public.products.qty_on_hand,
      status = excluded.status,
      deleted_at = null,
      updated_at = now();

-- =====================================================================
-- Link first owner profile (EDIT BEFORE RUNNING)
-- 1) Supabase → Authentication → Users → Add user (email + password)
-- 2) Copy that user's UUID
-- 3) Replace BOTH placeholders below, then run this block once
-- =====================================================================
/*
insert into public.profiles (id, code, name, email, role_id, is_active)
values (
  '3e1cc964-ebbc-4e9d-8c88-119f7ead9b6b',  -- auth.users.id
  'EMP-001',
  'Blue Ice Owner',
  'blueicegems@gmail.com',             -- same email as auth user
  'owner',
  true
)
on conflict (id) do update
  set code = excluded.code,
      name = excluded.name,
      email = excluded.email,
      role_id = excluded.role_id,
      is_active = true,
      deleted_at = null,
      updated_at = now();
*/
