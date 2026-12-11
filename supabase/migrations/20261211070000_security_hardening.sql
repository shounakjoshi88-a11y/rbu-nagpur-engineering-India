-- Security hardening (2026-12-11 audit):
-- 1. DB-level status guard so staff cannot bypass owner approval via
--    direct PostgREST writes (RLS alone cannot restrict columns).
-- 2. Notifications insert restricted to admin/owner actors (or self),
--    preventing random signed-up users from spamming owners.
-- 3. Storage bucket: 5 MB limit, image MIME allowlist, folder-ownership
--    policies (users can only write under their own <uid>/ prefix).
-- 4. Function EXECUTE revokes per Supabase security advisors
--    (trigger functions need no EXECUTE; accept_invite/current_user_role
--    restricted to authenticated where intended).

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create function public.guard_status_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if coalesce(public.current_user_role(), 'user') = 'owner' then
    return new;
  end if;
  if TG_OP = 'INSERT' then
    if new.status not in ('draft', 'pending') then
      raise exception 'Only the owner can create published content';
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    if old.status in ('published', 'approved') then
      raise exception 'Published content can only be changed by the owner';
    end if;
    if new.status in ('published', 'approved', 'rejected') then
      raise exception 'Only the owner can publish, approve or reject content';
    end if;
  end if;
  return new;
end;
$$;

create trigger events_guard_status before insert or update on public.events
  for each row execute function public.guard_status_change();
create trigger posts_guard_status before insert or update on public.posts
  for each row execute function public.guard_status_change();
create trigger team_members_guard_status before insert or update on public.team_members
  for each row execute function public.guard_status_change();
create trigger juniors_guard_status before insert or update on public.juniors
  for each row execute function public.guard_status_change();

drop policy notifications_insert on public.notifications;
create policy notifications_insert on public.notifications for insert to authenticated
  with check (
    public.current_user_role() in ('admin', 'owner')
    or user_id = auth.uid()
  );

update storage.buckets
  set file_size_limit = 5242880,
      allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png']
  where id = 'content-images';

drop policy content_images_insert_staff on storage.objects;
drop policy content_images_update_staff on storage.objects;
drop policy content_images_delete_owner on storage.objects;

create policy content_images_insert_staff on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'content-images'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'owner'))
  );
create policy content_images_update_staff on storage.objects
  for update to authenticated
  using (
    bucket_id = 'content-images'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'owner'))
  )
  with check (
    bucket_id = 'content-images'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'owner'))
  );
create policy content_images_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'content-images'
    and (
      exists (select 1 from public.profiles where id = auth.uid() and role = 'owner')
      or (
        (storage.foldername(name))[1] = auth.uid()::text
        and exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'owner'))
      )
    )
  );

revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.guard_role_change() from public, anon, authenticated;
revoke execute on function public.guard_status_change() from public, anon, authenticated;
revoke execute on function public.current_user_role() from public, anon;
grant execute on function public.current_user_role() to authenticated;
revoke execute on function public.accept_invite(text) from public, anon;
