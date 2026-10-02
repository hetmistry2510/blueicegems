# Aurum ERP — Deploying to DigitalOcean

This guide takes Aurum ERP from this repository to a live HTTPS site on DigitalOcean.

**Recommended setup: one Droplet running Docker Compose, with Caddy in front for HTTPS.** It uses the `docker-compose.yml` in this repo unchanged. An App Platform alternative is outlined in [section 16](#16-alternative-digitalocean-app-platform).

## Quick path: IP address only (no domain yet)

You can run the app on the Droplet's IP, e.g. `http://203.0.113.10`, and add a domain later. Follow the guide below with these changes:

| Step | Do this instead |
|---|---|
| 3 (GitHub), 4.1 (Droplet), 4.2 (Firewall), 5, 6, 8, 10 | Same as written |
| 4.3 DNS | Skip |
| 4.4 Spaces CORS origin | `http://DROPLET_IP` |
| 6.1 Supabase Site URL / Redirect URL | `http://DROPLET_IP` |
| 7 `.env` | `WEB_PORT=80` and `CORS_ORIGINS=http://DROPLET_IP` |
| 9 Caddy / HTTPS | Skip |

Then open `http://DROPLET_IP` (no port needed). Health check: `http://DROPLET_IP/health`.

Limits of running on a bare IP — it is plain HTTP, because free certificates need a domain name:

- Logins and all data travel unencrypted. Fine for setup and testing; do not put real client or finance data through it.
- Voice notes and voice orders will not record. Browsers only allow the microphone on HTTPS pages.
- The browser shows "Not secure".

**Moving to a domain later:** add the DNS record (4.3), set `WEB_PORT=8200` and `CORS_ORIGINS=https://erp.yourdomain.com` in `.env`, run `docker compose up -d`, do section 9 (Caddy), and change the Spaces CORS origin and Supabase Site URL to the `https://` address.

## 1. What you are deploying

```
Internet ──443──► Caddy (on the Droplet, automatic HTTPS)
                    └─► 127.0.0.1:8200 ─► aurum-web (nginx: frontend + proxy)
                                             └─► aurum-api (Fastify, :8080, internal only)
                                                    ├─► Supabase       database + login
                                                    ├─► DO Spaces      files
                                                    └─► Resend         email
```

| Piece | Where it runs | Notes |
|---|---|---|
| `aurum-web` container | Droplet | nginx; serves the UI, proxies `/api`, `/health`, `/uploads` |
| `aurum-api` container | Droplet | Not published to the internet |
| Caddy | Droplet (host package) | TLS certificates from Let's Encrypt, auto-renewed |
| Database + Auth | Supabase | Hosted Postgres |
| Files | DigitalOcean Spaces | S3-compatible bucket + CDN |
| Email | Resend | Needs a verified sending domain |

## 2. Accounts and things to have ready

- DigitalOcean account with billing enabled
- A domain name you control (this guide uses `erp.yourdomain.com`)
- Supabase account
- Resend account
- A private GitHub repository for this code (recommended; makes updates a `git pull`)

Approximate monthly cost — check current pricing before committing:

| Item | Plan | Approx. |
|---|---|---|
| Droplet | Basic, 2 GB RAM / 1 vCPU | $12 |
| Droplet backups | Weekly | +20% of Droplet price |
| Spaces | 250 GB storage included | $5 |
| Supabase | Free to start; Pro for daily backups | $0 / $25 |
| Resend | Free tier to start | $0 |

A 1 GB Droplet ($6) runs the app, but image builds are tight on memory; if you choose it, add swap (section 5).

## 3. Put the code on GitHub

The project folder is not a git repository yet. From `D:\ERPAI` on your PC:

```bash
git init -b main
```

```bash
git add .
```

```bash
git status
```

Check the `git status` output before committing: `.env` and `node_modules` must **not** be listed (`.gitignore` already excludes them).

```bash
git commit -m "Initial commit"
```

Create an empty **private** repository on GitHub, then:

```bash
git remote add origin git@github.com:YOUR_USER/aurum-erp.git
```

```bash
git push -u origin main
```

## 4. Create the DigitalOcean resources

### 4.1 Droplet

Control Panel → **Create → Droplets**

| Setting | Value |
|---|---|
| Region | Closest to your users — **Bangalore (BLR1)** for India |
| Image | Ubuntu 24.04 (LTS) x64 |
| Size | Basic → Regular → 2 GB / 1 vCPU |
| Authentication | **SSH Key** (not password). Add your public key |
| Options | Enable **Monitoring**; enable **Backups** |
| Hostname | `aurum-erp` |

Note the Droplet's public IPv4 address.

Optional but useful: **Networking → Reserved IPs** → assign one to the Droplet, and use that address for DNS. It lets you replace the Droplet later without changing DNS.

### 4.2 Cloud Firewall

Control Panel → **Networking → Firewalls → Create Firewall**

Inbound rules:

| Type | Port | Sources |
|---|---|---|
| SSH | 22 | Your own IP if it is static, otherwise All |
| HTTP | 80 | All IPv4, All IPv6 |
| HTTPS | 443 | All IPv4, All IPv6 |

Outbound rules: leave the defaults (all allowed). Apply the firewall to the `aurum-erp` Droplet.

> Use the Cloud Firewall rather than relying on `ufw` alone. Docker publishes ports by writing its own iptables rules, which bypass `ufw`, so port 8200 would stay reachable from the internet. The Cloud Firewall sits outside the Droplet and blocks it.

### 4.3 DNS

At your DNS provider (or DigitalOcean → Networking → Domains), add:

| Type | Name | Value |
|---|---|---|
| A | `erp` | Droplet (or Reserved) IP |

Confirm it resolves before section 9, or Caddy cannot obtain a certificate:

```bash
nslookup erp.yourdomain.com
```

### 4.4 Space (file storage)

Control Panel → **Spaces Object Storage → Create Bucket**

| Setting | Value |
|---|---|
| Region | Same as the Droplet (e.g. BLR1) |
| CDN | Enable |
| File listing | Restricted |
| Name | e.g. `aurum-erp-prod` (globally unique) |

Then open the bucket → **Settings → CORS Configurations → Add**:

| Field | Value |
|---|---|
| Origin | `https://erp.yourdomain.com` |
| Allowed Methods | GET, PUT |
| Allowed Headers | `*` |
| Access Control Max Age | 3000 |

This is required: large files are uploaded from the browser straight to Spaces using presigned URLs.

### 4.5 Spaces access key

Control Panel → **API → Spaces Keys → Generate New Key**. If offered, choose limited access scoped to the one bucket with read/write/delete. Copy the access key and the secret now — the secret is shown once.

The values you will need:

| `.env` variable | Value |
|---|---|
| `DO_SPACES_ENDPOINT` | `https://blr1.digitaloceanspaces.com` (your region) |
| `DO_SPACES_REGION` | `blr1` |
| `DO_SPACES_BUCKET` | `aurum-erp-prod` |
| `DO_SPACES_ACCESS_KEY` / `DO_SPACES_SECRET_KEY` | The key pair |
| `DO_SPACES_CDN_URL` | `https://aurum-erp-prod.blr1.cdn.digitaloceanspaces.com` (no trailing slash) |

## 5. Prepare the Droplet

Connect as root:

```bash
ssh root@DROPLET_IP
```

Update the system and create a non-root user:

```bash
apt update && apt upgrade -y
```

```bash
adduser --disabled-password --gecos "" deploy && usermod -aG sudo deploy && rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy
```

```bash
echo "deploy ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/deploy && chmod 440 /etc/sudoers.d/deploy
```

Install Docker and let `deploy` use it:

```bash
curl -fsSL https://get.docker.com | sh
```

```bash
usermod -aG docker deploy
```

Only on a 1 GB Droplet — add 2 GB of swap:

```bash
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

Cap container log size so logs cannot fill the disk:

```bash
printf '{\n  "log-driver": "json-file",\n  "log-opts": { "max-size": "10m", "max-file": "5" }\n}\n' > /etc/docker/daemon.json && systemctl restart docker
```

Log out, then reconnect as `deploy` for everything that follows:

```bash
ssh deploy@DROPLET_IP
```

```bash
docker --version && docker compose version
```

## 6. Set up the external services

### 6.1 Supabase

1. Create a project. Pick the region nearest the Droplet (Mumbai, `ap-south-1`, for BLR1). Save the database password in a password manager.
2. **Project Settings → API**: copy the Project URL, the `anon` key and the `service_role` key. If the dashboard shows the newer key format first, these are under the legacy API keys tab.
3. **SQL Editor** — paste and run each file, in this order:
   1. `backend/db/schema.sql`
   2. `backend/db/rls.sql`
   3. `backend/db/seed.sql`
4. **Authentication → Providers**: Email enabled. Turn **off** "Allow new users to sign up" — accounts are created by the Owner, and a self-registered user would otherwise get a Client-role profile.
5. **Authentication → URL Configuration**: Site URL = `https://erp.yourdomain.com`; add the same URL to Redirect URLs.

Do **not** run `backend/db/seed-demo.sql`, `seed-users.js` or `load-demo.js` on the production project. `seed-users.js` creates an Owner login whose password is hard-coded in the repo and printed on the app's login screen.

### 6.2 Resend

1. **Domains → Add Domain** (e.g. `yourdomain.com`), add the DNS records it shows (SPF, DKIM), wait for "Verified".
2. **API Keys → Create** with sending access.
3. `EMAIL_FROM` must use the verified domain, e.g. `Aurum ERP <noreply@yourdomain.com>`.

## 7. Get the code and configure it

On the Droplet, create a read-only deploy key for the private repo:

```bash
ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519 && cat ~/.ssh/id_ed25519.pub
```

Paste the printed public key into GitHub → your repo → **Settings → Deploy keys → Add deploy key** (leave write access off). Then:

```bash
git clone git@github.com:YOUR_USER/aurum-erp.git ~/aurum-erp && cd ~/aurum-erp
```

Create the config file:

```bash
cp .env.example .env && chmod 600 .env
```

```bash
nano .env
```

Production values:

```env
WEB_PORT=8200
CORS_ORIGINS=https://erp.yourdomain.com

SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_ANON_KEY=<anon key>
SUPABASE_SERVICE_KEY=<service_role key>

DO_SPACES_ENDPOINT=https://blr1.digitaloceanspaces.com
DO_SPACES_REGION=blr1
DO_SPACES_BUCKET=aurum-erp-prod
DO_SPACES_ACCESS_KEY=<spaces access key>
DO_SPACES_SECRET_KEY=<spaces secret>
DO_SPACES_CDN_URL=https://aurum-erp-prod.blr1.cdn.digitaloceanspaces.com
MAX_UPLOAD_BYTES=26214400

RESEND_API_KEY=<resend key>
EMAIL_FROM=Aurum ERP <noreply@yourdomain.com>
EMAIL_REPLY_TO=support@yourdomain.com
```

Leave `DEV_ALLOW_UNAUTH` out entirely.

## 8. Build and start

```bash
cd ~/aurum-erp && docker compose up -d --build
```

```bash
docker compose ps
```

Both `aurum-api` and `aurum-web` should show `healthy` within about a minute (`web` waits for `api`).

```bash
curl -s http://localhost:8200/health
```

Expected: `{"ok":true,"uptime":…,"timestamp":"…"}`. If `aurum-api` keeps restarting, run `docker compose logs api` — it names the missing variable.

## 9. HTTPS with Caddy

```bash
sudo apt install -y caddy
```

```bash
printf 'erp.yourdomain.com {\n    encode gzip\n    reverse_proxy 127.0.0.1:8200\n}\n' | sudo tee /etc/caddy/Caddyfile
```

```bash
sudo systemctl reload caddy
```

Caddy requests a Let's Encrypt certificate on the first request and renews it automatically. This needs the DNS record from 4.3 to be live and ports 80/443 open in the Cloud Firewall. If the certificate does not appear:

```bash
sudo journalctl -u caddy -n 50 --no-pager
```

## 10. Create the first Owner account

1. Supabase → **Authentication → Users → Add user → Create new user**. Enter your email and a strong password, and tick **Auto Confirm User**.
2. The signup trigger creates a profile with the lowest-privilege role. Promote it in the **SQL Editor**:

```sql
update public.profiles
set role_id  = 'owner',
    name     = 'Your Name',
    initials = 'YN',
    code     = 'EMP-001'
where email = 'you@yourdomain.com';
```

3. Sign in at `https://erp.yourdomain.com`.

**Adding staff:** invite them from the Team module. The app creates their account and emails an invite link, but the frontend has no "set your password" screen yet. After inviting someone, open Supabase → Authentication → Users → that user → set a password and confirm the email, then give them the password securely.

## 11. Verify the deployment

- [ ] `https://erp.yourdomain.com` shows the **Sign in** screen with a valid padlock
- [ ] `https://erp.yourdomain.com/health` returns `{"ok":true,…}`
- [ ] You can sign in as the Owner and the dashboard shows your name, not "Aarav Mehta"
- [ ] Create a board and a card, reload the page — they persist
- [ ] Attach a file to a card; it appears in the Space under `card/…`
- [ ] Send a test invoice or invite; the email arrives (Resend → Logs)
- [ ] Browser console shows no CORS errors
- [ ] From another network, `http://DROPLET_IP:8200` does **not** load (firewall working)

> If the site opens directly into a dashboard with sample data and no login screen, the frontend failed to reach `/api/public-config` and dropped into demo mode. The API is down or misrouted — check `docker compose ps` and `docker compose logs api`.

## 12. Deploying updates

On your PC: commit and `git push`. On the Droplet:

```bash
cd ~/aurum-erp && git pull && docker compose up -d --build && docker image prune -f
```

Expect a few seconds of downtime while containers restart.

Roll back to an earlier version:

```bash
cd ~/aurum-erp && git log --oneline -5
```

```bash
git checkout <commit> && docker compose up -d --build
```

Return to the latest with `git checkout main`. Database changes are not rolled back by this; apply schema changes in the Supabase SQL Editor deliberately and keep them backward-compatible.

After editing `.env`, apply it with:

```bash
docker compose up -d --force-recreate api
```

## 13. Backups

| Data | Where | How |
|---|---|---|
| Database | Supabase | Pro plan gives daily backups; on Free, run a scheduled `pg_dump` using the connection string from Project Settings → Database. Test a restore once |
| Files | Spaces | Periodic copy to a second bucket with `rclone` or `s3cmd` |
| Droplet | DigitalOcean | Weekly Backups (enabled in 4.1). The Droplet holds no unique data except `.env` |
| Secrets | `.env` | Keep a copy in a password manager, never in git |
| Local-fallback uploads | `aurum-erp_uploads` Docker volume | Normally empty in production; see command below |

```bash
docker run --rm -v aurum-erp_uploads:/data -v "$PWD":/backup alpine tar czf /backup/uploads-$(date +%F).tgz -C /data .
```

## 14. Monitoring and maintenance

```bash
docker compose logs -f --tail=100 api
```

```bash
docker stats --no-stream
```

- Both containers have health checks and `restart: unless-stopped`; they come back after crashes and reboots.
- DigitalOcean → Droplet → **Monitoring**: add alert policies for CPU, memory and disk above 80%.
- DigitalOcean → **Monitoring → Uptime**: add a check on `https://erp.yourdomain.com/health`.
- Security updates: `sudo apt update && sudo apt upgrade -y` monthly; reboot when prompted.
- Refresh base images occasionally: `docker compose build --pull && docker compose up -d`.

## 15. Security checklist

- [ ] `.env` is not in git and is `chmod 600`
- [ ] `DEV_ALLOW_UNAUTH` is absent; compose sets `NODE_ENV=production`
- [ ] `CORS_ORIGINS` contains only `https://erp.yourdomain.com`
- [ ] `seed-users.js` was never run on production — no `@aurum.test` users in Supabase → Authentication
- [ ] Public sign-ups are disabled in Supabase
- [ ] Cloud Firewall allows only 22, 80, 443
- [ ] SSH is key-only; root login disabled once `deploy` works (`PermitRootLogin no` in `/etc/ssh/sshd_config`, then `sudo systemctl restart ssh`)
- [ ] Space file listing is Restricted; Spaces key is scoped to the one bucket
- [ ] Resend domain verified (SPF + DKIM)
- [ ] Any key that was ever pasted into chat, email or a commit has been rotated

Known items in the code to fix before real users rely on it:

- The login screen (`js/auth.js`, the "Test logins" block) always displays the demo emails and password. Harmless if those users do not exist, but remove it for production.
- Invited users cannot set their own password (see section 10).

## 16. Alternative: DigitalOcean App Platform

App Platform builds from GitHub and manages TLS and deploys for you, at the cost of less control. This path has **not been tested** with this repo, and the `.do/app.yaml` mentioned in `backend/README.md` does not exist — set it up through the UI:

1. **Create → Apps → GitHub** → pick the repo and `main`.
2. Component **`api`** (the name matters): type Web Service, Dockerfile `backend/Dockerfile`, source directory `backend`, HTTP port 8080, health check path `/health`. Add every variable from section 7 as an environment variable, marking keys as **Encrypted**. Remove its public HTTP route so it is internal only.
3. Component **`web`**: type Web Service, Dockerfile `Dockerfile` at the repo root, HTTP port 80, route `/`.
4. Add the domain under **Settings → Domains**, then set `CORS_ORIGINS`, the Supabase Site URL and the Spaces CORS origin to it.

`web`'s nginx config proxies to the hostname `api` on port 8080, which is how App Platform addresses an internal component of that name. Do not deploy the repo root as a Static Site instead: it would publish `backend/` source and the SQL files.

Differences from the Droplet setup: no persistent disk (the local-upload fallback is lost on every deploy, so the Space must exist), and each component is billed separately.

## 17. Troubleshooting

| Problem | Cause / fix |
|---|---|
| `aurum-api` restarts in a loop | Missing env var — `docker compose logs api` prints `[config] Missing required env var: …` |
| `aurum-web` never starts | It waits for `api` to be healthy; fix `api` first |
| 502 Bad Gateway from Caddy | Containers are down — `docker compose ps` |
| Caddy cannot get a certificate | DNS not pointing at the Droplet yet, or 80/443 closed in the Cloud Firewall |
| Sample data and no login screen | Frontend is in demo mode because the API is unreachable (see section 11) |
| "Invalid login credentials" | User not confirmed or wrong password — check Supabase → Authentication → Users |
| Signed in but 401s / empty screens | Profile row missing or SQL files not run; confirm `select * from public.profiles` has your row with `role_id = 'owner'` |
| CORS error in the console | `CORS_ORIGINS` must match the origin exactly: scheme + host, no trailing slash |
| Large upload fails in the browser, small ones work | Spaces CORS rule missing or wrong origin (4.4) |
| Upload over 25 MB fails | Raise `MAX_UPLOAD_BYTES` and `client_max_body_size` in `docker/nginx/default.conf`, then rebuild |
| Upload rejected with 415 | File type not in the allow-list in `backend/src/spaces.js` |
| Emails not arriving | Resend domain unverified or `EMAIL_FROM` on a different domain; see Resend → Logs. The app keeps working — email is best-effort |
| Build killed / out of memory | 1 GB Droplet without swap (section 5), or resize the Droplet |
| Disk full | `docker system prune -af` and check the log limits from section 5 |
