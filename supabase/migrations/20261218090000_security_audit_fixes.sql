-- Security audit fixes (2026-12-18):
-- 1. Remove Supabase default anon grants from device_tokens. The table was
--    created after the earlier per-table revoke and inherited ALL for anon.
-- 2. Strip TRUNCATE / REFERENCES / TRIGGER from anon and authenticated on all
--    public tables. RLS does not cover TRUNCATE.
-- 3. Change default privileges for future objects created by postgres in
--    public so new tables/sequences/functions are not auto-granted to anon or
--    authenticated. Each migration must grant only what its policies need.
-- 4. Tighten juniors UPDATE RLS to owner or creator. Previously any admin
--    could update another admin's candidate row through PostgREST, even
--    though SELECT was already scoped to owner/creator.
-- 5. Restrict audit inserts to staff actors (owner/admin) acting as self.
-- 6. Restrict notification inserts: admin may notify owners or self, owner
--    may notify anyone, regular users may notify only themselves.
-- 7. Revoke public execute on the non-definer helper is_allowed_email; it is
--    only called from security-definer functions and triggers.

begin;

-- 1. device_tokens had anon=ALL from default privileges.
revoke all on table public.device_tokens from anon;
revoke truncate, references, trigger on table public.device_tokens from authenticated;

-- 2. Remove unsafe table privileges across the public schema.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

-- 3. Least-privilege defaults for future objects owned by postgres.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated;

-- 4. Candidate rows: admins can update only rows they created.
drop policy juniors_update_staff on public.juniors;
create policy juniors_update_staff on public.juniors for update to authenticated
  using (public.current_user_role() = 'owner' or created_by = auth.uid())
  with check (public.current_user_role() = 'owner' or created_by = auth.uid());

-- 5. Audit log writes are limited to staff acting as themselves.
drop policy audit_insert_own on public.audit_logs;
create policy audit_insert_own on public.audit_logs for insert to authenticated
  with check (
    actor_id = auth.uid()
    and public.current_user_role() in ('owner', 'admin')
  );

-- 6. Notification recipients: admins target owners or themselves; owners may
--    target any allowed user; every user may target themselves.
drop policy notifications_insert on public.notifications;
create policy notifications_insert on public.notifications for insert to authenticated
  with check (
    user_id = auth.uid()
    or public.current_user_role() = 'owner'
    or (
      public.current_user_role() = 'admin'
      and exists (
        select 1 from public.profiles p
        where p.id = user_id and p.role = 'owner'
      )
    )
  );

-- 7. Helper is not part of the client RPC surface.
revoke all on function public.is_allowed_email(text) from public, anon, authenticated;

commit;
