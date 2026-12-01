# Blue Ice Gems — New Company Database Checklist

Do **not** start from UI screens or copy the old Aurum ERP schema wholesale.
Order: **company process → entities → relationships → MVP tables**.

Treat [backend/db/schema.sql](../backend/db/schema.sql) as reference only.

---

## Step 0 — Business truth (locked for MVP)

| Question | Answer |
|---|---|
| What is the company? | **Blue Ice Gems** — gemstone / jewelry wholesale & trading (catalog + client orders + stock). |
| Who uses the system? | **Owner** (full access), **Sales** (clients + orders), **Inventory** (stock), **Staff** (limited). Client portal is later. |
| What each role must / must not see | Owner: everything including margins. Sales: clients, catalog prices, orders — not cost/margins. Inventory: stock only. Staff: assigned work only. |
| #1 daily workflow | Sales creates a **client order** with line items → order is **confirmed** → **stock decreases** → order moves through status until shipped/closed. |
| What must never be wrong | Stock counts, money amounts, client-facing prices, order status history. |
| Where it lives | **Supabase Postgres** (same stack as this repo). Auth via `auth.users`; app profile in `profiles`. |

### Non-negotiable data rules

1. Money and weight use `numeric` — never `float` / `double`.
2. All timestamps are `timestamptz`.
3. Primary keys are `uuid` (except stable text ids for roles).
4. Business records are **soft-deleted** (`deleted_at`), not hard-deleted.
5. Order confirmation must leave an **inventory movement** audit row.
6. SKU and order number are unique.
7. An order always belongs to one client and one creator.
8. Permissions / RLS are designed with the tables, not bolted on after launch.

---

## Step 1 — Entities (MVP only)

### In MVP

| Entity | Why it exists |
|---|---|
| `roles` | Named permission bundles (owner, sales, inventory, staff). |
| `role_permissions` | Which keys each role may use. |
| `profiles` | Staff user linked to `auth.users`. |
| `clients` | Buyers who place orders. |
| `products` | Sellable catalog items (SKU, price, weight). |
| `orders` | A client purchase header (status, totals). |
| `order_items` | Line items: product + qty + unit price. |
| `inventory_movements` | Stock in/out ledger (source of truth for qty changes). |

Stock on hand is derived from product `qty_on_hand` updated only via confirmed movements (not free-edited in the UI without a movement).

### Later (not in first schema)

- Departments, kanban boards/cards, invoices/payments/GST
- Pricing tiers, client sub-users / portal
- Suppliers, multi-location warehouses
- Files, notifications, todos, push, translation
- Finance P&L, credit holds

Rule: if you cannot explain why a thing exists in one sentence, it stays out of MVP.

---

## Step 2 — Relationships and rules

```text
roles 1───* profiles
roles 1───* role_permissions
clients 1───* orders
profiles 1───* orders          (created_by)
orders 1───* order_items
products 1───* order_items
products 1───* inventory_movements
orders 1───* inventory_movements   (when confirmation deducts stock)
```

### Cardinality

| From | To | Rule |
|---|---|---|
| Role | Profiles | one role → many users |
| Client | Orders | one client → many orders |
| Order | Order items | one order → many lines; line requires product |
| Product | Movements | one product → many stock movements |

### Required fields

- Profile: name, email, role_id
- Client: code, name
- Product: sku, name, unit_price, qty_on_hand
- Order: client_id, created_by, status, order_number
- Order item: order_id, product_id, quantity, unit_price
- Inventory movement: product_id, quantity_delta, reason, created_by

### Uniqueness

- `roles.id` unique (text key)
- `clients.code` unique
- `products.sku` unique
- `orders.order_number` unique
- `(role_id, permission_key)` unique

### Soft delete

- Soft-delete: clients, products, orders (set `deleted_at`)
- Hard-delete allowed: role_permissions rows when editing a role matrix
- Never hard-delete confirmed orders or inventory_movements

### Ownership

- `profiles.id` = `auth.users.id`
- `orders.created_by` → profiles
- `inventory_movements.created_by` → profiles
- Single-tenant for MVP (no `company_id` yet)

---

## Step 3 — MVP scope

**Ship first**

1. Auth + users + roles  
2. Clients  
3. Products / catalog  
4. Orders + order items  
5. Basic inventory (qty + movements on confirm)

**Defer:** finance, kanban, calendar, push, translation, portal, multi-warehouse.

---

## Step 4 — Storage defaults

- Postgres on Supabase  
- `uuid` PKs, `timestamptz`, `numeric` for money/weight  
- RLS planned in a follow-up (`rls-mvp.sql`) after seed works  
- Secrets only in env — never in SQL docs  

---

## How to apply SQL

Run in Supabase SQL Editor, in order:

1. [`backend/db/mvp/schema.sql`](../backend/db/mvp/schema.sql)  
2. [`backend/db/mvp/seed.sql`](../backend/db/mvp/seed.sql)  
3. Create the first owner in Supabase Auth, then link the profile (see seed notes)  
4. Run [`backend/db/mvp/validate.sql`](../backend/db/mvp/validate.sql) to prove core paths  

Details: [`backend/db/mvp/README.md`](../backend/db/mvp/README.md)
