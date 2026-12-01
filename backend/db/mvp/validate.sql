-- =====================================================================
-- Blue Ice Gems — MVP validation (run AFTER schema.sql + seed.sql)
--   Proves core paths before any UI work:
--   1) roles / permissions seeded
--   2) client + products exist
--   3) open-orders-per-client query path
--   4) confirm_order drops stock and writes inventory_movements
--   5) money/weight are numeric; soft-delete columns exist
--
--   Requires at least one row in public.profiles (link owner — see seed.sql).
-- =====================================================================

-- ---------------------------------------------------------------------
-- A. Structural checks (always run)
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.roles') is null
     or to_regclass('public.profiles') is null
     or to_regclass('public.clients') is null
     or to_regclass('public.products') is null
     or to_regclass('public.orders') is null
     or to_regclass('public.order_items') is null
     or to_regclass('public.inventory_movements') is null then
    raise exception 'MVP tables missing — run backend/db/mvp/schema.sql first';
  end if;

  if not exists (select 1 from public.roles where id = 'owner' and is_system) then
    raise exception 'system roles missing — run backend/db/mvp/seed.sql';
  end if;

  if not exists (
    select 1 from public.role_permissions where role_id = 'owner' and permission_key = 'orders.confirm'
  ) then
    raise exception 'owner permissions missing — re-run seed.sql';
  end if;

  if not exists (select 1 from public.clients where code = 'CL-001' and deleted_at is null) then
    raise exception 'sample client CL-001 missing — re-run seed.sql';
  end if;

  if (select count(*) from public.products where deleted_at is null) < 1 then
    raise exception 'sample products missing — re-run seed.sql';
  end if;

  raise notice 'OK structural: tables, roles, permissions, sample client/products';
end $$;

-- Money / weight must be numeric (not float)
do $$
declare
  bad int;
begin
  select count(*) into bad
  from information_schema.columns
  where table_schema = 'public'
    and table_name in ('products', 'orders', 'order_items', 'inventory_movements')
    and column_name in (
      'unit_price', 'cost_price', 'weight_ct', 'qty_on_hand',
      'subtotal', 'quantity', 'line_total', 'quantity_delta'
    )
    and data_type not in ('numeric');

  if bad > 0 then
    raise exception '% money/qty/weight columns are not numeric', bad;
  end if;

  raise notice 'OK precision: money/weight/qty columns are numeric';
end $$;

-- Soft-delete columns present on business tables
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'orders' and column_name = 'deleted_at'
  ) then
    raise exception 'orders.deleted_at missing';
  end if;
  raise notice 'OK soft-delete: deleted_at present on orders (and peers in schema)';
end $$;

-- ---------------------------------------------------------------------
-- B. Query path: open orders for a client
--    (draft/confirmed/packed/shipped count as open; closed/cancelled do not)
-- ---------------------------------------------------------------------
-- Example (read-only): how many open orders does client CL-001 have?
select
  c.code as client_code,
  c.name as client_name,
  count(o.id) as open_order_count
from public.clients c
left join public.orders o
  on o.client_id = c.id
 and o.deleted_at is null
 and o.status in ('draft', 'confirmed', 'packed', 'shipped')
where c.code = 'CL-001'
  and c.deleted_at is null
group by c.code, c.name;

-- ---------------------------------------------------------------------
-- C. Smoke test: create order → confirm → stock drops
-- ---------------------------------------------------------------------
do $$
declare
  v_actor     uuid;
  v_client    uuid;
  v_product   uuid;
  v_order     uuid;
  v_sku       text;
  qty_before  numeric(12,2);
  qty_after   numeric(12,2);
  open_before int;
  open_after  int;
  move_count  int;
  line_total  numeric(14,2);
begin
  select id into v_actor
    from public.profiles
   where deleted_at is null and is_active
   order by created_at
   limit 1;

  if v_actor is null then
    raise exception
      'No profiles found. Create an Auth user, then link public.profiles (see seed.sql), then re-run validate.sql';
  end if;

  select id into v_client
    from public.clients
   where code = 'CL-001' and deleted_at is null;

  select id, sku, qty_on_hand
    into v_product, v_sku, qty_before
    from public.products
   where sku = 'SKU-DIA-010' and deleted_at is null
   for update;

  if v_product is null then
    raise exception 'product SKU-DIA-010 missing';
  end if;

  if qty_before < 1 then
    -- top up via receive movement so confirm can run
    insert into public.inventory_movements (
      product_id, quantity_delta, reason, note, created_by
    ) values (
      v_product, 5, 'receive', 'validate.sql top-up', v_actor
    );
    select qty_on_hand into qty_before from public.products where id = v_product;
  end if;

  select count(*) into open_before
    from public.orders
   where client_id = v_client
     and deleted_at is null
     and status in ('draft', 'confirmed', 'packed', 'shipped');

  insert into public.orders (order_number, client_id, created_by, status, currency, notes)
  values ('', v_client, v_actor, 'draft', 'USD', 'validate.sql smoke order')
  returning id into v_order;

  insert into public.order_items (order_id, product_id, quantity, unit_price, line_total, sort_order)
  values (v_order, v_product, 1, 5200.00, 0, 0)
  returning line_total into line_total;

  if line_total <> 5200.00 then
    raise exception 'line_total trigger failed: expected 5200.00 got %', line_total;
  end if;

  perform public.confirm_order(v_order, v_actor);

  select qty_on_hand into qty_after from public.products where id = v_product;

  if qty_after <> qty_before - 1 then
    raise exception 'stock after confirm wrong: before=% after=% (sku %)',
      qty_before, qty_after, v_sku;
  end if;

  select count(*) into move_count
    from public.inventory_movements
   where order_id = v_order and reason = 'order_confirm';

  if move_count < 1 then
    raise exception 'no inventory_movements row written on confirm';
  end if;

  select count(*) into open_after
    from public.orders
   where client_id = v_client
     and deleted_at is null
     and status in ('draft', 'confirmed', 'packed', 'shipped');

  if open_after <> open_before + 1 then
    raise exception 'open order count did not increase by 1 (before=% after=%)',
      open_before, open_after;
  end if;

  -- soft-delete must not wipe history: mark deleted, movement + order row remain
  update public.orders set deleted_at = now() where id = v_order;

  if not exists (select 1 from public.orders where id = v_order and deleted_at is not null) then
    raise exception 'soft-delete on orders failed';
  end if;

  if not exists (select 1 from public.inventory_movements where order_id = v_order) then
    raise exception 'inventory history lost after order soft-delete';
  end if;

  raise notice 'OK smoke: user+role present, order+items created, stock %, movements logged, open-orders path works, soft-delete safe',
    qty_after;
end $$;

-- ---------------------------------------------------------------------
-- D. Handy readouts after smoke test
-- ---------------------------------------------------------------------
select id, code, name, role_id, is_active
  from public.profiles
 where deleted_at is null
 order by created_at;

select sku, name, unit_price, weight_ct, qty_on_hand, status
  from public.products
 where deleted_at is null
 order by sku;

select
  c.code as client_code,
  count(o.id) filter (
    where o.status in ('draft', 'confirmed', 'packed', 'shipped')
  ) as open_orders,
  count(o.id) as all_non_deleted_orders
from public.clients c
left join public.orders o
  on o.client_id = c.id and o.deleted_at is null
where c.deleted_at is null
group by c.code
order by c.code;

select m.created_at, p.sku, m.quantity_delta, m.reason, m.note
  from public.inventory_movements m
  join public.products p on p.id = m.product_id
 order by m.created_at desc
 limit 20;
