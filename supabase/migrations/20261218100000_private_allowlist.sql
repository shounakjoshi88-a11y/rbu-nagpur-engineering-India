-- Private allowlist configuration and atomic submission/approval RPCs
-- (2026-12-18).
--
-- The eligible email rule lives only in private schema tables that are
-- populated out of band on the live project. No address, suffix or owner
-- email appears in this migration, in the repo, in the admin bundle or in
-- API/DB error messages.
--
--   1. private.auth_config holds the eligible domain and local-part suffix.
--   2. private.owner_emails bootstraps the Owner role on first Google login.
--      The old public.owner_emails table is dropped here.
--   3. is_allowed_email() reads private.auth_config (stable, security definer)
--      and enforces a strict single-@ address with a non-empty prefix before
--      the configured local-part suffix.
--   4. Invites are validated by a trigger instead of a CHECK constraint so
--      the error stays generic and emails are normalised.
--   5. Atomic RPCs remove race/partial-update windows in submission,
--      approval decisions, candidate registration and device token upsert.
--   6. guard_role_change serialises owner demotions so the last owner cannot
--      be removed even by concurrent requests.
--   7. Pending approvals are auto-cleared when a subject leaves pending, and
--      the old cancel_pending_approval RPC is dropped.
--   8. Anon reads on team_members are limited to public columns.
--   9. Profile emails stay in sync with auth.users email changes.

begin;

-- ---------------------------------------------------------------------------
-- Private configuration schema
-- ---------------------------------------------------------------------------

create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;

create table if not exists private.auth_config (
  id boolean primary key default true check (id),
  email_domain text not null check (
    char_length(email_domain) between 1 and 253
    and email_domain = lower(trim(email_domain))
    and email_domain !~ '\s'
    and email_domain !~ '@'
  ),
  local_suffix text not null check (
    char_length(local_suffix) between 1 and 64
    and local_suffix = lower(trim(local_suffix))
    and local_suffix !~ '\s'
    and local_suffix !~ '@'
  ),
  updated_at timestamptz not null default now()
);

create table if not exists private.owner_emails (
  email text primary key check (email = lower(trim(email)) and email !~ '\s'),
  created_at timestamptz not null default now()
);

alter table private.auth_config enable row level security;
alter table private.owner_emails enable row level security;
revoke all on table private.auth_config from public, anon, authenticated, service_role;
revoke all on table private.owner_emails from public, anon, authenticated, service_role;

alter default privileges for role postgres in schema private
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema private
  revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema private
  revoke all on functions from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Allowlist check
-- ---------------------------------------------------------------------------

create or replace function public.is_allowed_email(p_email text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_at integer;
  v_local text;
  v_domain text;
  v_allowed_domain text;
  v_suffix text;
begin
  if v_email = '' or v_email ~ '\s' then
    return false;
  end if;
  if (char_length(v_email) - char_length(replace(v_email, '@', ''))) <> 1 then
    return false;
  end if;
  v_at := strpos(v_email, '@');
  if v_at <= 1 or v_at >= char_length(v_email) then
    return false;
  end if;
  v_local := substr(v_email, 1, v_at - 1);
  v_domain := substr(v_email, v_at + 1);

  select lower(trim(c.email_domain)), lower(trim(c.local_suffix))
    into v_allowed_domain, v_suffix
    from private.auth_config c
    limit 1;
  if v_allowed_domain is null or v_suffix is null or v_suffix = '' then
    return false;
  end if;
  if v_domain <> v_allowed_domain then
    return false;
  end if;
  if char_length(v_local) <= char_length(v_suffix) then
    return false;
  end if;
  return right(v_local, char_length(v_suffix)) = v_suffix;
end;
$$;
revoke all on function public.is_allowed_email(text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Auth provisioning and guards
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
  if exists (select 1 from private.owner_emails where email = v_email) then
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
revoke all on function public.handle_new_user() from public, anon, authenticated, service_role;

create or replace function public.guard_auth_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not public.is_allowed_email(new.email) then
      raise exception 'This account is not authorised to use this application.' using errcode = '42501';
    end if;
  elsif new.email is distinct from old.email and not public.is_allowed_email(new.email) then
    raise exception 'This account is not authorised to use this application.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_auth_user_email() from public, anon, authenticated, service_role;

create or replace function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles
      set email = lower(trim(coalesce(new.email, '')))
      where id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function public.sync_profile_email() from public, anon, authenticated, service_role;

drop trigger if exists on_auth_user_email_sync on auth.users;
create trigger on_auth_user_email_sync
  after update of email on auth.users
  for each row execute function public.sync_profile_email();

-- ---------------------------------------------------------------------------
-- Role guard: serialise owner demotions so the last owner cannot be removed
-- ---------------------------------------------------------------------------

create or replace function public.guard_role_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role is distinct from old.role then
    if old.role = 'owner' and new.role <> 'owner' then
      perform pg_advisory_xact_lock(hashtext('public.profiles.owner_role'));
      if not exists (
        select 1 from public.profiles p where p.role = 'owner' and p.id <> new.id
      ) then
        raise exception 'Cannot demote the last owner account';
      end if;
    end if;
    if auth.uid() is not null
       and coalesce(public.current_user_role(), 'user') <> 'owner' then
      if coalesce(current_setting('app.invite_grant', true), '') = auth.uid()::text then
        return new;
      end if;
      raise exception 'Only the owner can change roles';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_role_change() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Invites: normalise and validate through a trigger with a generic error
-- ---------------------------------------------------------------------------

alter table public.invites drop constraint if exists invites_email_domain;

create or replace function public.validate_invite_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.email := lower(trim(coalesce(new.email, '')));
  if not public.is_allowed_email(new.email) then
    raise exception 'This email address is not eligible for an invite.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.validate_invite_email() from public, anon, authenticated, service_role;

drop trigger if exists invites_validate_email on public.invites;
create trigger invites_validate_email
  before insert or update of email on public.invites
  for each row execute function public.validate_invite_email();

-- Accepting an invite re-checks eligibility and names no address rule.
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
    raise exception 'You do not have access to this application.' using errcode = '42501';
  end if;
  select lower(trim(email)) into caller_email from auth.users where id = auth.uid();
  if caller_email is null then
    raise exception 'User not found';
  end if;
  update public.invites
    set accepted_at = now(), accepted_by = auth.uid()
    where token_hash = p_token_hash
      and accepted_at is null
      and expires_at > now()
      and lower(trim(email)) = caller_email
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
revoke all on function public.accept_invite(text) from public, anon, authenticated, service_role;
grant execute on function public.accept_invite(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Drop the old public owner bootstrap table
-- ---------------------------------------------------------------------------

drop table if exists public.owner_emails;

-- ---------------------------------------------------------------------------
-- Approvals: one pending row per subject + automatic cleanup on revert
-- ---------------------------------------------------------------------------

create unique index if not exists approvals_one_pending_per_subject
  on public.approvals (subject_type, subject_id)
  where decision = 'pending';

create or replace function public.clear_pending_approval_on_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
begin
  if tg_op = 'UPDATE' and old.status = 'pending' and new.status is distinct from 'pending' then
    v_type := case tg_table_name
      when 'events' then 'event'
      when 'posts' then 'post'
      when 'team_members' then 'team_member'
      when 'juniors' then 'junior'
      else null
    end;
    if v_type is not null then
      delete from public.approvals
        where subject_type = v_type
          and subject_id = new.id
          and decision = 'pending';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.clear_pending_approval_on_status_change() from public, anon, authenticated, service_role;

drop trigger if exists events_clear_pending_approval on public.events;
create trigger events_clear_pending_approval
  after update of status on public.events
  for each row execute function public.clear_pending_approval_on_status_change();
drop trigger if exists posts_clear_pending_approval on public.posts;
create trigger posts_clear_pending_approval
  after update of status on public.posts
  for each row execute function public.clear_pending_approval_on_status_change();
drop trigger if exists team_members_clear_pending_approval on public.team_members;
create trigger team_members_clear_pending_approval
  after update of status on public.team_members
  for each row execute function public.clear_pending_approval_on_status_change();
drop trigger if exists juniors_clear_pending_approval on public.juniors;
create trigger juniors_clear_pending_approval
  after update of status on public.juniors
  for each row execute function public.clear_pending_approval_on_status_change();

drop function if exists public.cancel_pending_approval(text, uuid);

-- Atomic submit: locks the subject row, validates state and creates the
-- single pending approval in one transaction.
create or replace function public.submit_subject(p_subject_type text, p_subject_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role;
  v_table text;
  v_subject jsonb;
  v_existing public.approvals;
  v_approval public.approvals;
  v_status text;
begin
  if not public.is_allowed_user() then
    raise exception 'You do not have access to this application.' using errcode = '42501';
  end if;
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('owner', 'admin') then
    raise exception 'Staff access required' using errcode = '42501';
  end if;
  if p_subject_id is null then
    raise exception 'Invalid id';
  end if;
  if p_subject_type = 'event' then
    v_table := 'events';
  elsif p_subject_type = 'post' then
    v_table := 'posts';
  elsif p_subject_type = 'team_member' then
    v_table := 'team_members';
  elsif p_subject_type = 'junior' then
    v_table := 'juniors';
  else
    raise exception 'Invalid submission type';
  end if;

  execute format('select to_jsonb(t) from public.%I t where t.id = $1 for update', v_table)
    into v_subject using p_subject_id;
  if v_subject is null then
    raise exception 'Not found';
  end if;

  if p_subject_type = 'junior' then
    if v_role <> 'owner'
       and (v_subject ->> 'created_by')::uuid is distinct from auth.uid() then
      raise exception 'Not found';
    end if;
  end if;

  v_status := v_subject ->> 'status';
  if v_status in ('approved', 'published') then
    raise exception 'This submission was already approved';
  end if;
  if p_subject_type = 'event' and nullif(v_subject ->> 'starts_at', '') is null then
    raise exception 'starts_at is required before submitting';
  end if;

  select * into v_existing
    from public.approvals a
    where a.subject_type = p_subject_type
      and a.subject_id = p_subject_id
      and a.decision = 'pending'
    limit 1;
  if v_existing.id is not null then
    return jsonb_build_object('approval', to_jsonb(v_existing), 'already_pending', true);
  end if;

  if coalesce(v_status, '') not in ('draft', 'rejected', 'pending') then
    raise exception 'Cannot submit content in status %', coalesce(v_status, 'unknown');
  end if;

  if v_status is distinct from 'pending' then
    execute format('update public.%I set status = %L where id = $1', v_table, 'pending')
      using p_subject_id;
  end if;

  begin
    insert into public.approvals (subject_type, subject_id, submitted_by)
    values (p_subject_type, p_subject_id, auth.uid())
    returning * into v_approval;
  exception when unique_violation then
    select * into v_existing
      from public.approvals a
      where a.subject_type = p_subject_type
        and a.subject_id = p_subject_id
        and a.decision = 'pending'
      limit 1;
    return jsonb_build_object('approval', to_jsonb(v_existing), 'already_pending', true);
  end;

  return jsonb_build_object('approval', to_jsonb(v_approval), 'already_pending', false);
end;
$$;
revoke all on function public.submit_subject(text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.submit_subject(text, uuid) to authenticated;

-- Atomic owner decision: locks approval and subject, updates both or neither.
create or replace function public.decide_approval(
  p_approval_id uuid,
  p_decision text,
  p_comment text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_approval public.approvals;
  v_subject jsonb;
  v_table text;
begin
  if not public.is_owner() then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'decision must be approved or rejected';
  end if;

  select * into v_approval from public.approvals a where a.id = p_approval_id for update;
  if v_approval.id is null then
    raise exception 'Approval not found';
  end if;
  if v_approval.decision <> 'pending' then
    raise exception 'This submission was already decided';
  end if;

  if v_approval.subject_type = 'event' then
    v_table := 'events';
  elsif v_approval.subject_type = 'post' then
    v_table := 'posts';
  elsif v_approval.subject_type = 'team_member' then
    v_table := 'team_members';
  elsif v_approval.subject_type = 'junior' then
    v_table := 'juniors';
  else
    raise exception 'Unknown subject type';
  end if;

  execute format('select to_jsonb(t) from public.%I t where t.id = $1 for update', v_table)
    into v_subject using v_approval.subject_id;
  if v_subject is null then
    raise exception 'Subject not found';
  end if;
  if coalesce(v_subject ->> 'status', '') <> 'pending' then
    raise exception 'Subject is no longer pending (stale submission)';
  end if;

  update public.approvals
    set decision = p_decision::public.approval_decision,
        reviewer_id = auth.uid(),
        comment = left(nullif(trim(coalesce(p_comment, '')), ''), 1000),
        decided_at = now()
    where id = p_approval_id
    returning * into v_approval;

  if v_approval.subject_type = 'junior' then
    execute format(
      'update public.%I set status = %L, reviewed_by = $1 where id = $2',
      v_table, p_decision
    ) using auth.uid(), v_approval.subject_id;
  elsif p_decision = 'approved' then
    execute format(
      'update public.%I set status = %L, published_at = now() where id = $1',
      v_table, 'published'
    ) using v_approval.subject_id;
  else
    execute format(
      'update public.%I set status = %L where id = $1',
      v_table, 'rejected'
    ) using v_approval.subject_id;
  end if;

  return jsonb_build_object(
    'approval', to_jsonb(v_approval),
    'subject', v_subject
  );
end;
$$;
revoke all on function public.decide_approval(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.decide_approval(uuid, text, text) to authenticated;

-- Atomic candidate registration with its pending approval.
create or replace function public.register_junior(
  p_full_name text,
  p_email text,
  p_phone text default null,
  p_college text default null,
  p_year text default null,
  p_branch text default null,
  p_interests text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role;
  v_name text := trim(coalesce(p_full_name, ''));
  v_email text := lower(trim(coalesce(p_email, '')));
  v_phone text := nullif(trim(coalesce(p_phone, '')), '');
  v_college text := nullif(trim(coalesce(p_college, '')), '');
  v_year text := nullif(trim(coalesce(p_year, '')), '');
  v_branch text := nullif(trim(coalesce(p_branch, '')), '');
  v_interests text := nullif(trim(coalesce(p_interests, '')), '');
  v_junior public.juniors;
  v_approval public.approvals;
begin
  if not public.is_allowed_user() then
    raise exception 'You do not have access to this application.' using errcode = '42501';
  end if;
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('owner', 'admin') then
    raise exception 'Staff access required' using errcode = '42501';
  end if;
  if v_name = '' then raise exception 'full_name is required'; end if;
  if char_length(v_name) > 120 then raise exception 'full_name is too long'; end if;
  if v_email = '' or char_length(v_email) > 254
     or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'A valid email is required';
  end if;
  if char_length(coalesce(v_phone, '')) > 2000
     or char_length(coalesce(v_college, '')) > 2000
     or char_length(coalesce(v_year, '')) > 2000
     or char_length(coalesce(v_branch, '')) > 2000
     or char_length(coalesce(v_interests, '')) > 2000 then
    raise exception 'Field is too long';
  end if;

  insert into public.juniors (
    full_name, email, phone, college, year, branch, interests, status, created_by
  ) values (
    v_name, v_email, v_phone, v_college, v_year, v_branch, v_interests, 'pending', auth.uid()
  ) returning * into v_junior;

  insert into public.approvals (subject_type, subject_id, submitted_by)
  values ('junior', v_junior.id, auth.uid())
  returning * into v_approval;

  return jsonb_build_object(
    'data', to_jsonb(v_junior),
    'approval', to_jsonb(v_approval)
  );
end;
$$;
revoke all on function public.register_junior(text, text, text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.register_junior(text, text, text, text, text, text, text) to authenticated;

-- Device registration: validates the caller, normalises the platform and
-- upserts the token atomically for the current user.
create or replace function public.register_device_token(
  p_token text,
  p_platform text default 'android'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := trim(coalesce(p_token, ''));
  v_platform text := lower(trim(coalesce(p_platform, 'android')));
begin
  if not public.is_allowed_user() then
    raise exception 'You do not have access to this application.' using errcode = '42501';
  end if;
  if v_token = '' or char_length(v_token) > 4096 then
    raise exception 'token is required';
  end if;
  if v_platform not in ('android', 'ios') then
    raise exception 'Invalid platform';
  end if;

  insert into public.device_tokens (user_id, token, platform, created_at, updated_at)
  values (auth.uid(), v_token, v_platform, now(), now())
  on conflict (token) do update
    set user_id = auth.uid(),
        platform = excluded.platform,
        updated_at = now();

  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.register_device_token(text, text) from public, anon, authenticated, service_role;
grant execute on function public.register_device_token(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS tightening: profile visible to self, owners, and admins for owner rows
-- ---------------------------------------------------------------------------

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or public.current_user_role() = 'owner'
    or (public.current_user_role() = 'admin' and role = 'owner')
  );

-- Anon reads on team_members cover only public card fields; contact columns
-- stay available to authenticated staff under RLS.
revoke select on table public.team_members from anon;
grant select (
  id, name, role_title, year, branch, photo_url, photo_thumb_url,
  sort_order, status, published_at, created_at
) on public.team_members to anon;

-- Ensure existing helper RPC grants stay explicit after function updates.
revoke all on function public.is_allowed_user() from public, anon, service_role;
grant execute on function public.is_allowed_user() to authenticated;
revoke all on function public.is_owner() from public, anon, service_role;
grant execute on function public.is_owner() to authenticated;
revoke all on function public.current_user_role() from public, anon, service_role;
grant execute on function public.current_user_role() to authenticated;
revoke all on function public.api_identity() from public, anon, service_role;
grant execute on function public.api_identity() to authenticated;
revoke all on function public.ban_user(uuid, text, timestamptz) from public, anon, service_role;
grant execute on function public.ban_user(uuid, text, timestamptz) to authenticated;
revoke all on function public.unban_user(uuid) from public, anon, service_role;
grant execute on function public.unban_user(uuid) to authenticated;
revoke all on function public.list_bans() from public, anon, service_role;
grant execute on function public.list_bans() to authenticated;

commit;
