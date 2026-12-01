-- =====================================================================
-- Aurum ERP - US commerce, orders, and jewelry floor
--   Run AFTER schema.sql and rls.sql, in the Supabase SQL editor.
--   Idempotent: safe to re-run.
-- =====================================================================

-- --------- Clients: ship-to used for state and local sales tax ---------
alter table public.clients add column if not exists address_line text;
alter table public.clients add column if not exists state text;
alter table public.clients add column if not exists postal_code text;
alter table public.clients add column if not exists stripe_customer_id text;

-- --------- Invoices: USD sales tax (state + local), not GST ---------
alter table public.invoices add column if not exists subtotal numeric(14,2) default 0;
alter table public.invoices add column if not exists state_tax numeric(14,2) default 0;
alter table public.invoices add column if not exists local_tax numeric(14,2) default 0;
alter table public.invoices add column if not exists tax_rate numeric(8,5) default 0;
alter table public.invoices add column if not exists tax_jurisdiction text;
alter table public.invoices add column if not exists ship_state text;
alter table public.invoices add column if not exists ship_postal text;
alter table public.invoices add column if not exists bill_to jsonb default '{}'::jsonb;
alter table public.invoices add column if not exists stripe_checkout_session text;
alter table public.invoices alter column currency set default 'USD';

-- --------- Payments: card charges and refunds ---------
alter table public.payments add column if not exists stripe_payment_intent text;
alter table public.payments add column if not exists stripe_charge_id text;
alter table public.payments add column if not exists direction text default 'in';

alter table public.payments drop constraint if exists payments_mode_check;
alter table public.payments add constraint payments_mode_check
  check (mode in ('cash','bank_transfer','upi','cheque','card','online_gateway','ach','refund'));

alter table public.payments drop constraint if exists payments_direction_check;
alter table public.payments add constraint payments_direction_check
  check (direction in ('in','out'));

create unique index if not exists payments_stripe_pi_uidx
  on public.payments (stripe_payment_intent)
  where stripe_payment_intent is not null;

-- --------- Files may belong to a quote, appraisal, or repair ---------
alter table public.files drop constraint if exists files_owner_type_check;
alter table public.files add constraint files_owner_type_check
  check (owner_type in ('card','catalog','client','invoice','user','comment','quote','appraisal','repair','statement'));

-- --------- Quotes (estimate -> order -> invoice) ---------
create table if not exists public.quotes (
  id              uuid primary key default uuid_generate_v4(),
  quote_number    text unique not null,
  client_id       uuid not null references public.clients(id),
  card_id         uuid references public.cards(id) on delete set null,
  invoice_id      uuid references public.invoices(id) on delete set null,
  status          text not null default 'draft'
                  check (status in ('draft','sent','accepted','invoiced','expired','void')),
  subtotal        numeric(14,2) not null default 0,
  state_tax       numeric(14,2) default 0,
  local_tax       numeric(14,2) default 0,
  tax_rate        numeric(8,5) default 0,
  tax_jurisdiction text,
  total           numeric(14,2) not null default 0,
  currency        text default 'USD',
  valid_until     date,
  ship_state      text,
  ship_postal     text,
  notes           text,
  created_by      uuid references public.profiles(id),
  created_at      timestamptz default now()
);

create table if not exists public.quote_items (
  id          uuid primary key default uuid_generate_v4(),
  quote_id    uuid not null references public.quotes(id) on delete cascade,
  description text not null,
  quantity    numeric(10,2) default 1,
  unit_price  numeric(14,2) not null,
  total       numeric(14,2) not null,
  sort_order  int default 0
);

-- --------- Credit memos and card refunds ---------
create table if not exists public.credit_memos (
  id               uuid primary key default uuid_generate_v4(),
  memo_number      text unique not null,
  invoice_id       uuid references public.invoices(id) on delete set null,
  client_id        uuid not null references public.clients(id),
  amount           numeric(14,2) not null,
  cash_refund      numeric(14,2) default 0,
  reason           text,
  stripe_refund_id text,
  created_by       uuid references public.profiles(id),
  created_at       timestamptz default now()
);

-- --------- Monthly statements and overdue reminder steps ---------
create table if not exists public.statements (
  id               uuid primary key default uuid_generate_v4(),
  statement_number text unique not null,
  client_id        uuid not null references public.clients(id),
  period_start     date not null,
  period_end       date not null,
  opening_balance  numeric(14,2) default 0,
  charges          numeric(14,2) default 0,
  payments         numeric(14,2) default 0,
  closing_balance  numeric(14,2) default 0,
  lines            jsonb default '[]'::jsonb,
  sent_at          timestamptz,
  created_at       timestamptz default now(),
  unique (client_id, period_start, period_end)
);

create table if not exists public.dunning_notices (
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  step       int not null,
  channel    text not null,
  sent_at    timestamptz default now(),
  primary key (invoice_id, step, channel)
);

-- --------- Shipping ---------
create table if not exists public.shipments (
  id               uuid primary key default uuid_generate_v4(),
  card_id          uuid references public.cards(id) on delete cascade,
  client_id        uuid references public.clients(id) on delete set null,
  carrier          text not null check (carrier in ('ups','fedex','usps')),
  tracking_number  text not null,
  status           text not null default 'shipped',
  tracking_url     text,
  events           jsonb default '[]'::jsonb,
  shipped_at       timestamptz default now(),
  created_by       uuid references public.profiles(id),
  created_at       timestamptz default now()
);

-- --------- Metal rates, inventory, bench, appraisals, repairs, QR ---------
create table if not exists public.metal_rates (
  id          uuid primary key default uuid_generate_v4(),
  metal       text not null check (metal in ('gold','silver')),
  usd_per_oz  numeric(14,4) not null,
  as_of       date not null default current_date,
  source      text,
  created_at  timestamptz default now(),
  unique (metal, as_of)
);

create table if not exists public.inventory_items (
  id            uuid primary key default uuid_generate_v4(),
  sku           text unique not null,
  name          text not null,
  kind          text not null check (kind in ('finished','metal','stone','finding')),
  qty           numeric(14,3) not null default 0,
  unit          text not null default 'ea',
  reorder_level numeric(14,3) not null default 0,
  unit_cost     numeric(14,2) default 0,
  metal         text,
  location      text,
  created_at    timestamptz default now(),
  updated_at    timestamptz default now()
);

-- MVP schema created a different inventory_movements (product_id). Rename it
-- so this commerce table can be created cleanly.
do $$ begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'inventory_movements'
      and column_name = 'product_id'
  ) then
    alter table public.inventory_movements rename to inventory_movements_mvp;
    drop trigger if exists inventory_movements_apply_trg on public.inventory_movements_mvp;
  end if;
end $$;

create table if not exists public.inventory_movements (
  id         uuid primary key default uuid_generate_v4(),
  item_id    uuid not null references public.inventory_items(id) on delete cascade,
  qty_delta  numeric(14,3) not null,
  reason     text,
  ref_type   text,
  ref_id     text,
  created_by uuid references public.profiles(id),
  created_at timestamptz default now()
);

create table if not exists public.bench_jobs (
  id               uuid primary key default uuid_generate_v4(),
  job_number       text unique,
  card_id          uuid references public.cards(id) on delete set null,
  jeweler_id       uuid references public.profiles(id) on delete set null,
  status           text not null default 'issued' check (status in ('issued','received','reconciled')),
  metal_issued_g   numeric(14,3) default 0,
  metal_returned_g numeric(14,3) default 0,
  loss_g           numeric(14,3) default 0,
  stones_issued    jsonb default '[]'::jsonb,
  stones_returned  jsonb default '[]'::jsonb,
  notes            text,
  created_at       timestamptz default now()
);

create table if not exists public.appraisals (
  id               uuid primary key default uuid_generate_v4(),
  card_id          uuid references public.cards(id) on delete cascade,
  product_id       uuid references public.catalog_products(id) on delete set null,
  lab              text check (lab in ('GIA','IGI','other')),
  cert_number      text,
  appraisal_value  numeric(14,2),
  file_id          uuid references public.files(id) on delete set null,
  notes            text,
  created_at       timestamptz default now()
);

create table if not exists public.repairs (
  id              uuid primary key default uuid_generate_v4(),
  repair_number   text unique,
  client_id       uuid references public.clients(id) on delete set null,
  card_id         uuid references public.cards(id) on delete set null,
  intake_notes    text,
  service_charge  numeric(14,2) default 0,
  warranty_until  date,
  status          text not null default 'intake'
                  check (status in ('intake','in_shop','ready','picked_up')),
  picked_up_at    timestamptz,
  created_at      timestamptz default now()
);

create table if not exists public.qr_tags (
  id          uuid primary key default uuid_generate_v4(),
  code        text unique not null,
  target_type text not null check (target_type in ('card','catalog')),
  target_id   uuid not null,
  created_at  timestamptz default now()
);
create unique index if not exists qr_tags_target_uidx
  on public.qr_tags (target_type, target_id);

-- --------- Outbound email/SMS and automation execution ---------
create table if not exists public.message_log (
  id          uuid primary key default uuid_generate_v4(),
  channel     text not null check (channel in ('email','sms')),
  template    text not null,
  entity_id   text,
  to_address  text,
  body        text,
  status      text not null,
  provider_id text,
  error       text,
  created_at  timestamptz default now()
);
create unique index if not exists message_log_sent_once
  on public.message_log (channel, template, entity_id)
  where status = 'sent' and entity_id is not null;

create table if not exists public.automation_runs (
  id         uuid primary key default uuid_generate_v4(),
  rule_id    uuid references public.automation_rules(id) on delete cascade,
  event_key  text not null,
  entity_id  text not null,
  created_at timestamptz default now(),
  unique (rule_id, event_key, entity_id)
);

create table if not exists public.accounting_links (
  id          uuid primary key default uuid_generate_v4(),
  provider    text not null check (provider in ('quickbooks','xero')),
  entity_type text not null,
  entity_id   uuid not null,
  external_id text,
  synced_at   timestamptz default now(),
  unique (provider, entity_type, entity_id)
);

-- --------- Search helpers ---------
create index if not exists cards_title_search_idx on public.cards (title);
create index if not exists clients_name_search_idx on public.clients (name);
create index if not exists files_filename_search_idx on public.files (filename);

-- Record a payment and add it to the invoice in one transaction.
-- paid = paid + amount, capped at the balance, so two payments at once
-- cannot both read paid = 0 and both reduce the balance by the full amount.
create or replace function public.record_capped_payment(
  p_invoice_id uuid,
  p_amount numeric,
  p_mode text,
  p_paid_at timestamptz,
  p_notes text,
  p_actor uuid,
  p_gateway text,
  p_direction text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.invoices%rowtype;
  cl public.clients%rowtype;
  due numeric;
  applied numeric;
  new_paid numeric;
  new_status text;
  pay public.payments%rowtype;
begin
  select * into inv from public.invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'Invoice not found';
  end if;
  select * into cl from public.clients where id = inv.client_id for update;
  due := round(greatest(0, coalesce(inv.amount, 0) - coalesce(inv.paid, 0)), 2);
  applied := round(least(greatest(coalesce(p_amount, 0), 0), due), 2);
  if applied <= 0 then
    raise exception 'Nothing due on this invoice';
  end if;
  insert into public.payments (
    invoice_id, client_id, amount, mode, direction, paid_at, recorded_by, notes, stripe_payment_intent
  ) values (
    inv.id, inv.client_id, applied, p_mode, coalesce(p_direction, 'in'),
    coalesce(p_paid_at, now()), p_actor, p_notes, nullif(p_gateway, '')
  ) returning * into pay;
  new_paid := round(coalesce(inv.paid, 0) + applied, 2);
  new_status := case
    when new_paid >= coalesce(inv.amount, 0) - 0.009 then 'paid'
    when new_paid > 0 then 'partial'
    else 'unpaid'
  end;
  update public.invoices
    set paid = coalesce(paid, 0) + applied,
        status = new_status
    where id = inv.id;
  if cl.id is not null then
    update public.clients
      set outstanding = greatest(0, round(coalesce(outstanding, 0) - applied, 2))
      where id = cl.id;
  end if;
  return jsonb_build_object(
    'payment', to_jsonb(pay),
    'applied', applied,
    'newPaid', new_paid,
    'newStatus', new_status
  );
end;
$$;

revoke all on function public.record_capped_payment(uuid, numeric, text, timestamptz, text, uuid, text, text) from public;
grant execute on function public.record_capped_payment(uuid, numeric, text, timestamptz, text, uuid, text, text) to service_role;

-- Metal rates and inventory start empty. GoldAPI and the workshop fill them in.

-- --------- RLS: the API uses the service role; these policies cover direct access ---------
do $$
declare t text;
begin
  foreach t in array array[
    'quotes','quote_items','credit_memos','statements','dunning_notices','shipments',
    'metal_rates','inventory_items','inventory_movements','bench_jobs','appraisals',
    'repairs','qr_tags','message_log','automation_runs','accounting_links'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_staff', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.is_owner() or public.has_permission(''view_invoices'') or public.has_permission(''view_reports'')) with check (public.is_owner() or public.has_permission(''create_invoices'') or public.has_permission(''manage_automations''))',
      t || '_staff', t
    );
  end loop;
end $$;

-- Ensure API service role can read/write commerce tables
grant usage on schema public to service_role, authenticated, anon;
grant all on all tables in schema public to service_role, authenticated;
grant all on all sequences in schema public to service_role, authenticated;
grant all on all routines in schema public to service_role;
