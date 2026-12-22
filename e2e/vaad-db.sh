#!/bin/bash
# A throwaway local Postgres with only /216's tables, for src/lib/vaad/sql.test.ts and e2e/vaad-live.js.
#   . e2e/vaad-db.sh ; npx vitest run src/lib/vaad/sql.test.ts        (stop: bash e2e/vaad-db.sh stop)
D=/tmp/vaad-pg; B=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
if [ "$1" = stop ]; then su postgres -c "$B/pg_ctl -D $D/d -m fast stop" >/dev/null; exit; fi
export VAAD_DB="host=$D port=5498 user=postgres dbname=vaad"
[ -d $D ] || { mkdir $D; chown postgres $D; su postgres -c "$B/initdb -D $D/d" >/dev/null; }
su postgres -c "$B/pg_ctl -D $D/d status" >/dev/null || su postgres -c "$B/pg_ctl -D $D/d -o '-p 5498 -k $D -c listen_addresses=' -l $D/log -w start" >/dev/null
psql -q "host=$D port=5498 user=postgres dbname=postgres" -c 'drop database if exists vaad with (force)' -c 'create database vaad' 2>/dev/null
psql -q -v ON_ERROR_STOP=1 "$VAAD_DB" <<'S'
do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; create role authenticated; end if; end $$;
-- Supabase hands every new table and function to these roles; the migration has to take that back.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
S
for M in 03_vaad_links 04_vaad_phones 05_vaad_old_debts 06_vaad_names 07_vaad_joined; do psql -q -v ON_ERROR_STOP=1 "$VAAD_DB" -f "$(dirname "${BASH_SOURCE[0]}")/../supabase/migrations/202612220000$M.sql"; done
