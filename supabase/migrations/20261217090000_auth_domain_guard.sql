-- Google OAuth domain guard (2026-12-17)
--
-- Only institutional @rbunagpur.in Google accounts may use EI Admin.
-- Enforced in the database so it protects everything, not just the UI:
--   1. is_allowed_email(): strict single-domain check.
--   2. Trigger on auth.users: rejects new accounts from any other domain and
--      blocks changing an account's email to an outside address.
--   3. bans table + is_allowed_user(): banned accounts lose every RLS path
--      and every API request until unbanned or expired.
--   4. current_user_role()/is_owner(): role helpers only work for allowed,
--      unbanned accounts, so every existing role-based RLS policy is gated too.
--   5. Restrictive "allowed users only" policies on all app tables and
--      storage.objects for authenticated callers.
--   6. Invites are restricted to @rbunagpur.in and accept_invite re-checks
--      eligibility.
--   7. owner_emails bootstraps the owner's RBU account on first Google login;
--      non-institutional legacy owner roles are demoted.

begin;

create or replace function public.is_allowed_email(p_email text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(trim(coalesce(p_email, ''))) ~ '^[^@[:space:]]+@rbunagpur\.in$';
$$;

-- ---------------------------------------------------------------------------
-- Bans and owner bootstrap
-- ---------------------------------------------------------------------------

create table if not exists public.bans (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 1000),
  banned_by uuid references auth.users(id) on delete set null,
  active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.bans enable row level security;
revoke all on table public.bans from anon, authenticated;

create table if not exists public.owner_emails (
  email text primary key check (email = lower(email) and email ~ '^[^@[:space:]]+@rbunagpur\.in$'),
  created_at timestamptz not null default now()
);
alter table public.owner_emails enable row level security;
revoke all on table public.owner_emails from anon, authenticated;

insert into public.owner_emails (email)
values ('25joshiss_1@rbunagpur.in')
on conflict (email) do nothing;

-- ---------------------------------------------------------------------------
-- Auth provisioning
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(new.email, '')));
  v_role public.user_role := 'user';
begin
  if exists (select 1 from public.owner_emails where email = v_email) then
    v_role := 'owner';
  end if;

  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    v_email,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', ''),
      split_part(v_email, '@', 1)
    ),
    v_role
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function public.guard_auth_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not public.is_allowed_email(new.email) then
      raise exception 'Access is limited to @rbunagpur.in accounts' using errcode = '42501';
    end if;
  elsif new.email is distinct from old.email and not public.is_allowed_email(new.email) then
    raise exception 'Access is limited to @rbunagpur.in accounts' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_auth_user_email() from public, anon, authenticated;
drop trigger if exists on_auth_user_email_guard on auth.users;
create trigger on_auth_user_email_guard
  before insert or update on auth.users
  for each row execute function public.guard_auth_user_email();

-- The old Gmail owner is no longer eligible under the strict domain rule.
update public.profiles
set role = 'user'
where role = 'owner' and not public.is_allowed_email(email);

-- If the institutional owner already has an auth account, promote it now;
-- otherwise handle_new_user() promotes it on first Google sign-in.
insert into public.profiles (id, email, full_name, role)
select
  u.id,
  lower(trim(u.email)),
  coalesce(
    nullif(u.raw_user_meta_data ->> 'full_name', ''),
    nullif(u.raw_user_meta_data ->> 'name', ''),
    split_part(lower(trim(u.email)), '@', 1)
  ),
  'owner'
from auth.users u
join public.owner_emails oe on oe.email = lower(trim(u.email))
on conflict (id) do update set role = 'owner';

-- ---------------------------------------------------------------------------
-- Eligibility helpers (all used by RLS, storage policies and the API)
-- ---------------------------------------------------------------------------

create or replace function public.is_allowed_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
      select 1 from auth.users u
      where u.id = auth.uid() and public.is_allowed_email(u.email)
    )
    and not exists (
      select 1 from public.bans b
      where b.user_id = auth.uid()
        and b.active
        and (b.expires_at is null or b.expires_at > now())
    );
$$;
revoke all on function public.is_allowed_user() from public, anon;
grant execute on function public.is_allowed_user() to authenticated;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'owner'
      and public.is_allowed_user()
  );
$$;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
    and public.is_allowed_user()
  limit 1;
$$;
revoke all on function public.current_user_role() from public, anon;
grant execute on function public.current_user_role() to authenticated;

create or replace function public.api_identity()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.uid,
    'email', coalesce(lower(u.email), ''),
    'role', coalesce(p.role::text, ''),
    'allowed', coalesce(public.is_allowed_email(u.email), false),
    'banned', coalesce(b.active and (b.expires_at is null or b.expires_at > now()), false),
    'banned_reason', case
      when b.active and (b.expires_at is null or b.expires_at > now()) then b.reason
      else null
    end
  )
  from (select auth.uid() as uid) s
  left join auth.users u on u.id = s.uid
  left join public.profiles p on p.id = s.uid
  left join public.bans b on b.user_id = s.uid and b.active
  where s.uid is not null;
$$;
revoke all on function public.api_identity() from public, anon;
grant execute on function public.api_identity() to authenticated;

-- ---------------------------------------------------------------------------
-- Owner moderation: ban / unban
-- ---------------------------------------------------------------------------

create or replace function public.ban_user(
  p_user_id uuid,
  p_reason text,
  p_expires_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := trim(coalesce(p_reason, ''));
begin
  if not public.is_owner() then raise exception 'Owner access required'; end if;
  if char_length(v_reason) < 1 or char_length(v_reason) > 1000 then
    raise exception 'A reason is required';
  end if;
  if p_user_id is null or not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Account not found';
  end if;
  if p_user_id = auth.uid() then raise exception 'You cannot ban yourself'; end if;
  if exists (select 1 from public.profiles where id = p_user_id and role = 'owner') then
    raise exception 'The owner account cannot be banned';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'Expiry must be in the future';
  end if;

  insert into public.bans (user_id, reason, banned_by, active, expires_at, created_at, updated_at)
  values (p_user_id, v_reason, auth.uid(), true, p_expires_at, now(), now())
  on conflict (user_id) do update
    set reason = excluded.reason,
        banned_by = excluded.banned_by,
        active = true,
        expires_at = excluded.expires_at,
        updated_at = now();

  return jsonb_build_object('user_id', p_user_id, 'banned', true);
end;
$$;
revoke all on function public.ban_user(uuid, text, timestamptz) from public, anon;
grant execute on function public.ban_user(uuid, text, timestamptz) to authenticated;

create or replace function public.unban_user(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_owner() then raise exception 'Owner access required'; end if;
  update public.bans
    set active = false, updated_at = now()
    where user_id = p_user_id;
  return jsonb_build_object('user_id', p_user_id, 'banned', false);
end;
$$;
revoke all on function public.unban_user(uuid) from public, anon;
grant execute on function public.unban_user(uuid) to authenticated;

create or replace function public.list_bans()
returns table (
  user_id uuid,
  reason text,
  active boolean,
  expires_at timestamptz,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.user_id, b.reason, b.active, b.expires_at, b.created_at
  from public.bans b
  where public.is_owner()
    and b.active
    and (b.expires_at is null or b.expires_at > now());
$$;
revoke all on function public.list_bans() from public, anon;
grant execute on function public.list_bans() to authenticated;

-- ---------------------------------------------------------------------------
-- Invites: institutional addresses only, eligibility re-checked on accept
-- ---------------------------------------------------------------------------

alter table public.invites drop constraint if exists invites_email_domain;
alter table public.invites
  add constraint invites_email_domain check (public.is_allowed_email(email));

create or replace function public.accept_invite(p_token_hash text)
returns public.invites
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invites;
  caller_email text;
begin
  if not public.is_allowed_user() then
    raise exception 'Access is limited to @rbunagpur.in accounts';
  end if;
  select lower(email) into caller_email from auth.users where id = auth.uid();
  if caller_email is null then
    raise exception 'User not found';
  end if;
  update public.invites
    set accepted_at = now(), accepted_by = auth.uid()
    where token_hash = p_token_hash
      and accepted_at is null
      and expires_at > now()
      and lower(email) = caller_email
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
revoke all on function public.accept_invite(text) from public, anon;
grant execute on function public.accept_invite(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Restrictive RLS: every authenticated access must be an allowed, unbanned
-- institutional account. Existing permissive policies still restrict roles.
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  for t in
    select unnest(array[
      'profiles', 'events', 'posts', 'team_members', 'juniors',
      'approvals', 'audit_logs', 'notifications', 'invites', 'device_tokens'
    ])
  loop
    execute format('drop policy if exists %I on public.%I', 'allowed users only', t);
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated using (public.is_allowed_user()) with check (public.is_allowed_user())',
      'allowed users only', t
    );
  end loop;
end $$;

drop policy if exists "allowed users only" on storage.objects;
create policy "allowed users only" on storage.objects
  as restrictive for all to authenticated
  using (public.is_allowed_user())
  with check (public.is_allowed_user());

commit;
