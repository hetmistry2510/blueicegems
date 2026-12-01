# Deployment

Production hosting is on **Vercel** (not DigitalOcean).

Follow **[DEPLOY.md](DEPLOY.md)** end to end:

1. Run `backend/db/storage.sql` in Supabase (creates `aurum-files` bucket).
2. Import the GitHub repo in Vercel.
3. Set env vars from `.env.example`.
4. Deploy and open `/health`.
