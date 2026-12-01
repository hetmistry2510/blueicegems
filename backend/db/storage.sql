-- =============================================================
-- Supabase Storage bucket for Blueice Gems file uploads
-- Run in Supabase → SQL Editor (once), OR create the bucket in
-- Dashboard → Storage → New bucket → name: aurum-files → Public
-- =============================================================

insert into storage.buckets (id, name, public, file_size_limit)
values ('aurum-files', 'aurum-files', true, 26214400)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit;

-- Allow public read of objects (catalog images, etc.)
drop policy if exists "Public read aurum-files" on storage.objects;
create policy "Public read aurum-files"
  on storage.objects for select
  using (bucket_id = 'aurum-files');

-- Backend uses the service role key, which bypasses RLS for upload/delete.
-- These policies help if you ever upload with the anon key from the browser.
drop policy if exists "Auth upload aurum-files" on storage.objects;
create policy "Auth upload aurum-files"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'aurum-files');

drop policy if exists "Auth update aurum-files" on storage.objects;
create policy "Auth update aurum-files"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'aurum-files');
