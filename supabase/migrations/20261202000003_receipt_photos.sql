-- Original receipt photos. Private bucket, one folder per family:
-- receipt-photos/<family_id>/<receipt_id>.jpg
-- Reading follows the finance view permission, writing the finance edit one.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipt-photos', 'receipt-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create or replace function nestly_private.receipt_photo_access(p_name text)
returns text
language sql
stable security definer
set search_path = ''
as $$
  select case
    when split_part(p_name, '/', 1) ~ '^[0-9a-fA-F-]{36}$'
      then nestly_private.nestly_access(split_part(p_name, '/', 1)::uuid, 'nestly-receipts')
    else 'none'
  end
$$;

grant execute on function nestly_private.receipt_photo_access(text) to authenticated;

create policy "receipt photos read" on storage.objects for select to authenticated
  using (bucket_id = 'receipt-photos' and nestly_private.receipt_photo_access(name) in ('view', 'edit'));

create policy "receipt photos insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipt-photos' and nestly_private.receipt_photo_access(name) = 'edit');

create policy "receipt photos update" on storage.objects for update to authenticated
  using (bucket_id = 'receipt-photos' and nestly_private.receipt_photo_access(name) = 'edit');

create policy "receipt photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'receipt-photos' and nestly_private.receipt_photo_access(name) = 'edit');
