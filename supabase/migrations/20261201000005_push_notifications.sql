-- Phone notifications (web push). VAPID keys and the cron secret are stored
-- in app_secrets (service role only) and are NOT part of this file.
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists public.app_secrets (
  name text primary key,
  value text not null
);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  prefs jsonb not null default '{"appointments": true, "morning": true, "receipts": true}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_family_idx on public.push_subscriptions (family_id);
alter table public.push_subscriptions enable row level security;

create policy "own devices: read" on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());
create policy "own devices: add" on public.push_subscriptions
  for insert to authenticated
  with check (user_id = auth.uid() and nestly_private.nestly_is_member(family_id));
create policy "own devices: change" on public.push_subscriptions
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own devices: remove" on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid());

create table if not exists public.notification_log (
  key text primary key,
  sent_at timestamptz not null default now()
);
alter table public.notification_log enable row level security;
revoke all on public.notification_log from anon, authenticated;

-- Every 5 minutes (scheduled with cron.schedule):
-- select net.http_post(
--   url := '<project>/functions/v1/send-reminders',
--   headers := jsonb_build_object('Content-Type','application/json',
--     'x-cron-secret', (select value from public.app_secrets where name = 'cron_secret')),
--   body := '{}'::jsonb);
