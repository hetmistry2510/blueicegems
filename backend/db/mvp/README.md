# Blue Ice Gems — MVP database

New-company Postgres schema. Independent from the legacy Aurum ERP files in `backend/db/schema.sql`.

Design checklist: [docs/new-company-database.md](../../../docs/new-company-database.md)

## Apply order (Supabase SQL Editor)

1. `schema.sql` — roles → profiles → clients → products → orders → inventory  
2. `seed.sql` — system roles, permissions, sample client + products  
3. Supabase Auth → create owner user → uncomment/edit the profile `insert` at the bottom of `seed.sql` and run it  
4. `validate.sql` — structural checks + smoke test (order confirm drops stock)

## What MVP includes

| Table | Purpose |
|---|---|
| `roles` / `role_permissions` | Access bundles |
| `profiles` | Staff linked to `auth.users` |
| `clients` | Buyers |
| `products` | Catalog + `qty_on_hand` |
| `orders` / `order_items` | Client orders |
| `inventory_movements` | Stock ledger |

Helper: `public.confirm_order(order_id, actor_profile_id)` moves draft → confirmed and writes outbound movements.

## Not in MVP

Boards/kanban, invoices, payments, GST, pricing tiers, client portal users, files, notifications, multi-warehouse.

## Re-run safety

`schema.sql` and `seed.sql` are idempotent for development. `validate.sql` creates one soft-deleted smoke order per run and may receive stock if `SKU-DIA-010` is empty.
