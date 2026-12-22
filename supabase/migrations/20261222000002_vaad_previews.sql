-- /vaad by secret link: a building's data for somebody who has no account.
-- Read only, expires, and is cancelled by deleting the row. Only the code's hash is stored.
-- Changes made on the page stay in that page's memory; nothing here can be written from the app.
create table public.vaad_previews (
  token_hash text primary key check (char_length(token_hash) = 64),
  data jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.vaad_previews enable row level security;
revoke all on public.vaad_previews from public, anon, authenticated;

create or replace function public.vaad_preview(p_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select p.data from public.vaad_previews p
   where char_length(p_token) between 32 and 100
     and p.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and p.expires_at > now()
$$;
revoke all on function public.vaad_preview(text) from public;
grant execute on function public.vaad_preview(text) to anon, authenticated;
