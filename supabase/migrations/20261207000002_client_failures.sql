-- Where scans fail in the field: stage, how long it took, what kind of error. Nothing else —
-- no receipt content, no user, no family. Signed-in apps may add a row; nobody can read them
-- through the API (the admin looks with SQL).
create table if not exists public.client_failures (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  area text not null check (area in ('scan')),
  stage text not null check (stage in ('send', 'read', 'photo', 'sync')),
  ms integer not null check (ms >= 0 and ms < 3600000),
  kind text not null check (kind ~ '^[a-z0-9-]{1,40}$')
);
alter table public.client_failures enable row level security;
drop policy if exists "signed-in apps report a failure" on public.client_failures;
create policy "signed-in apps report a failure" on public.client_failures
  for insert to authenticated with check (true);
grant insert on public.client_failures to authenticated;
