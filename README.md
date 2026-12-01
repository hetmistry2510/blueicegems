# Aurum ERP

A jewelry-industry ERP: Trello-style boards, a custom design pipeline, voice-driven client orders, dynamic role permissions, finance + GST workflow, and a mobile-first client portal.

Local Docker: `docker compose up -d --build`. **Production: deploy on Vercel** — see [DEPLOY.md](DEPLOY.md).

## Architecture

```
 Browser ─► Vercel (static UI + serverless Fastify /api)
               ├─ Supabase  Postgres + Auth + Storage (files)
               └─ Resend    email

 Local Docker (optional):
 Browser ─► nginx web ─► api (Fastify :8080) ─► same Supabase + Resend
```

| Service | Tech | Purpose |
|---|---|---|
| Frontend | Static HTML/JS on Vercel (or nginx in Docker) | UI |
| API | Fastify on Vercel serverless (or Docker) | REST, auth, business logic |
| Database + Auth | Supabase | Postgres + RLS + login |
| File storage | Supabase Storage (`aurum-files` bucket) | Images, CAD, voice, PDFs |
| Email | Resend | Invoices, receipts, invitations |

## Repo layout

```
ERPAI/
├── index.html  css/  js/  images/   Frontend (vanilla JS, no build step)
├── Dockerfile                       Frontend image (nginx)
├── docker/nginx/default.conf        nginx site + reverse-proxy config
├── docker-compose.yml               Runs web + api
├── .env.example                     All settings for Docker         → copy to .env
├── backend/
│   ├── Dockerfile                   API image
│   ├── .env.example                 Only for running the API without Docker
│   ├── src/                         Fastify server: index.js, config.js, routes/, middleware/
│   ├── db/                          schema.sql, rls.sql, seed.sql, seed-demo.sql
│   ├── seed-users.js                Creates test logins (demo only)
│   ├── load-demo.js                 Loads demo clients/boards/cards (demo only)
│   └── README.md                    API reference
├── DEPLOY.md                        Vercel production deployment guide
├── api/[[...path]].js               Vercel serverless Fastify wrapper
├── vercel.json                      Vercel routes + cron
└── AURUM_ERP_MASTER_SPEC.md         Full product specification
```

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/) 24+ with Compose v2 (`docker compose version`)
- A [Supabase](https://supabase.com) project
- A [Resend](https://resend.com) API key
- Supabase Storage bucket `aurum-files` (run `backend/db/storage.sql`)

The API needs Supabase + Resend env vars (see `.env.example`).

## Quick start (Docker)

**1. Configure** — everything lives in one file, `.env`, in the project folder:

```bash
cp .env.example .env
```

Open `.env` and replace every `CHANGE_ME` (Supabase, Spaces, Resend). The comments in the file say where each value comes from.

> Keep `WEB_PORT=8200`. Do not use 8123, 5500 or 5173 with Docker: on `localhost` the frontend treats those as plain dev-server ports and looks for the API on port 8080, which Docker does not publish.

**2. Create the database (once)** — in Supabase → SQL Editor, run in this order:

1. `backend/db/schema.sql`
2. `backend/db/rls.sql`
3. `backend/db/seed.sql`

**3. Build and start**

```bash
docker compose up -d --build
```

**4. Open** `http://localhost:8200` — health check at `http://localhost:8200/health`.

**5. Create logins.** For a demo environment:

```bash
docker compose exec api node seed-users.js
```

```bash
docker compose exec api node load-demo.js
```

`seed-users.js` creates one login per role (`owner@aurum.test`, `sales@`, `hod@`, `designer@`, `accounts@`, `client@`); the shared password is printed by the script and shown on the login screen. **Never run it against a production database** — see [DEPLOY.md](DEPLOY.md) for creating a real Owner account.

## Common commands

| Task | Command |
|---|---|
| Start (build if needed) | `docker compose up -d --build` |
| Stop | `docker compose down` |
| Logs | `docker compose logs -f api` / `docker compose logs -f web` |
| Status & health | `docker compose ps` |
| Rebuild one service | `docker compose up -d --build api` |
| Shell into API | `docker compose exec api sh` |
| Wipe containers **and** the uploads volume | `docker compose down -v` |

## Running without Docker (development)

Backend:

```bash
cd backend && cp .env.example .env && npm install && npm run dev
```

Frontend, in a second terminal from the repo root:

```bash
python -m http.server 8123
```

Open `http://localhost:8123`. On dev ports 8123 / 5500 / 5173 the frontend calls the API directly at `http://localhost:8080`, so `CORS_ORIGINS` in `backend/.env` must include `http://localhost:8123`.

## Configuration reference

All settings live in `.env` in the project folder (never commit it). When running without Docker, the API reads `backend/.env` instead.

| Variable | Required | Description |
|---|---|---|
| `WEB_PORT` | – | Host port for the app under Docker (default 8200) |
| `CORS_ORIGINS` | recommended | Comma-separated browser origins allowed to call the API. If empty, every origin is allowed |
| `SUPABASE_URL` | yes | Project URL |
| `SUPABASE_ANON_KEY` | yes | Public key; sent to the browser via `/api/public-config` |
| `SUPABASE_SERVICE_KEY` | yes | Service-role key; bypasses RLS. Backend only |
| `SUPABASE_STORAGE_BUCKET` | – | Storage bucket name (default `aurum-files`) |
| `MAX_UPLOAD_BYTES` | – | Upload limit, default 26214400 (25 MB) |
| `PUBLIC_APP_URL` | – | Public site URL (Vercel URL in production) |
| `CRON_SECRET` | – | Protects `/api/cron/tick` on Vercel |
| `RESEND_API_KEY` | yes | Resend key |
| `EMAIL_FROM` | yes | e.g. `Aurum ERP <noreply@yourdomain.com>` |
| `EMAIL_REPLY_TO` | – | Reply-to address |
| `DEV_ALLOW_UNAUTH` | – | `true` lets requests without a login act as Owner. Ignored when `NODE_ENV=production` |

`NODE_ENV=production` and `PORT=8080` are set by `docker-compose.yml`; you do not need them in `.env`.

## Roles and privacy

Seeded roles: Owner, Sales, Head of Design, Designer, Accountant, Client. Roles, permissions and departments are editable in the Team module.

| Viewer | Sees client data as | Sees employee data as |
|---|---|---|
| Owner | Full (name, email, phone) | Full |
| Sales / HOD / Designer / Accountant | Code only (`CL-001`) | Full |
| Client (external) | Own profile | Code only (`EMP-005`) |

Enforced by Postgres RLS and by API-level redaction, plus an audit log.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `api` container exits immediately | A required env var is missing — `docker compose logs api` shows `[config] Missing required env var: …` |
| App opens straight into a dashboard with sample data, no login screen | The frontend could not reach the API and fell back to demo mode. Check `docker compose ps`, `/health`, and the `WEB_PORT` note above |
| CORS errors in the browser console | Add the exact browser origin to `CORS_ORIGINS`, then `docker compose up -d` |
| Login succeeds but screens are empty | The three SQL files were not run, or the Supabase keys point at another project |
| Port already in use | Change `WEB_PORT` in `.env` |
| Upload rejected with 415 | File type is not in the allow-list in `backend/src/spaces.js` |

## Documentation

- [DEPLOY.md](DEPLOY.md) — production deployment on DigitalOcean
- [backend/README.md](backend/README.md) — API endpoint reference
- [AURUM_ERP_MASTER_SPEC.md](AURUM_ERP_MASTER_SPEC.md) — product specification

## License

Proprietary — © Aurum ERP. All rights reserved.
