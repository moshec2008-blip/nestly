-- Move RLS helper functions out of the exposed API schema.
create schema if not exists nestly_private;
revoke all on schema nestly_private from public, anon;
grant usage on schema nestly_private to authenticated;
alter function public.nestly_my_membership(uuid) set schema nestly_private;
alter function public.nestly_is_member(uuid) set schema nestly_private;
alter function public.nestly_is_owner(uuid) set schema nestly_private;
alter function public.nestly_access(uuid, text) set schema nestly_private;
alter function public.nestly_key_module(text) set schema nestly_private;
-- (function bodies re-created to reference nestly_private; see project history)
revoke all on all functions in schema nestly_private from public, anon;
grant execute on all functions in schema nestly_private to authenticated;
