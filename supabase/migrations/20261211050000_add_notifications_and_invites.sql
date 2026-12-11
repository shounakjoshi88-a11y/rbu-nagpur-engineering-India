-- Notifications (owner alerts on submissions, submitter alerts on decisions)
-- and invite-token account provisioning (owner creates admins without a
-- service-role key: the invitee signs up, then presents the token).

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  subject_type text,
  subject_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_user_unread_idx
  on public.notifications (user_id, is_read, created_at desc);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  full_name text,
  role public.user_role not null check (role in ('admin', 'owner')),
  token_hash text not null unique,
  created_by uuid references public.profiles (id) on delete set null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index invites_pending_email_unique
  on public.invites (lower(email)) where accepted_at is null;

alter table public.notifications enable row level security;
alter table public.invites enable row level security;

grant select, insert, update on public.notifications to authenticated;
grant select, insert, update, delete on public.invites to authenticated;

create policy notifications_select_own on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_update_own on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_insert on public.notifications for insert to authenticated
  with check (
    user_id = auth.uid()
    or public.current_user_role() = 'owner'
    or exists (select 1 from public.profiles p where p.id = user_id and p.role = 'owner')
  );

create policy invites_select_owner on public.invites for select to authenticated
  using (public.current_user_role() = 'owner');
create policy invites_insert_owner on public.invites for insert to authenticated
  with check (public.current_user_role() = 'owner');
create policy invites_update_owner on public.invites for update to authenticated
  using (public.current_user_role() = 'owner')
  with check (public.current_user_role() = 'owner');
create policy invites_delete_owner on public.invites for delete to authenticated
  using (public.current_user_role() = 'owner');

-- Invite acceptance: security-definer so the invitee can consume the invite
-- and take its role without owner rights. The role-change guard below also
-- permits the update when a matching accepted invite exists.
create or replace function public.guard_role_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.role <> old.role and auth.uid() is not null
     and coalesce(public.current_user_role(), 'user') <> 'owner'
     and not exists (
       select 1 from public.invites i
       where i.accepted_by = auth.uid()
         and i.accepted_at is not null
         and i.role = new.role
     ) then
    raise exception 'Only the owner can change roles';
  end if;
  return new;
end;
$$;

create function public.accept_invite(p_token_hash text)
returns public.invites
language plpgsql security definer set search_path = ''
as $$
declare
  inv public.invites;
  caller_email text;
begin
  select email into caller_email from public.profiles where id = auth.uid();
  if caller_email is null then
    raise exception 'Profile not found';
  end if;
  select * into inv from public.invites
    where token_hash = p_token_hash
      and accepted_at is null
      and expires_at > now()
      and lower(email) = lower(caller_email);
  if inv.id is null then
    raise exception 'Invalid or expired invite';
  end if;
  update public.invites
    set accepted_at = now(), accepted_by = auth.uid()
    where id = inv.id
    returning * into inv;
  update public.profiles
    set role = inv.role,
        full_name = coalesce(inv.full_name, full_name)
    where id = auth.uid();
  return inv;
end;
$$;

grant execute on function public.accept_invite(text) to authenticated;
