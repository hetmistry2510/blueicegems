-- Phone push notifications. Run once in the Supabase SQL editor.
-- Safe to run again.

alter table public.notifications add column if not exists title text;

create table if not exists public.push_devices (
  token       text primary key,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  platform    text not null default 'android' check (platform in ('android','ios','web')),
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);
create index if not exists push_devices_user_idx on public.push_devices(user_id);

-- Only the API (service role) reads or writes device tokens.
alter table public.push_devices enable row level security;
