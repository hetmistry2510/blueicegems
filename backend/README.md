# Aurum ERP — Backend

Node.js (Fastify) API server.

**Stack**
- Runtime: Node.js 20+
- Framework: Fastify
- DB + Auth: [Supabase](https://supabase.com) (Postgres + RLS + Auth)
- Storage: [DigitalOcean Spaces](https://www.digitalocean.com/products/spaces) (S3-compatible)
- Email: [Resend](https://resend.com)
- Hosting: [DigitalOcean App Platform](https://www.digitalocean.com/products/app-platform)

---

## 1. Local setup

```bash
cd backend
cp .env.example .env       # fill in the values
npm install
npm run dev                # http://localhost:8080/health
```

## 2. Supabase setup (one-time)

1. Create a project at <https://supabase.com>
2. Settings → API → copy `URL`, `anon key`, `service_role key` into `.env`
3. SQL editor → run, **in this order**:
   - `db/schema.sql`
   - `db/us-commerce.sql` (Stripe, sales tax, quotes, floor)
   - `db/rls.sql`
   - `db/seed.sql`
4. Auth → Providers → enable Email (and optionally Google / Magic Link / SSO)
5. Auth → URL Configuration → add your frontend URL

## 3. DigitalOcean Spaces setup (one-time)

1. DO Control Panel → **Spaces & Object Storage** → Create Space
   - Region: closest to your users (e.g. `BLR1` for India)
   - Enable CDN (recommended — much faster delivery)
   - Bucket name: e.g. `aurum-erp-prod`
2. API → **Spaces Keys** → Generate New Key → copy access & secret keys
3. Set the CORS policy on the bucket (Settings → CORS):
   ```xml
   <CORSConfiguration>
     <CORSRule>
       <AllowedOrigin>https://your-frontend-domain.com</AllowedOrigin>
       <AllowedMethod>PUT</AllowedMethod>
       <AllowedMethod>GET</AllowedMethod>
       <AllowedHeader>*</AllowedHeader>
       <MaxAgeSeconds>3000</MaxAgeSeconds>
     </CORSRule>
   </CORSConfiguration>
   ```
   This is needed for direct browser PUT uploads (presigned URLs).
4. Fill `.env`: `DO_SPACES_ENDPOINT`, `DO_SPACES_REGION`, `DO_SPACES_BUCKET`, keys, and the CDN URL if enabled.

## 4. Resend setup (one-time)

1. Sign up at <https://resend.com>
2. Add and verify your sending domain (DNS records — SPF, DKIM, DMARC)
3. API Keys → create a key → put it in `RESEND_API_KEY`
4. Set `EMAIL_FROM` to something like `Aurum ERP <noreply@yourdomain.com>`

## 5. Deploy to DigitalOcean App Platform

Edit `.do/app.yaml` and replace `YOUR_GITHUB_USER/YOUR_REPO` plus your domain.

```bash
# install doctl: https://docs.digitalocean.com/reference/doctl/how-to/install/
doctl auth init
doctl apps create --spec .do/app.yaml
```

After the first deploy, fill in the **encrypted environment variables** in the DO App Platform UI:
- App → Settings → backend service → Environment Variables → Edit
- Paste the secret values (Supabase service key, Spaces keys, Resend key)

Subsequent pushes to `main` auto-deploy.

---

## API surface (full)

Every frontend module has a matching endpoint. Use the
[`js/api.js`](../js/api.js) client to call them.

### Auth / health
| Method | Path | Permission |
|---|---|---|
| `GET`  | `/health` | public — liveness probe |

### Clients (Owner sees full info; others get codes only)
| Method | Path | Permission |
|---|---|---|
| `GET`    | `/api/clients` | auth |
| `GET`    | `/api/clients/:id` | auth |
| `POST`   | `/api/clients` | owner |
| `PATCH`  | `/api/clients/:id` | owner |

### Boards + Columns + Members
| Method | Path | Permission |
|---|---|---|
| `GET`    | `/api/boards` | auth |
| `GET`    | `/api/boards/:id` | auth |
| `POST`   | `/api/boards` | `create_boards` |
| `PATCH`  | `/api/boards/:id` | auth |
| `DELETE` | `/api/boards/:id` | `delete_boards` |
| `POST`   | `/api/boards/:id/duplicate` | `create_boards` |
| `POST`   | `/api/boards/:id/star` · `/unstar` | auth |
| `POST`   | `/api/boards/:id/members` | owner |
| `DELETE` | `/api/boards/:id/members/:userId` | owner |
| `POST`   | `/api/boards/:id/columns` | `manage_columns` |
| `PATCH`  | `/api/boards/:id/columns/:colId` | `manage_columns` |
| `DELETE` | `/api/boards/:id/columns/:colId` | `manage_columns` |
| `POST`   | `/api/boards/:id/columns/:colId/duplicate` | `manage_columns` |
| `POST`   | `/api/boards/:id/columns/reorder` | `manage_columns` |

### Cards (and all sub-resources)
| Method | Path | Permission |
|---|---|---|
| `GET` `POST` | `/api/cards` | auth / `create_cards` |
| `GET` `PATCH` `DELETE` | `/api/cards/:id` | auth / auth / `delete_cards` |
| `POST` | `/api/cards/:id/archive` · `/unarchive` | auth |
| `POST` | `/api/cards/:id/move` · `/duplicate` | auth |
| `POST` `DELETE` | `/api/cards/:id/assignees/:userId` | auth |
| `POST` `DELETE` | `/api/cards/:id/watch` | auth |
| `POST` `DELETE` | `/api/cards/:id/labels` · `/labels/:label` | auth |
| `POST` `DELETE` | `/api/cards/:id/comments` · `/comments/:commentId` | auth |
| `POST` `PATCH` `DELETE` | `/api/cards/:id/checklists` · `/:clId` · `/:clId/items` · `/:clId/items/:itemId` | auth |
| `POST` | `/api/cards/:id/time-logs` | auth |
| `GET`  | `/api/cards/:id/activity` | auth |

### Catalog
| Method | Path | Permission |
|---|---|---|
| `GET` `POST` | `/api/catalog/categories` | auth / owner |
| `PATCH` `DELETE` | `/api/catalog/categories/:id` | owner |
| `POST` | `/api/catalog/categories/reorder` | owner |
| `GET` | `/api/catalog/products` | auth (filter `categoryId`, `status`, `featured`, `search`) |
| `GET` `POST` | `/api/catalog/products` | auth / `manage_catalog` |
| `PATCH` `DELETE` | `/api/catalog/products/:id` | `manage_catalog` |
| `POST` | `/api/catalog/products/:id/duplicate` | `manage_catalog` |
| `POST` | `/api/catalog/products/:id/toggle-publish` | `manage_catalog` |
| `POST` | `/api/catalog/products/:id/toggle-featured` | `manage_catalog` |
| `GET` `PATCH` | `/api/catalog/pricing-tiers` · `/:id` | auth / `manage_pricing_tiers` |

### Invoices + Payments
| Method | Path | Permission |
|---|---|---|
| `GET` | `/api/invoices` · `/:id` | auth |
| `POST` | `/api/invoices/:id/send` | `send_invoice` |
| `POST` | `/api/invoices/:id/record-payment` | `record_payment` |
| `GET` | `/api/payments` · `/:id` | auth |

### Team
| Method | Path | Permission |
|---|---|---|
| `GET` | `/api/team/permissions` | auth (returns the catalog) |
| `GET` | `/api/team/members` | auth |
| `POST` | `/api/team/members/invite` | `invite_members` |
| `PATCH` | `/api/team/members/:id` | `edit_members` |
| `DELETE` | `/api/team/members/:id` | `remove_members` |
| `GET` `POST` | `/api/team/roles` | auth / `manage_roles` |
| `PATCH` `DELETE` | `/api/team/roles/:id` | `manage_roles` |
| `PUT` | `/api/team/roles/:id/permissions` | `manage_roles` (replaces full set) |
| `POST` | `/api/team/roles/:id/permissions/:key` | `manage_roles` (toggle one) |
| `GET` `POST` | `/api/team/departments` | auth / `manage_departments` |
| `PATCH` `DELETE` | `/api/team/departments/:id` | `manage_departments` |
| `POST` | `/api/team/departments/:id/split` | `manage_departments` |

### Personal to-dos (always self-scoped)
| Method | Path | Permission |
|---|---|---|
| `GET` `POST` | `/api/todos` | auth |
| `PATCH` `DELETE` | `/api/todos/:id` | auth |
| `POST` | `/api/todos/clear-completed` | auth |

### Notifications, Automations, Reports, Activity
| Method | Path | Permission |
|---|---|---|
| `GET` | `/api/notifications` | auth (self only) |
| `POST` | `/api/notifications/:id/read` · `/mark-all-read` | auth |
| `GET` `POST` `PATCH` `DELETE` | `/api/automations` · `/:id` | auth / `manage_automations` |
| `GET` | `/api/reports/sales-by-client` · `/aging-receivables` · `/gst` · `/credit-utilization` | `view_reports` (or `view_gst`) |
| `GET` | `/api/reports/pnl` | `view_pnl` (Owner only by default) |
| `GET` | `/api/activity` | `view_audit_log` |

### Files (DO Spaces)
| Method | Path | Permission |
|---|---|---|
| `POST` | `/api/files/upload` | auth (multipart via backend) |
| `POST` | `/api/files/presign` | auth (presigned URL — direct browser upload) |
| `POST` | `/api/files/confirm` | auth (after direct upload) |
| `GET` | `/api/files/:id/url` | auth (signed if private) |
| `DELETE` | `/api/files/:id` | uploader or Owner |

## File upload flow

**Small files (≤ 5 MB):** send straight through the backend.
```js
await API.files.upload({
  file: someBlob,
  ownerType: "card",
  ownerId: cardId,
  visibility: "private",
});
```

**Large files** (CAD files, voice notes): use presigned uploads so binary
never touches your backend.
```js
await API.files.uploadLarge({
  file, ownerType: "card", ownerId: cardId, visibility: "private",
});
```

## Privacy

- Client information (names, emails, phones, addresses) is OWNER-ONLY at the API layer.
  Non-Owner staff get back code-only rows (`name: "CL-001"`, `redacted: true`).
- Clients (external) can only see their own client row and only their own cards/invoices (enforced by RLS).
- All sensitive routes log to `audit_log` (immutable).

## Project layout

```
backend/
  package.json
  .env.example
  src/
    index.js              Fastify entry
    config.js             env loading + validation
    supabase.js           Supabase service & user clients
    spaces.js             DO Spaces helpers
    email.js              Resend templates + sender
    middleware/
      auth.js             JWT verify, requireAuth, requirePermission, requireOwner
    routes/
      files.js            upload, presign, confirm, signed URL, delete
      invoices.js         list, get, send, record-payment
      clients.js          list, get, create, update (Owner-only writes)
  db/
    schema.sql            tables, triggers, sequences
    us-commerce.sql       US sales tax, Stripe, quotes, shipping, floor
    rls.sql               Row Level Security policies
    seed.sql              roles, permissions, tiers, categories, automations
```

## Going further

- Add **Razorpay** for online payments → `routes/payments-online.js`
- Add **Whisper** API for voice-note transcription → `routes/transcribe.js`
- Add **PDF generator** for invoices → `services/pdf.js` (Puppeteer or pdfkit)
- Add **MSG91 / Twilio** for SMS + WhatsApp → `services/messaging.js`
- Add **Supabase Edge Functions** for scheduled jobs (overdue reminders, dunning)
