# Aurum ERP — Deployment Guide (Docker)

This guide deploys Aurum ERP on a Linux server (Ubuntu 22.04/24.04 assumed) using Docker Compose, with HTTPS in front.

## 1. What gets deployed

| Container | Role | Exposed |
|---|---|---|
| `aurum-web` | nginx: static frontend + reverse proxy to the API | host port `WEB_PORT` (default 8123) → 80 |
| `aurum-api` | Node 20 / Fastify API | internal only (8080) |
| `uploads` volume | Local file fallback storage | – |

External managed services: **Supabase** (DB/Auth), **DigitalOcean Spaces** (files), **Resend** (email).

## 2. Prerequisites

- A server with ≥ 1 vCPU / 1 GB RAM (2 GB recommended), ports 80/443 open
- A domain name pointing (A record) to the server IP
- Supabase project, DO Space + keys, Resend API key (see `backend/README.md`, sections 2–4)

## 3. Install Docker on the server

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && newgrp docker
docker --version && docker compose version
```

## 4. Get the code onto the server

```bash
git clone https://github.com/YOUR_USER/YOUR_REPO.git aurum-erp   # or: scp -r ERPAI/ user@server:~/aurum-erp
cd aurum-erp
```

## 5. Configure environment

```bash
cp backend/.env.example backend/.env
cp .env.example .env
nano backend/.env
```

Production values to set:

```env
NODE_ENV=production
CORS_ORIGINS=https://erp.yourdomain.com
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_KEY=...            # secret – backend only
DO_SPACES_ENDPOINT=https://blr1.digitaloceanspaces.com
DO_SPACES_REGION=blr1
DO_SPACES_BUCKET=...
DO_SPACES_ACCESS_KEY=...
DO_SPACES_SECRET_KEY=...
DO_SPACES_CDN_URL=...
RESEND_API_KEY=...
EMAIL_FROM=Aurum ERP <noreply@yourdomain.com>
EMAIL_REPLY_TO=support@yourdomain.com
# DEV_ALLOW_UNAUTH must NOT be set
```

Lock the file down: `chmod 600 backend/.env`.

## 6. Prepare the database (once)

In Supabase → **SQL Editor**, run in order:

1. `backend/db/schema.sql`
2. `backend/db/rls.sql`
3. `backend/db/seed.sql`

Then Supabase → **Auth → URL Configuration**: add `https://erp.yourdomain.com`.
Optional demo content: `docker compose exec api node seed-users.js` and `node load-demo.js` (not for real production data).

## 7. Build and start

```bash
docker compose up -d --build
docker compose ps                     # both services should be "running"; api "healthy"
curl http://localhost:8123/health     # {"ok":true,...}
```

## 8. HTTPS with a reverse proxy (recommended: Caddy on the host)

Set `WEB_PORT=8123` and bind compose to localhost only by changing the port line in `docker-compose.yml` to
`"127.0.0.1:${WEB_PORT:-8123}:80"`, then:

```bash
sudo apt install -y caddy
sudo tee /etc/caddy/Caddyfile >/dev/null <<'CADDY'
erp.yourdomain.com {
    reverse_proxy 127.0.0.1:8123
}
CADDY
sudo systemctl reload caddy
```

Caddy obtains and renews Let's Encrypt certificates automatically. (Nginx + certbot works equally well.)

Open the firewall: `sudo ufw allow 80,443/tcp && sudo ufw enable`.

## 9. Verify

- `https://erp.yourdomain.com` loads the login screen
- `https://erp.yourdomain.com/health` returns `{"ok":true}`
- Log in, upload a file to a card, confirm it appears (in Spaces if configured)
- Browser console shows no CORS errors

## 10. Updating to a new version

```bash
cd aurum-erp
git pull
docker compose up -d --build
docker image prune -f
```

Roll back: `git checkout <previous-commit> && docker compose up -d --build`.

## 11. Backups

| Data | Where | How |
|---|---|---|
| Database | Supabase | Enable daily backups / PITR (Pro plan); periodically test a restore |
| Files | DO Spaces | Versioning or periodic `rclone`/`s3cmd` sync |
| Local-fallback uploads | `uploads` Docker volume | `docker run --rm -v aurum-erp_uploads:/data -v $PWD:/backup alpine tar czf /backup/uploads-$(date +%F).tgz -C /data .` |
| Secrets | `backend/.env` | Keep a copy in a password manager (never in git) |

(The volume name is `<project-folder>_uploads`; check with `docker volume ls`.)

## 12. Monitoring & logs

```bash
docker compose logs -f --tail=100 api
docker compose logs -f --tail=100 web
docker stats
```

Both containers have healthchecks and `restart: unless-stopped`, so they recover after crashes and reboots.
Consider UptimeRobot on `/health` and Sentry for error tracking.

## 13. Security checklist

- [ ] `backend/.env` is **not** in git and has `chmod 600`
- [ ] `DEV_ALLOW_UNAUTH` is unset; `NODE_ENV=production`
- [ ] `CORS_ORIGINS` lists only your real HTTPS origin(s)
- [ ] Supabase service key / Spaces secret rotated if they were ever shared or committed
- [ ] HTTPS enabled; port 8080 (API) is not published to the internet
- [ ] Resend sending domain verified (SPF/DKIM)
- [ ] Firewall allows only 22, 80, 443; SSH key login only
- [ ] OS and Docker images updated regularly (`docker compose pull` / rebuild)

## 14. Alternative: DigitalOcean App Platform

The two images can also be deployed without your own server: create two components from this repo —
`api` (Dockerfile path `backend/Dockerfile`, HTTP port 8080, route `/api`, `/health`, `/uploads`) and
`web` (Dockerfile path `Dockerfile`, HTTP port 80, route `/`). Add the variables from section 5 as encrypted env vars on `api`.
Because `web`'s nginx config proxies to the hostname `api`, when using App Platform routing prefer to deploy `web` as a
static site (root = repo root, files: `index.html`, `css/`, `js/`, `images/`) instead of the nginx image.

## 15. Troubleshooting

| Problem | Check |
|---|---|
| `api` restarts in a loop | `docker compose logs api` → missing env var (`[config] Missing required env var: …`) |
| 502 Bad Gateway | `api` not healthy yet or crashed – `docker compose ps`, then logs |
| CORS error in browser | `CORS_ORIGINS` must exactly match the browser origin (scheme + host + port) |
| Login works but data is empty | RLS/seed SQL not run, or wrong Supabase keys |
| Emails not sent | Resend domain not verified / wrong `EMAIL_FROM` (app still works; emails are best-effort) |
| Upload > 25 MB fails | Raise `MAX_UPLOAD_BYTES` and `client_max_body_size` in `docker/nginx/default.conf`, rebuild `web` |
