-- =====================================================================
-- Blue Ice Gems — MVP schema (new company)
--   Run in: Supabase Studio → SQL Editor → New query → paste → run
--   Idempotent: safe to re-run during development.
--   Create order: roles → profiles → clients → products → orders → stock
-- =====================================================================

create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- =====================================================================
-- 1. ROLES + PERMISSIONS
-- =====================================================================
create table if not exists public.roles (
  id          text primary key,              -- owner, sales, inventory, staff
  name        text not null,
  description text,
  is_system   boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists public.role_permissions (
  role_id        text not null references public.roles(id) on delete cascade,
  permission_key text not null,
  primary key (role_id, permission_key)
);
create index if not exists role_permissions_role_idx
  on public.role_permissions(role_id);

-- =====================================================================
-- 2. PROFILES (extends auth.users)
-- =====================================================================
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  code          text unique,                 -- EMP-001
  name          text not null,
  email         text not null,
  phone         text,
  role_id       text not null references public.roles(id),
  is_active     boolean not null default true,
  deleted_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists profiles_role_idx on public.profiles(role_id)
  where deleted_at is null;

-- =====================================================================
-- 3. CLIENTS
-- =====================================================================
create table if not exists public.clients (
  id            uuid primary key default uuid_generate_v4(),
  code          text not null,               -- CL-001
  name          text not null,
  contact       text,
  email         text,
  phone         text,
  city          text,
  status        text not null default 'active'
                  check (status in ('active', 'suspended')),
  notes         text,
  deleted_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint clients_code_unique unique (code)
);
create index if not exists clients_active_idx on public.clients(code)
  where deleted_at is null;

-- =====================================================================
-- 4. PRODUCTS (catalog + on-hand qty)
-- =====================================================================
create table if not exists public.products (
  id            uuid primary key default uuid_generate_v4(),
  sku           text not null,
  name          text not null,
  description   text,
  stone_type    text,                        -- diamond, sapphire, emerald, ...
  metal         text,                        -- optional jewelry metal
  unit_price    numeric(14,2) not null check (unit_price >= 0),
  cost_price    numeric(14,2) check (cost_price is null or cost_price >= 0),
  weight_ct     numeric(12,3) check (weight_ct is null or weight_ct >= 0),
  qty_on_hand   numeric(12,2) not null default 0 check (qty_on_hand >= 0),
  status        text not null default 'active'
                  check (status in ('active', 'draft', 'archived')),
  deleted_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint products_sku_unique unique (sku)
);
create index if not exists products_sku_active_idx on public.products(sku)
  where deleted_at is null;

-- =====================================================================
-- 5. ORDERS + ORDER ITEMS
-- =====================================================================
create sequence if not exists public.orders_seq start 1;

create table if not exists public.orders (
  id              uuid primary key default uuid_generate_v4(),
  order_number    text not null,
  client_id       uuid not null references public.clients(id),
  created_by      uuid not null references public.profiles(id),
  status          text not null default 'draft'
                    check (status in (
                      'draft', 'confirmed', 'packed', 'shipped', 'closed', 'cancelled'
                    )),
  currency        text not null default 'USD',
  subtotal        numeric(14,2) not null default 0 check (subtotal >= 0),
  notes           text,
  confirmed_at    timestamptz,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint orders_order_number_unique unique (order_number)
);
create index if not exists orders_client_idx
  on public.orders(client_id, created_at desc)
  where deleted_at is null;
create index if not exists orders_status_idx
  on public.orders(status)
  where deleted_at is null;

create table if not exists public.order_items (
  id           uuid primary key default uuid_generate_v4(),
  order_id     uuid not null references public.orders(id) on delete cascade,
  product_id   uuid not null references public.products(id),
  quantity     numeric(12,2) not null check (quantity > 0),
  unit_price   numeric(14,2) not null check (unit_price >= 0),
  line_total   numeric(14,2) not null check (line_total >= 0),
  sort_order   int not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists order_items_order_idx on public.order_items(order_id);
create index if not exists order_items_product_idx on public.order_items(product_id);

-- Auto order numbers: BIG-000001
create or replace function public.set_order_number() returns trigger as $$
begin
  if new.order_number is null or new.order_number = '' then
    new.order_number :=
      'BIG-' || lpad(nextval('public.orders_seq')::text, 6, '0');
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists orders_number_trg on public.orders;
create trigger orders_number_trg
  before insert on public.orders
  for each row execute function public.set_order_number();

-- Keep line_total consistent on insert/update
create or replace function public.set_order_item_line_total() returns trigger as $$
begin
  new.line_total := round(new.quantity * new.unit_price, 2);
  return new;
end;
$$ language plpgsql;

drop trigger if exists order_items_line_total_trg on public.order_items;
create trigger order_items_line_total_trg
  before insert or update of quantity, unit_price on public.order_items
  for each row execute function public.set_order_item_line_total();

-- =====================================================================
-- 6. INVENTORY MOVEMENTS (ledger; never hard-delete confirmed rows)
-- =====================================================================
create table if not exists public.inventory_movements (
  id              uuid primary key default uuid_generate_v4(),
  product_id      uuid not null references public.products(id),
  order_id        uuid references public.orders(id) on delete restrict,
  quantity_delta  numeric(12,2) not null check (quantity_delta <> 0),
  reason          text not null
                    check (reason in (
                      'receive', 'adjust', 'order_confirm', 'order_cancel', 'damage'
                    )),
  note            text,
  created_by      uuid not null references public.profiles(id),
  created_at      timestamptz not null default now()
);
create index if not exists inventory_movements_product_idx
  on public.inventory_movements(product_id, created_at desc);
create index if not exists inventory_movements_order_idx
  on public.inventory_movements(order_id)
  where order_id is not null;

-- Apply movement to qty_on_hand; reject negative stock
create or replace function public.apply_inventory_movement() returns trigger as $$
declare
  new_qty numeric(12,2);
begin
  update public.products
     set qty_on_hand = qty_on_hand + new.quantity_delta,
         updated_at  = now()
   where id = new.product_id
   returning qty_on_hand into new_qty;

  if not found then
    raise exception 'product % not found for inventory movement', new.product_id;
  end if;

  if new_qty < 0 then
    raise exception 'insufficient stock for product % (would become %)',
      new.product_id, new_qty;
  end if;

  return new;
end;
$$ language plpgsql;

drop trigger if exists inventory_movements_apply_trg on public.inventory_movements;
create trigger inventory_movements_apply_trg
  after insert on public.inventory_movements
  for each row execute function public.apply_inventory_movement();

-- Confirm order: draft → confirmed, write outbound movements, stamp confirmed_at
create or replace function public.confirm_order(p_order_id uuid, p_actor uuid)
returns public.orders
language plpgsql
as $$
declare
  o public.orders;
  item record;
begin
  select * into o from public.orders
   where id = p_order_id and deleted_at is null
   for update;

  if not found then
    raise exception 'order % not found', p_order_id;
  end if;

  if o.status <> 'draft' then
    raise exception 'order % is %, only draft can be confirmed', p_order_id, o.status;
  end if;

  if not exists (select 1 from public.order_items where order_id = p_order_id) then
    raise exception 'order % has no line items', p_order_id;
  end if;

  for item in
    select * from public.order_items where order_id = p_order_id order by sort_order, created_at
  loop
    insert into public.inventory_movements (
      product_id, order_id, quantity_delta, reason, note, created_by
    ) values (
      item.product_id,
      p_order_id,
      -item.quantity,
      'order_confirm',
      'Confirm ' || o.order_number,
      p_actor
    );
  end loop;

  update public.orders
     set status = 'confirmed',
         confirmed_at = now(),
         subtotal = coalesce((
           select sum(line_total) from public.order_items where order_id = p_order_id
         ), 0),
         updated_at = now()
   where id = p_order_id
   returning * into o;

  return o;
end;
$$;

-- Soft-delete helper timestamps
create or replace function public.set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists clients_updated_at on public.clients;
create trigger clients_updated_at
  before update on public.clients
  for each row execute function public.set_updated_at();

drop trigger if exists products_updated_at on public.products;
create trigger products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists orders_updated_at on public.orders;
create trigger orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();
