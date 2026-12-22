-- An apartment made of two: the other number goes with it to the drawing that neighbours see.
do $do$
declare
  src text := pg_get_functiondef('nestly_private.vaad_summary(uuid)'::regprocedure);
  a text := $q$|| case when share->>'overview' = 'names' then$q$;
  b text := $q$|| jsonb_strip_nulls(jsonb_build_object('joined', nullif(data->>'joined', '')))
          || case when share->>'overview' = 'names' then$q$;
begin
  if (length(src) - length(replace(src, a, ''))) <> length(a) then raise exception 'vaad_summary is not as expected'; end if;
  execute replace(src, a, b);
end $do$;
