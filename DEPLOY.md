# Deploy Blueice Gems on Vercel

No DigitalOcean. Frontend + API live on one Vercel project. Database/auth/files stay on Supabase. Email stays on Resend.

```
Browser ──► Vercel (static UI + serverless /api)
               ├─ Supabase   Postgres + Auth + Storage
               └─ Resend     email
```

## 1. One-time setup

### Supabase
1. Create a project (or use the existing one).
2. SQL Editor — run in order: `backend/db/schema.sql` → `rls.sql` → `seed.sql`.
3. SQL Editor — run `backend/db/storage.sql` (creates the `aurum-files` bucket).
4. Copy **Project URL**, **anon key**, and **service_role key** from Settings → API.

### Resend
Create an API key and verify your sending domain. Set `EMAIL_FROM` to that domain.

### GitHub
Push this repo to GitHub (private is fine).

## 2. Deploy on Vercel

1. [vercel.com](https://vercel.com) → **Add New Project** → import the GitHub repo.
2. Framework preset: **Other**. Root directory: `.` (repo root).
3. Add environment variables (Production + Preview):

| Name | Example |
|---|---|
| `NODE_ENV` | `production` |
| `SUPABASE_URL` | `https://xxxx.supabase.co` |
| `SUPABASE_ANON_KEY` | `eyJ...` |
| `SUPABASE_SERVICE_KEY` | `eyJ...` (service_role) |
| `SUPABASE_STORAGE_BUCKET` | `aurum-files` |
| `RESEND_API_KEY` | `re_...` |
| `EMAIL_FROM` | `Blueice Gems <noreply@yourdomain.com>` |
| `EMAIL_REPLY_TO` | `support@yourdomain.com` |
| `CORS_ORIGINS` | `https://your-app.vercel.app` |
| `PUBLIC_APP_URL` | `https://your-app.vercel.app` |
| `CRON_SECRET` | long random string |
| `COMPANY_NAME` | `Blueice Gems` |
| `MAX_UPLOAD_BYTES` | `26214400` |

Optional: `GOLDAPI_API_KEY`, `FCM_SERVICE_ACCOUNT`, Razorpay keys, OpenAI/Gemini keys — same names as `.env.example`.

4. Deploy. Open the Vercel URL. Health check: `https://YOUR-APP.vercel.app/health`.

5. In Supabase → Authentication → URL config:
   - Site URL = your Vercel URL
   - Redirect URLs = same URL (and custom domain later)

6. After the first deploy, set `CORS_ORIGINS` and `PUBLIC_APP_URL` to the real Vercel URL (or custom domain) and redeploy if needed.

## 3. Custom domain (optional)

Vercel project → Settings → Domains → add `erp.yourdomain.com`, then update `CORS_ORIGINS`, `PUBLIC_APP_URL`, and Supabase Auth URLs.

## 4. Local development

```bash
cp .env.example .env
# fill Supabase + Resend (+ storage bucket name)

cd backend && npm install && npm run dev
# API on :8080

# Frontend: any static server from repo root, e.g.
npx serve -l 8200
```

Or keep using Docker Compose for local full stack (`docker compose up -d --build`) — it no longer needs DigitalOcean Spaces.

## 5. Notes

- Cron hits `/api/cron/tick` hourly (Vercel Hobby is limited; Pro allows the schedule in `vercel.json`).
- Large uploads go through the serverless function (limit ~4.5 MB on Hobby; higher on Pro). Prefer the `/api/files/presign` direct-to-Storage flow for big CAD/voice files.
- Docker / DigitalOcean guides are obsolete for production; this file is the production path.
