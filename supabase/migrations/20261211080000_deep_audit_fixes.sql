-- Deep-audit fixes (from 6-agent review, 2026-12-11):
-- 1. guard_role_change: remove permanent invite exception; only a
--    transaction-local GUC set inside accept_invite may grant the role.
-- 2. accept_invite: atomic claim (UPDATE ... WHERE accepted_at IS NULL),
--    email bound to auth.users email, sets the GUC before the role update.
-- 3. guard_profile_email: email/id immutable via client writes.
-- 4. guard_status_change: non-owners cannot edit published/approved rows
--    at all, nor pending content (must revert to draft); created_by frozen.
-- 5. audit_force_email: actor_email always derived from profiles.
-- 6. Policy tightening: profiles_select (self + owners + owner viewers),
--    juniors_select_staff (owner or creator), approvals insert must be
--    own pending submission, content inserts must set created_by = caller.
-- 7. notifications.type allowlist check.
-- 8. Image URL shape CHECKs pinning to our storage bucket (or legacy
--    relative /media/ paths).
-- 9. Least-privilege table grants (revoke ALL then grant per policy).

create or replace function public.guard_role_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.role <> old.role and auth.uid() is not null
     and coalesce(public.current_user_role(), 'user') <> 'owner' then
    if coalesce(current_setting('app.invite_grant', true), '') = auth.uid()::text then
      return new;
    end if;
    raise exception 'Only the owner can change roles';
  end if;
  return new;
end;
$$;

create or replace function public.accept_invite(p_token_hash text)
returns public.invites
language plpgsql security definer set search_path = ''
as $$
declare
  inv public.invites;
  caller_email text;
begin
  select email into caller_email from auth.users where id = auth.uid();
  if caller_email is null then
    raise exception 'User not found';
  end if;
  update public.invites
    set accepted_at = now(), accepted_by = auth.uid()
    where token_hash = p_token_hash
      and accepted_at is null
      and expires_at > now()
      and lower(email) = lower(caller_email)
    returning * into inv;
  if inv.id is null then
    raise exception 'Invalid or expired invite';
  end if;
  perform set_config('app.invite_grant', auth.uid()::text, true);
  update public.profiles
    set role = inv.role,
        full_name = coalesce(inv.full_name, full_name)
    where id = auth.uid();
  return inv;
end;
$$;

create function public.guard_profile_email()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.email is distinct from old.email then
    raise exception 'Profile email is managed by authentication and cannot be changed here';
  end if;
  if new.id is distinct from old.id then
    raise exception 'Profile id cannot be changed';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_email before update on public.profiles
  for each row execute function public.guard_profile_email();

create or replace function public.guard_status_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  newj jsonb;
  oldj jsonb;
  content_changed boolean;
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
  if new.created_by is distinct from old.created_by then
    raise exception 'created_by cannot be changed';
  end if;
  newj := to_jsonb(new) - 'updated_at';
  oldj := to_jsonb(old) - 'updated_at';
  content_changed := (newj - 'status') is distinct from (oldj - 'status');
  if old.status in ('published', 'approved') and (newj is distinct from oldj) then
    raise exception 'Published content can only be edited by the owner';
  end if;
  if old.status = 'pending' and content_changed and new.status <> 'draft' then
    raise exception 'Pending content is frozen; revert to draft to edit';
  end if;
  if new.status is distinct from old.status and new.status in ('published', 'approved', 'rejected') then
    raise exception 'Only the owner can publish, approve or reject content';
  end if;
  return new;
end;
$$;

create function public.audit_force_email()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  select email into new.actor_email from public.profiles where id = new.actor_id;
  return new;
end;
$$;

create trigger audit_logs_force_actor_email before insert on public.audit_logs
  for each row execute function public.audit_force_email();

drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or role = 'owner' or public.current_user_role() = 'owner');

drop policy juniors_select_staff on public.juniors;
create policy juniors_select_staff on public.juniors for select to authenticated
  using (public.current_user_role() = 'owner' or created_by = auth.uid());

drop policy approvals_write_staff on public.approvals;
create policy approvals_write_staff on public.approvals for insert to authenticated
  with check (
    public.current_user_role() in ('owner', 'admin')
    and submitted_by = auth.uid()
    and decision = 'pending'
    and reviewer_id is null
  );

drop policy notifications_insert on public.notifications;
create policy notifications_insert on public.notifications for insert to authenticated
  with check (
    public.current_user_role() in ('admin', 'owner')
    or user_id = auth.uid()
  );

drop policy events_write_staff on public.events;
create policy events_write_staff on public.events for insert to authenticated
  with check (public.current_user_role() in ('owner', 'admin') and created_by = auth.uid());
drop policy posts_write_staff on public.posts;
create policy posts_write_staff on public.posts for insert to authenticated
  with check (public.current_user_role() in ('owner', 'admin') and created_by = auth.uid());
drop policy team_members_write_staff on public.team_members;
create policy team_members_write_staff on public.team_members for insert to authenticated
  with check (public.current_user_role() in ('owner', 'admin') and created_by = auth.uid());
drop policy juniors_write_staff on public.juniors;
create policy juniors_write_staff on public.juniors for insert to authenticated
  with check (public.current_user_role() in ('owner', 'admin') and created_by = auth.uid());

alter table public.notifications
  add constraint notifications_type_check
  check (type in ('approval.requested', 'approval.decided', 'role.updated', 'user.joined'));

alter table public.events add constraint events_image_url_shape check (
  image_url is null
  or image_url like 'https://oyqaczokmcryycxbwjia.supabase.co/storage/v1/object/public/content-images/%'
  or image_url like '/media/%'
);
alter table public.events add constraint events_image_thumb_url_shape check (
  image_thumb_url is null
  or image_thumb_url like 'https://oyqaczokmcryycxbwjia.supabase.co/storage/v1/object/public/content-images/%'
  or image_thumb_url like '/media/%'
);
alter table public.posts add constraint posts_image_url_shape check (
  image_url is null
  or image_url like 'https://oyqaczokmcryycxbwjia.supabase.co/storage/v1/object/public/content-images/%'
  or image_url like '/media/%'
);
alter table public.posts add constraint posts_image_thumb_url_shape check (
  image_thumb_url is null
  or image_thumb_url like 'https://oyqaczokmcryycxbwjia.supabase.co/storage/v1/object/public/content-images/%'
  or image_thumb_url like '/media/%'
);
alter table public.team_members add constraint team_members_photo_url_shape check (
  photo_url is null
  or photo_url like 'https://oyqaczokmcryycxbwjia.supabase.co/storage/v1/object/public/content-images/%'
  or photo_url like '/media/%'
);
alter table public.team_members add constraint team_members_photo_thumb_url_shape check (
  photo_thumb_url is null
  or photo_thumb_url like 'https://oyqaczokmcryycxbwjia.supabase.co/storage/v1/object/public/content-images/%'
  or photo_thumb_url like '/media/%'
);

revoke all on all tables in schema public from anon, authenticated;
grant select on public.events, public.posts, public.team_members to anon;
grant select on public.profiles, public.events, public.posts, public.team_members,
  public.juniors, public.approvals, public.audit_logs, public.notifications, public.invites
  to authenticated;
grant insert on public.events, public.posts, public.team_members, public.juniors,
  public.approvals, public.audit_logs, public.notifications, public.invites
  to authenticated;
grant update on public.profiles, public.events, public.posts, public.team_members,
  public.juniors, public.approvals, public.notifications, public.invites
  to authenticated;
grant delete on public.events, public.posts, public.team_members, public.juniors, public.invites
  to authenticated;

revoke execute on function public.guard_profile_email() from public, anon, authenticated;
revoke execute on function public.audit_force_email() from public, anon, authenticated;

-- Withdrawal of a pending submission (used when staff revert pending -> draft).
create function public.cancel_pending_approval(p_subject_type text, p_subject_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.approvals
    where subject_type = p_subject_type
      and subject_id = p_subject_id
      and decision = 'pending'
      and submitted_by = auth.uid();
end;
$$;
revoke execute on function public.cancel_pending_approval(text, uuid) from public, anon;
grant execute on function public.cancel_pending_approval(text, uuid) to authenticated;
