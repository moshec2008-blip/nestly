-- A further choice for the committee: neighbours see each apartment's name and balance too (share.overview = "names").
do $do$
declare
  src text := pg_get_functiondef('nestly_private.vaad_summary(uuid)'::regprocedure);
  a text[] := array[
    $q$case when share->>'overview' = 'apartments' then$q$, $q$case when share->>'overview' in ('apartments', 'names') then$q$,
    $q$when now > 0.5 then 'open' else 'paid' end)) filter$q$, $q$when now > 0.5 then 'open' else 'paid' end)
          || case when share->>'overview' = 'names' then jsonb_build_object('name', data->>'name', 'amount', now) else '{}' end) filter$q$];
begin
  for i in 1..2 loop
    if (length(src) - length(replace(src, a[2*i-1], ''))) <> length(a[2*i-1]) then raise exception 'vaad_summary is not as expected (%)', i; end if;
    src := replace(src, a[2*i-1], a[2*i]);
  end loop;
  execute src;
end $do$;
