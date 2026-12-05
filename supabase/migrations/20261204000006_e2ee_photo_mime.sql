-- Encrypted receipt photos are opaque bytes ('<path>.enc').
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/octet-stream']
 where id = 'receipt-photos';
