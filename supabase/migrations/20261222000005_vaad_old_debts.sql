-- The debt from before the records stands apart from the months, as in the app (coverage in model.ts):
-- a payment marked "old" goes to it, the others cover the months first. Only this month's sum is affected.
do $do$
declare
  src text := pg_get_functiondef('nestly_private.vaad_summary(uuid)'::regprocedure);
  a text[] := array[
    $q$as paid
        from public.vaad_records r$q$, $q$as paid,
             greatest(0, coalesce((r.data->>'opening')::numeric, 0)) as old,
             coalesce((select sum((p.data->>'amount')::numeric) from public.vaad_records p
                        where p.building_id = p_id and p.kind = 'payment' and not p.deleted and p.data->>'account' = r.id and p.data->>'old' = 'true'), 0) as paid_old
        from public.vaad_records r$q$,
    $q$select data, current, nestly$q$, $q$select data, current, old - least(old, paid_old) as old_left, nestly$q$,
    $q$least(fee, greatest(0, now))$q$, $q$least(fee, greatest(0, now - old_left))$q$];
begin
  for i in 1..3 loop
    if (length(src) - length(replace(src, a[2*i-1], ''))) <> length(a[2*i-1]) then raise exception 'vaad_summary is not as expected (%)', i; end if;
    src := replace(src, a[2*i-1], a[2*i]);
  end loop;
  execute src;
end $do$;
