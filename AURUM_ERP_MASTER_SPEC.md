# Aurum ERP — Master Specification & Build Prompt

> A complete, self-contained specification for **Aurum ERP**, a jewelry-design & manufacturing ERP with a Trello-style work-management core, role-based access, a client self-service portal, and a full finance module.
>
> This document is written so that an engineer **or an AI agent** can rebuild the entire system from scratch, extend it, or audit it. Every module, data table, permission, endpoint, and UX rule is documented. A **Roadmap / Recommended Additions** section at the end lists features that should exist next.

---

## 0. How to use this document

- **To rebuild:** read sections 1–14 top to bottom. Build the database (§4) first, then the backend API (§9), then the frontend (§10), then auth (§7), then wire persistence (§11).
- **To extend:** find the relevant module in §6, follow the same patterns (API endpoint → frontend API client method → form/handler that persists → activity log).
- **Golden rules:** (1) every create/edit must persist to the database; (2) every sensitive action must be logged; (3) every screen must respect role permissions; (4) client data is owner-only; (5) the UI is mobile-first.

---

## 1. Product vision

A jewelry business runs on custom orders, a design-and-production pipeline, client relationships, and tight cost confidentiality. Aurum ERP unifies these into one system:

- **Work management** like Trello (boards → lists → cards) but tailored to jewelry workflows (CAD, wax, casting, setting, polishing, QC, shipping).
- **Client portal** where customers submit custom orders (voice-driven), browse a tier-priced catalog, track progress, and pay invoices.
- **Finance** with credit limits, credit-hold enforcement, GST invoicing, payments, and receivables.
- **Owner-only cost confidentiality** — salaries, material costs, and margins are never visible to staff or clients.
- **Dynamic org structure** — roles, permissions, and departments are fully editable so the business can grow and split teams.

**Core principle:** clean, clear, minimal, mobile-first. Use the language of jewelry, not software.

---

## 2. Technology stack

| Concern | Choice | Notes |
|---|---|---|
| Hosting | DigitalOcean App Platform | Backend service + static frontend, single repo |
| Database + Auth | Supabase (PostgreSQL + Auth + RLS) | Row-Level Security maps to the role model |
| File storage | DigitalOcean Spaces (S3-compatible) | Cheaper egress than Supabase Storage at scale |
| Email | Resend | Transactional email (invoices, receipts, invites) |
| Backend | Node.js 20 + Fastify | ESM, Zod validation, pino logging |
| Frontend | Vanilla HTML + CSS + JS (no build step today) | Designed to be portable to React/Next.js later |
| SMS / WhatsApp | (recommended) MSG91 / Twilio | Not yet built — see Roadmap |
| Payments | (recommended) Razorpay | Not yet built — see Roadmap |
| Voice-to-text | (recommended) OpenAI Whisper | Not yet built — see Roadmap |

**Cost estimate (small team, India):** ~$35–60/month fixed (DO App Platform $5–12, Supabase Pro $25, DO Spaces $5, Resend $0–20) + usage-based payment/SMS fees.

---

## 3. Repository layout

```
ERPAI/
├── index.html                 Frontend shell; cache-busting script loader; live-mode flags
├── css/styles.css             All styles (mobile-first, responsive, login overlay, kanban, etc.)
├── js/
│   ├── api.js                 Frontend API client (one namespace per resource)
│   ├── session.js             Identity layer — resolves current user/client/board dynamically
│   ├── auth.js                Supabase login flow, session, logout, demo mode
│   ├── bootstrap.js           Hydrates in-memory DATA from /api/bootstrap (live mode)
│   ├── data.js                Seed/mock data (users, clients, catalog, cards) for prototype mode
│   ├── boards-data.js         Boards/columns/cards mock + helpers (getBoard, cardsInColumn…)
│   ├── team-data.js           Roles, permissions catalog, departments, privacy helpers
│   ├── catalog-data.js        Catalog categories + product enrichment + tier pricing helpers
│   ├── app.js                 Router, AppState, nav, dashboards-by-role, My Tasks, TodoList
│   └── modules/
│       ├── dashboard.js       Role dashboards (owner/sales/hod/designer/accountant/generic)
│       ├── kanban.js          Boards landing + BoardView + full card detail (the biggest file)
│       ├── catalog.js         Catalog management (internal) + client browse
│       ├── clients.js         Client list + profile (owner-only)
│       ├── team.js            Members / Roles / Departments / Permission Matrix tabs
│       ├── finance.js         Overview / Invoices / Payments / Credit Limits
│       ├── reports.js         Sales, aging, GST, P&L (owner), credit utilization
│       ├── client-portal.js   Client dashboard, watch orders, finance, team, catalog
│       ├── voice-order.js     Voice-to-form custom order flow (UI; AI extraction stubbed)
│       └── forms.js           All "create/edit" modal forms (cards, boards, clients, etc.)
├── backend/
│   ├── src/
│   │   ├── index.js           Fastify entry; registers all routes; CORS; multipart; error handler
│   │   ├── config.js          Env loader + validation
│   │   ├── supabase.js        service-role + per-user clients; getUserContext()
│   │   ├── spaces.js          DO Spaces helpers (upload, presign, signed URL, delete)
│   │   ├── email.js           Resend templates + sender
│   │   ├── helpers.js         notFound/badRequest, audit(), logCardActivity()
│   │   ├── middleware/auth.js JWT verify, requireAuth/requirePermission/requireOwner, dev bypass
│   │   └── routes/            One file per resource (see §9)
│   ├── db/
│   │   ├── schema.sql         28 tables, triggers, sequences, signup trigger
│   │   ├── rls.sql            Row-Level Security policies + helper SQL functions
│   │   ├── seed.sql           Roles, permissions, tiers, departments, categories, automations
│   │   └── seed-demo.sql      Demo clients, products, boards, columns, cards, invoices
│   ├── seed-users.js          Creates one login per role (password Aurum@2026)
│   ├── load-demo.js           Loads demo data into Supabase via supabase-js
│   ├── .env / .env.example    Environment variables
│   └── package.json
├── .do/app.yaml               DigitalOcean App Platform spec
└── README.md                  Setup + run instructions
```

---

## 4. Data model (Supabase PostgreSQL — 28 tables)

> All tables live in the `public` schema. UUID primary keys via `uuid_generate_v4()` unless noted. `created_at`/`updated_at` timestamps on most tables; `updated_at` auto-maintained by a trigger.

### 4.1 Identity & org
| Table | Key columns | Purpose |
|---|---|---|
| `roles` | `id` (text pk, e.g. "owner"), name, icon, color, description, **is_system** | Dynamic roles |
| `role_permissions` | (role_id, permission_key) composite pk | Which permissions a role has |
| `departments` | `id` (text pk), name, icon, color, description, **manager_id**→profiles | Org units |
| `profiles` | `id` (uuid pk = auth.users.id), **code** (EMP-001), name, email, phone, **role_id**, **department_id**, hourly_cost, specialty[], avatar_color, initials, is_active | Staff + client login users |

Notes:
- `profiles.id` references `auth.users(id)` and is auto-created by the `handle_new_auth_user` trigger on signup (defaults `role_id='client'` — lowest privilege).
- `departments.manager_id` → `profiles` is added via ALTER after `profiles` exists (circular FK). **Important:** this creates two FK paths between profiles↔departments; PostgREST embeds must disambiguate (`departments!profiles_department_id_fkey`).

### 4.2 Clients
| Table | Key columns | Purpose |
|---|---|---|
| `pricing_tiers` | `id` (text), name, discount (numeric %) | Retail / Wholesale-A / Wholesale-B / VIP |
| `clients` | `id`, **code** (CL-001), name, contact, email, phone, city, **tier**→pricing_tiers, credit_limit, outstanding, terms, since, **status** (active/credit-hold/suspended), metadata jsonb | Customers |
| `client_sub_users` | client_id, **auth_user_id**→auth.users, name, email, role (full_access/order_tracking_only/view_only), is_active | Client portal logins + sub-users |

### 4.3 Catalog
| Table | Key columns | Purpose |
|---|---|---|
| `catalog_categories` | `id` (text), name, icon, color, description, sort_order | Rings, Necklaces, Earrings… (dynamic) |
| `catalog_products` | `id`, sku (unique), name, **category_id**, metal, icon, base_price, stones, description, weight, hallmark, tags[], inventory, **status** (active/draft/archived), **client_visible** bool, **featured** bool, cover_file_id→files | Products |

### 4.4 Boards & cards (Trello core)
| Table | Key columns | Purpose |
|---|---|---|
| `boards` | `id`, name, description, icon, background, color, **starred_by** uuid[], **visibility** (private/internal/public), archived, created_by | Project boards |
| `board_columns` | `id`, board_id, name, color, **wip_limit**, sort_order | Lists/status columns (dynamic) |
| `board_members` | (board_id, user_id) | Board membership |
| `cards` | `id`, **code** (DES-101), board_id, **column_id**, title, description, client_id, priority (low/medium/high/urgent), metal, icon, labels[], opportunity_pct, budget, final_price, due_date, diamond_type, gemstone, size, estimate_hours, cover_file_id, archived, position, created_by | Work items |
| `card_assignees` | (card_id, user_id) | Assigned members |
| `card_watchers` | (card_id, user_id) | Followers (staff **or** client login users) |
| `card_comments` | id, card_id, **author_id**, author_kind (staff/client), body | Comments |
| `card_activity` | id, card_id, actor_id, **action** (text), meta jsonb | Per-card audit trail |
| `card_checklists` | id, card_id, name, sort_order | Checklists |
| `card_checklist_items` | id, checklist_id, text, done, done_by, done_at, sort_order | Checklist items |
| `card_time_logs` | id, card_id, user_id, hours, billable, note, logged_at | Time tracking |

### 4.5 Finance
| Table | Key columns | Purpose |
|---|---|---|
| `invoices` | `id`, **invoice_number** (INV-2026-0050), client_id, card_id, issue_date, due_date, amount, paid, currency, **status** (draft/unpaid/partial/paid/overdue/cancelled), tax_amount, cgst, sgst, igst, discount, notes, pdf_spaces_key, created_by | Invoices |
| `invoice_items` | id, invoice_id, description, quantity, unit_price, total, sort_order | Line items |
| `payments` | id, **receipt_number** (PAY-000001, auto-gen via trigger+sequence), invoice_id, client_id, amount, **mode** (cash/bank_transfer/upi/cheque/card/online_gateway), paid_at, recorded_by, notes | Payments |

### 4.6 Files, todos, notifications, audit, automations
| Table | Key columns | Purpose |
|---|---|---|
| `files` | id, owner_type (card/catalog/client/invoice/user/comment), owner_id (text), filename, content_type, size_bytes, **spaces_key**, visibility (public/private), uploaded_by | DO Spaces object metadata |
| `personal_todos` | id, user_id, text, done, priority, due_date | Per-user personal to-do list |
| `notifications` | id, user_id, level (info/success/warning/danger), body, link, read | In-app notifications |
| `audit_log` | bigserial id, actor_id, action, entity_type, entity_id (text), meta jsonb | **Immutable** global audit log (no UPDATE/DELETE policy) |
| `automation_rules` | id, trigger, action, is_active, config jsonb | If-then automations registry |

### 4.7 Triggers & functions
- `handle_new_auth_user()` → auto-create `profiles` row on signup.
- `set_updated_at()` → maintains `updated_at` on profiles, clients, cards, catalog_products, personal_todos.
- `set_receipt_number()` + `payments_seq` → auto `PAY-######` receipt numbers.

---

## 5. Roles, permissions & privacy

### 5.1 The 40-permission catalog (grouped)
**Workspace & Boards:** `view_all_boards`, `create_boards`, `edit_boards`, `delete_boards`(sensitive), `create_cards`, `edit_cards`, `delete_cards`(sensitive), `assign_designers`, `approve_designs`, `manage_columns`
**Clients:** `view_clients`, `create_clients`, `edit_clients`, `delete_clients`(sensitive), `view_opportunity`
**Finance:** `view_invoices`, `create_invoices`, `edit_invoices`, `record_payment`, `issue_refunds`(sensitive), `set_credit_limits`(sensitive), `override_credit_hold`(sensitive), `send_invoice`, `view_cost_data`(sensitive), `view_margin`(sensitive)
**Catalog:** `view_catalog`, `manage_catalog`, `manage_pricing_tiers`(sensitive)
**Reports:** `view_reports`, `view_pnl`(sensitive), `view_gst`, `export_data`
**Team:** `invite_members`(sensitive), `edit_members`(sensitive), `remove_members`(sensitive), `manage_roles`(sensitive), `manage_departments`(sensitive), `view_salary`(sensitive)
**System:** `manage_automations`(sensitive), `view_audit_log`, `manage_settings`(sensitive)

### 5.2 Default role → permission mapping (seed)
| Role | Permissions (count) | Notes |
|---|---|---|
| **Owner** | ALL (41) | Implicit superuser — `requirePermission` short-circuits for owner; RLS `is_owner()` true |
| **Sales** | 19 | boards/cards, view+create clients, view_opportunity, invoices+payments+send, catalog view, reports+gst+export, audit |
| **HOD** | 9 | boards/cards, assign_designers, manage_columns, view_clients, catalog view, reports+export |
| **Designer** | 4 | view_all_boards, create_cards, edit_cards, view_catalog |
| **Accountant** | 11 | invoices/payments/refunds/send, view_clients, reports+gst+export, audit |
| **Client** | 1 | view_catalog only (everything else gated by RLS to their own data) |

Roles are **dynamic** — owners can create custom roles (e.g. "Junior Designer"), copy permissions from an existing role, and toggle any permission in the matrix. System roles (`owner`, `client`) cannot be deleted; owner permissions are locked.

### 5.3 Privacy rules (enforced at API + RLS)
| Viewer | Sees client data as | Sees employee data as |
|---|---|---|
| Owner | Full (name, email, phone, credit) | Full (incl. salary/cost) |
| Sales / HOD / Designer / Accountant | **Code only** (CL-001) — PII redacted | Full names |
| Client (external) | Own profile only | **Code only** (EMP-005) |

- Cost / margin / salary / P&L are **owner-only** everywhere — reports, cards, exports, API responses.
- Frontend helpers: `clientLabel()`, `userLabel()`, `userInitialsForView()`, `userColorForView()`, `userTooltip()`, `_authorLabel()`, `_redactNames()`.
- RLS helpers: `is_owner()`, `is_client_user()`, `has_permission(perm)`, `my_client_id()`.
- Clients table: owner has full RLS access; other staff can read rows (API redacts PII); client users can read only `my_client_id()`.

### 5.4 Activity logging (required for every change)
- Card changes → `card_activity` (action text + meta of what changed + actor + timestamp). The card PATCH endpoint accepts an optional `_activity` friendly label.
- Sensitive global actions → `audit_log` (immutable): client_created/updated, invoice_created/sent, payment_recorded, member_invited, role/department changes, board/card delete, etc.
- Frontend mirrors a friendly activity feed on each card and the Activity Log page.

---

## 6. Modules & features (functional spec)

### 6.1 Boards (Trello-style) — `kanban.js`
- **Projects landing:** grid of boards (starred + all), create board, board templates (Basic Kanban, Design Workflow, Sales Pipeline, Bug Tracker), star/unstar, per-board background/icon/color/visibility.
- **BoardView:** Kanban with **dynamic columns** (add/rename/recolor/reorder/duplicate/delete, WIP limits, "archive all cards"). Four views: **Board / List / Calendar / Members**. Filters: search, priority, member, label.
- **Drag & drop:** cards between columns (logs activity), columns to reorder.
- **Quick-add composer:** inline "+ Add a card" → type title → Enter → creates instantly (persists), stays open for rapid entry; "⋯" opens the full form.
- **Card detail (full):**
  - Cover image (upload/change/remove — local data-URL today; DO Spaces wiring ready).
  - Status dropdown (any column on the board).
  - **Editable everything** (gated by `edit_cards`): description (inline editor), due date, priority, metal, diamond type, gemstone, size, budget, opportunity %.
  - Checklists (multiple, progress bar, add/check/remove items).
  - Attachments (real file picker, image thumbnails, download, remove).
  - **Members** picker (searchable, all staff; assign/unassign persists).
  - **Watchers** — self-watch + "Manage watchers" to add any staff **or the client** (client gets a notification and traces it in their portal).
  - Comments with **@mention autocomplete** (live user list, keyboard nav, highlighted chips) + threaded activity.
  - Time log (with owner-only salary cost).
  - Owner-only cost/margin block.
  - Actions: move (to any board+column), copy, share link, archive, delete (gated by `delete_cards`).
- **Card key auto-generation:** prefix from board name (Custom Design Pipeline→DES, Production→PRD, etc.) + sequence.

### 6.2 Custom Design Pipeline (jewelry workflow)
Default board with 7 stages: **New Design → Sales Approval → Design in Progress → Design Done → Design Changes → Confirmed Order → Shipping Details.** Each stage has automation hooks (see §6.10). Cards carry jewelry custom fields (metal, diamond, gemstone, size, budget) + opportunity %.

### 6.3 Dashboards (role-specific) — `dashboard.js`
- **Owner:** revenue, receivables, weighted pipeline, gross margin (owner-only), active designs, design hours; pipeline-by-stage bars; credit utilization; recent activity; designer productivity with cost; recent invoices.
- **Sales:** pending approvals, my pipeline, weighted pipeline, conversion rate, approval queue, funnel, follow-up reminders.
- **HOD:** awaiting assignment, in-progress, team hours, estimate accuracy, workload-by-designer, assignment queue, estimate-vs-actual.
- **Designer:** active cards, hours this month, completed, on-time rate, active assignments with progress, weekly time log.
- **Accountant:** outstanding, collected, invoices, payments, recent + overdue invoices.
- **Generic** fallback for custom roles.

### 6.4 Catalog — `catalog.js`
- **Internal:** category tabs, status filter (active/draft/archived/shared/hidden), search; product cards with badges (featured/shared/hidden/draft); per-product publish toggle (🌐/🔒), featured toggle, edit, duplicate, change status, delete; pricing-tier table (owner). Manage categories (create/edit/reorder/delete).
- **Client:** polished hero with their tier + discount; **featured** section; **grouped by category**; tier-discounted "Your price" with strikethrough retail; product detail with Request Quote / Save to Wishlist / Customize.
- **Product fields:** sku, name, category, metal, icon, base_price, stones, description, weight, hallmark, tags, inventory, status, client_visible, featured.

### 6.5 Clients — `clients.js` (owner-only)
List with code, contact, city, tier, credit limit, outstanding, active cards, status; profile modal (credit summary, contact, sub-users, active cards, invoices). Non-owners get a locked page; client data redacted to codes elsewhere.

### 6.6 Team & Permissions — `team.js`
Four tabs:
- **Members:** filter chips by role with counts; invite member (creates Supabase auth user + profile + emails magic-link invite); edit (role/department/rate/specialty); remove (soft-deactivate).
- **Roles:** cards per role (member count, perm count, system badge); create role (icon/color/copy-from); edit; delete (blocked if members assigned or system).
- **Departments:** cards with manager + members; create; edit (reassign members); **split** into two (assign each member A/B); delete.
- **Permission Matrix:** roles × 40 permissions grid; click any cell to toggle (owner locked); sensitive flags.

### 6.7 Finance — `finance.js`
- **Overview:** outstanding, collected MTD, avg collection period, credit-hold count; **aging receivables** (0-30/31-60/61-90/90+); credit-hold alerts; recent invoices.
- **Invoices:** list, filters, create (auto-numbered, bumps client outstanding), view/PDF/record-pay, status pills.
- **Payments:** receipt list, by-mode totals, record payment.
- **Credit Limits (owner-only):** per-client limit/outstanding/available/utilization meter/terms/status; edit limit; credit-hold release; auto-enforcement rules display.
- **Credit enforcement logic:** Outstanding + New Order ≤ limit → proceed; else **Credit Hold** (blocked, customer sees amount needed); release on payment or owner override; all logged.

### 6.8 Reports — `reports.js`
Sales by client, sales by salesperson, aging receivables, **GST report** (CGST/SGST/IGST monthly), **P&L (owner-only:** revenue − salary − material − overhead = gross profit/margin), credit utilization, cycle time by stage, top products, GST-return-ready export buttons (Tally/Zoho/Excel — stubs).

### 6.9 Client Portal — `client-portal.js`
- **Dashboard:** hero (active orders, outstanding, available credit, tier), quick actions, credit summary, active orders with live progress bars, notifications.
- **Custom Order (voice):** mic → record → transcribe → AI-extracted form (metal, diamond, gemstone, budget, size) → review → submit. (UI complete; real STT/AI is a Roadmap item.)
- **Browse Catalog:** tier-priced, grouped, featured.
- **Watch Orders:** every order with a stage timeline.
- **My To-Do:** personal tasks.
- **Finance:** invoices, payments, credit summary, pay online (Roadmap), statements.
- **Team & Permissions:** invite sub-users (view-only / order-tracking / full access); notification preferences (SMS/email/WhatsApp per event); privacy guarantee (no factory cost ever).

### 6.10 Automations — `automation_rules`
Default rules (active): sales approves → move + notify HOD; approval pending >1d → remind; >2d → escalate; designer done → move + notify sales; client confirms → move + auto-generate invoice; 80% credit → notify; exceed limit → block + credit-hold + notify; payment received → update outstanding + auto-release; invoice overdue → reminder schedule; shipping added → notify client (SMS+email). (Registry + UI exist; execution engine is a Roadmap item — see §15.)

### 6.11 My Tasks + Personal To-Dos — `app.js`
Two-pane: cards assigned to me (across all boards) + a personal to-do list (create on Enter, priority + due date, check/edit/delete, clear completed). Per-user, persisted, loaded on login.

### 6.12 Notifications, Activity Log, Calendar, Global Search
- Notifications: in-app feed (bell), per-event; (email/SMS/WhatsApp delivery = Roadmap).
- Activity Log: immutable audit trail page (owner / `view_audit_log`).
- Calendar: cards by due date.
- Global search input in topbar (UI present; backend search = Roadmap).

---

## 7. Authentication & session

- **Login** (`auth.js`): loads supabase-js from CDN + `/api/public-config` (url + anon key), email/password sign-in, stores JWT, calls `/api/me`, sets `Session.user`, enters app. Logout button (⎋). "Continue in demo mode" when `DEV_ALLOW_UNAUTH=true`.
- **Session layer** (`session.js`): resolves identity **dynamically** (never hardcoded ids): `roleId()`, `userId()`, `clientId()`, `client()`, `designBoardId()`, `permissions()`, `can(perm)`, `display()`. Handles **owner "Preview as"** (owner can preview any role via the switcher).
- **Backend auth** (`middleware/auth.js`): verifies Supabase JWT → loads profile + role + permissions via `getUserContext()`. `requireAuth()`, `requirePermission(...keys)` (owner short-circuits), `requireOwner()`. **Dev bypass:** when `NODE_ENV!=production` and `DEV_ALLOW_UNAUTH=true`, requests with no JWT become a synthetic "Dev Owner" (must be off in production).
- **Test logins** (via `seed-users.js`, password `Aurum@2026`): owner@ / sales@ / hod@ / designer@ / accounts@ / client@aurum.test. The client login is linked to client CL-001 via `client_sub_users`.
- **`/api/me`** returns id, code, name, email, roleId, roleName, departmentId/Name, **permissions[]**, clientId/clientName (for client logins). Owner gets all permissions.

---

## 8. Frontend architecture

- **No build step:** `index.html` has a cache-busting sequential script loader. Two flags at the top: `window.__AURUM_LIVE__` (true = pull from Supabase via backend) and `window.__AURUM_API_BASE__` (backend URL).
- **State:** `AppState` (role, view, subroute) drives `renderNav()` (permission-filtered) + `renderContent()` (routes view→module). `navigate(id)`, `navigateSub(view,sub)`.
- **Two data modes:**
  - **Live mode:** `bootstrap.js` fetches `/api/bootstrap` and maps snake_case rows → the camelCase `DATA.*` shapes the UI expects (cards keep `id`=code and `dbId`=uuid).
  - **Prototype mode:** `data.js`/`boards-data.js`/etc. provide in-memory seed data; no backend needed.
- **Modals:** single `#modal` + `#modalBackdrop`; `Forms.open(title, subtitle, bodyHtml, submitLabel, submitFn)` standardizes create/edit forms.
- **Mobile-first:** tables auto-transform into stacked cards (`data-label` attributes), drawer sidebar with hamburger, fullscreen modals on mobile, sticky form footers, 44px touch targets, `100dvh` for iOS.

---

## 9. Backend API surface

Base: `/api`. All routes require a Supabase JWT (`Authorization: Bearer <jwt>`) except `/health` and `/api/public-config`. Permissions enforced per route.

**Identity:** `GET /api/public-config`, `GET /api/me`
**Bootstrap (dev):** `GET /api/bootstrap` (full snapshot for hydration; 403 in prod)
**Clients:** `GET /api/clients`, `GET /:id`, `POST /` (owner), `PATCH /:id` (owner) — PII redacted for non-owners
**Boards:** `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id`, `POST /:id/duplicate`, `POST /:id/star|unstar`, `POST|DELETE /:id/members[/:userId]`, columns: `POST /:id/columns`, `PATCH|DELETE /:id/columns/:colId`, `POST /:id/columns/:colId/duplicate`, `POST /:id/columns/reorder`
**Cards:** `GET /` (filters), `GET /:id`, `POST /`, `PATCH /:id` (accepts metal + `_activity` label), `DELETE /:id`, `POST /:id/archive|unarchive|move|duplicate`, assignees `POST|DELETE /:id/assignees/:userId`, watchers `POST|DELETE /:id/watch`, `POST|DELETE /:id/watchers/:userId`, `POST /:id/client-watch`, labels, comments, checklists (+items), time-logs, `GET /:id/activity`
**Catalog:** categories `GET|POST /categories`, `PATCH|DELETE /categories/:id`, `POST /categories/reorder`; products `GET|POST /products`, `GET|PATCH|DELETE /products/:id`, `POST /products/:id/duplicate|toggle-publish|toggle-featured`; `GET|PATCH /pricing-tiers[/:id]`
**Invoices:** `GET /`, `GET /:id`, `POST /` (auto-number, bumps outstanding), `POST /:id/send` (email), `POST /:id/record-payment` (auto-receipt email, auto credit-hold release)
**Payments:** `GET /`, `GET /:id`
**Team:** `GET /permissions`, members `GET /members`, `POST /members/invite`, `PATCH|DELETE /members/:id`; roles `GET|POST /roles`, `PATCH|DELETE /roles/:id`, `PUT /roles/:id/permissions`, `POST /roles/:id/permissions/:key`; departments `GET|POST /departments`, `PATCH|DELETE /departments/:id`, `POST /departments/:id/split`
**Todos:** `GET|POST /`, `PATCH|DELETE /:id`, `POST /clear-completed`
**Notifications:** `GET /`, `POST /:id/read`, `POST /mark-all-read`, `POST /` (owner enqueue)
**Automations:** `GET|POST /`, `PATCH|DELETE /:id`
**Reports:** `GET /sales-by-client|aging-receivables|gst|credit-utilization` (view_reports/view_gst), `GET /pnl` (view_pnl, owner)
**Activity:** `GET /` (view_audit_log; filters: entityType, entityId, actorId, action)
**Files (DO Spaces):** `POST /upload` (multipart), `POST /presign` (direct browser upload), `POST /confirm`, `GET /:id/url` (signed if private), `DELETE /:id`

Frontend mirror: `js/api.js` exposes `API.<resource>.<method>()` for all of the above (e.g. `API.cards.create`, `API.team.roles.togglePermission`, `API.files.uploadLarge`).

---

## 10. Persistence rule (critical)

Every form/handler checks `window.__AURUM_LIVE__`. In live mode it **awaits the API call**, takes the **returned saved row** (with real id + auto-generated code/number), maps it to the local `DATA.*` shape, then updates the view. On failure it shows an error and preserves user input. This guarantees data survives reload (re-hydration from Supabase). Prototype mode keeps in-memory behavior.

Covered creates: cards (composer + form), boards (+columns), columns, products, categories, clients, invoices, roles, departments, members, todos. Covered edits: card fields, description, comments, assignees, watchers, member edit, todo toggle/edit/delete.

---

## 11. File storage (DO Spaces)

- Object key layout: `{ownerType}/{ownerId}/{yyyy}/{mm}/{uuid}-{name}{ext}`.
- Public (catalog covers via CDN, cache-immutable) vs private (design files, signed URLs, 15-min expiry).
- Two flows: small files through the backend (`/upload`); large files via presigned PUT (browser → Spaces directly) then `/confirm`. Allow-list of MIME types; max 25 MB.
- CORS rule required on the bucket for direct browser PUT.

---

## 12. Email (Resend)

Branded HTML templates: invoice, payment receipt, design ready, credit hold, shipping update, member invitation. Email failures never block the underlying action (best-effort). From/reply-to configurable.

---

## 13. UI/UX principles

Clean/clear/minimal; mobile-first (95% mobile usage assumed); drag-and-drop everywhere; jewelry language not software jargon; one primary action per screen; color-coded statuses; one-click common actions (approve/assign/done); generous whitespace; consistent buttons (primary = navy, destructive confirms); onboarding-friendly; accessibility (keyboard nav, color-blind-safe, contrast, alt text, multi-language English/Hindi/Gujarati target).

---

## 14. Deployment (DigitalOcean App Platform)

`.do/app.yaml` defines: `api` (Node service, `/api` + `/health` routes, health check, env vars incl. SECRET-typed keys) and `web` (static site from repo root, SPA fallback). One repo, deploy-on-push to `main`. Set encrypted env vars in the DO UI after first deploy: Supabase service key, Spaces keys, Resend key. Run order for DB: `schema.sql` → `rls.sql` → `seed.sql` → `seed-demo.sql` → `node seed-users.js`.

**Production checklist:** set `NODE_ENV=production`, `DEV_ALLOW_UNAUTH=false`, remove/guard `/api/bootstrap`, configure CORS origins, verify Resend domain (SPF/DKIM/DMARC), set Spaces CORS, enable Supabase daily backups, add 2FA for owner/HOD.

---

## 15. Roadmap — recommended additions (what should exist next)

> These are not yet built. Listed by priority and value to a jewelry business.

### Tier 1 — completes the PRD
1. **Automation execution engine** — run the `automation_rules` (currently a registry). Use Supabase Edge Functions + `pg_cron` for scheduled rules (follow-up reminders, dunning, overdue escalation, auto-invoice on confirm).
2. **Online payments (Razorpay)** — client pays invoices from the portal; webhook → record payment → auto credit-hold release. India-first, GST-aware.
3. **Voice-to-form AI** — wire the voice order UI to a real STT (OpenAI Whisper) + field extraction (LLM). Multi-language (English/Hindi/Gujarati), low-confidence highlighting, original audio attached to the card.
4. **PDF invoice generation** — server-side (Puppeteer/pdfkit), GST-compliant layout, stored in Spaces, attached to the Resend email; replace the "PDF" button stubs.
5. **SMS + WhatsApp** (MSG91/Twilio) — order updates, shipping tracking links, payment reminders, OTP. Honor the per-event notification preferences already in the client portal.
6. **Real notification delivery** — fan out in-app notifications to email/SMS/WhatsApp per user preference; digest emails; quiet hours.

### Tier 2 — jewelry-industry depth
7. **Live metal-rate management** — daily gold/silver rates; auto-price products and quotes from weight × rate + making charges + stone cost.
8. **Inventory & stock** — track finished pieces, raw materials (gold, stones, findings), reorder levels, stock movements, valuation.
9. **Karigar (artisan) management** — outsourced work orders, issue/receive metal & stones, weight reconciliation (wastage), karigar ledgers.
10. **Hallmarking & certification** — track BIS hallmark, IGI/GIA cert numbers per piece; attach certs (Spaces); show on client-facing product/order.
11. **Estimates / quotations** — formal quote before order confirmation (proforma), convert quote → order → invoice.
12. **Repairs & after-sales** — structured intake (board exists) with service charges, warranty tracking, pickup/delivery.
13. **Barcode/QR per product** — generate, print tags, scan to open the card/product.

### Tier 3 — finance & compliance (India)
14. **GST e-invoicing + e-way bill** — IRN generation via GSP; e-way bill for shipments.
15. **Accounting export/integration** — Tally / Zoho Books / QuickBooks sync (currently buttons only).
16. **Multi-currency** — for export clients; FX capture on invoice.
17. **Credit notes & refunds** — issue against returns/adjustments; wire `issue_refunds`.
18. **Statements of account & dunning workflow** — escalating reminder sequences; interest on overdue (optional).

### Tier 4 — platform & scale
19. **Supabase Realtime** — live board updates (cards move for everyone), live notifications, presence.
20. **Global search** — across boards/cards/clients/invoices/files (Postgres FTS or a search service).
21. **Bulk operations & import/export** — bulk move/assign/label cards; CSV import for catalog/clients.
22. **2FA (TOTP/SMS)** — required for owner & HOD; Supabase MFA.
23. **Native mobile app / PWA** — installable, push notifications, offline read-and-sync.
24. **Webhooks + public REST API** — outbound webhooks on events; documented API for integrations.
25. **Templates** — board templates, card templates, checklist templates, email/SMS template management UI.
26. **Custom fields & saved filters** — per-board custom fields; saved filter combinations.
27. **Dashboards builder** — drag widgets; per-role default dashboards.
28. **Observability** — Sentry (errors), Plausible (analytics), uptime monitoring, structured logs.
29. **Backups & DR** — verify Supabase backup retention; documented restore; RTO < 4h.
30. **Loyalty / rewards** — client tiers, points, referral tracking.

---

## 16. Non-functional requirements

- **Performance:** board < 2s up to 200 cards; drag feedback < 100ms; search < 1s; voice transcription < 10s/60s clip.
- **Reliability:** 99.5% uptime; daily backups, 30-day retention; DR RTO < 4h.
- **Security:** TLS 1.3 in transit, AES-256 at rest (Supabase managed); RLS at the DB; cost fields filtered at the API; 2FA for owner/HOD; annual third-party audit.
- **Scalability:** designed for 10,000+ cards/board, 500 concurrent users; horizontal scaling on the app layer.

---

## 17. Build phases (recommended order)

1. **Foundation:** Supabase schema + RLS + seed; backend skeleton + auth; frontend shell + login; boards/cards CRUD persisted.
2. **Jewelry workflow:** 7-stage pipeline, dashboards, time tracking, owner cost visibility.
3. **Client portal:** dashboard, catalog (tier pricing), watch orders, finance, team, notification prefs.
4. **Finance:** invoicing, payments, credit limits + enforcement, receivables, reports (owner P&L).
5. **Voice & automation:** voice-to-form AI, automation execution engine, SMS+email.
6. **Reports & polish:** report dashboards, calendar/timeline, templates, search, audit-log UI.
7. **Scale & integrate:** REST API, webhooks, WhatsApp, accounting export, payment gateway, mobile/PWA, SSO, advanced security.

---

*End of master specification. Keep this document updated as the source of truth whenever a module, table, permission, or endpoint changes.*
