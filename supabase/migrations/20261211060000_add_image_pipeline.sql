-- Image pipeline: thumbnail columns + public-read storage bucket.
-- Originals are compressed in the browser (resize + WebP) before upload;
-- the bucket is public-read, staff-only writes via profiles role check.

alter table public.events add column if not exists image_thumb_url text;
alter table public.posts add column if not exists image_thumb_url text;
alter table public.team_members add column if not exists photo_thumb_url text;

insert into storage.buckets (id, name, public)
values ('content-images', 'content-images', true)
on conflict (id) do nothing;

create policy content_images_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'content-images');
create policy content_images_insert_staff on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'content-images'
    and exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'owner'))
  );
create policy content_images_update_staff on storage.objects
  for update to authenticated
  using (
    bucket_id = 'content-images'
    and exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'owner'))
  )
  with check (
    bucket_id = 'content-images'
    and exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'owner'))
  );
create policy content_images_delete_owner on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'content-images'
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'owner')
  );
