-- Adds public-facing team_members and authenticated write policies.
-- Writes are role-scoped in RLS (admin/owner), deletes owner-only,
-- role changes still guarded by profiles_guard_role trigger.
-- The Fastify API forwards the signed-in user's JWT, so no service-role key is needed.

create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  role_title text not null,
  year text,
  branch text,
  photo_url text,
  email text,
  linkedin_url text,
  instagram_url text,
  sort_order int not null default 0,
  status public.content_status not null default 'draft',
  created_by uuid references public.profiles (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index team_members_status_sort_idx on public.team_members (status, sort_order);

create trigger team_members_set_updated_at before update on public.team_members
  for each row execute function public.set_updated_at();

alter table public.team_members enable row level security;

create policy team_members_select_published on public.team_members for select to anon, authenticated
  using (status = 'published');
create policy team_members_select_staff on public.team_members for select to authenticated
  using (public.current_user_role() in ('owner', 'admin'));

grant select on public.team_members to anon, authenticated;
grant insert, update on public.profiles, public.events, public.posts,
  public.juniors, public.approvals, public.team_members to authenticated;
grant insert on public.audit_logs to authenticated;
grant delete on public.events, public.posts, public.team_members, public.juniors to authenticated;

create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.current_user_role() = 'owner')
  with check (id = auth.uid() or public.current_user_role() = 'owner');

create policy events_write_staff on public.events for insert to authenticated
  with check (public.current_user_role() in ('owner', 'admin'));
create policy events_update_staff on public.events for update to authenticated
  using (public.current_user_role() in ('owner', 'admin'))
  with check (public.current_user_role() in ('owner', 'admin'));
create policy events_delete_owner on public.events for delete to authenticated
  using (public.current_user_role() = 'owner');

create policy posts_write_staff on public.posts for insert to authenticated
  with check (public.current_user_role() in ('owner', 'admin'));
create policy posts_update_staff on public.posts for update to authenticated
  using (public.current_user_role() in ('owner', 'admin'))
  with check (public.current_user_role() in ('owner', 'admin'));
create policy posts_delete_owner on public.posts for delete to authenticated
  using (public.current_user_role() = 'owner');

create policy team_members_write_staff on public.team_members for insert to authenticated
  with check (public.current_user_role() in ('owner', 'admin'));
create policy team_members_update_staff on public.team_members for update to authenticated
  using (public.current_user_role() in ('owner', 'admin'))
  with check (public.current_user_role() in ('owner', 'admin'));
create policy team_members_delete_owner on public.team_members for delete to authenticated
  using (public.current_user_role() = 'owner');

create policy juniors_write_staff on public.juniors for insert to authenticated
  with check (public.current_user_role() in ('owner', 'admin'));
create policy juniors_update_staff on public.juniors for update to authenticated
  using (public.current_user_role() in ('owner', 'admin'))
  with check (public.current_user_role() in ('owner', 'admin'));
create policy juniors_delete_owner on public.juniors for delete to authenticated
  using (public.current_user_role() = 'owner');

create policy approvals_write_staff on public.approvals for insert to authenticated
  with check (public.current_user_role() in ('owner', 'admin'));
create policy approvals_update_owner on public.approvals for update to authenticated
  using (public.current_user_role() = 'owner')
  with check (public.current_user_role() = 'owner');

create policy audit_insert_own on public.audit_logs for insert to authenticated
  with check (actor_id = auth.uid());
