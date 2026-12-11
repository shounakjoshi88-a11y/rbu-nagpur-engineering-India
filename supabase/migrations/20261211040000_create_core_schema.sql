-- Core schema for rbu-nagpur-engineering-india (Supabase project oyqaczokmcryycxbwjia)
-- Applied 2026-12-11 via Supabase MCP as migration "create_core_schema".
-- Free tier ($0/month) project in ap-south-1.

create extension if not exists pgcrypto;

create type public.user_role as enum ('owner', 'admin', 'user');
create type public.content_status as enum ('draft', 'pending', 'approved', 'rejected', 'published');
create type public.approval_decision as enum ('pending', 'approved', 'rejected');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  role public.user_role not null default 'user',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  description text,
  venue text,
  starts_at timestamptz,
  ends_at timestamptz,
  image_url text,
  status public.content_status not null default 'draft',
  created_by uuid references public.profiles (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  excerpt text,
  body text,
  image_url text,
  status public.content_status not null default 'draft',
  created_by uuid references public.profiles (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.juniors (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null,
  phone text,
  college text,
  year text,
  branch text,
  interests text,
  status public.content_status not null default 'pending',
  created_by uuid references public.profiles (id) on delete set null,
  reviewed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  subject_type text not null check (subject_type in ('event', 'post', 'team_member', 'junior')),
  subject_id uuid not null,
  submitted_by uuid references public.profiles (id) on delete set null,
  reviewer_id uuid references public.profiles (id) on delete set null,
  decision public.approval_decision not null default 'pending',
  comment text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index approvals_pending_unique
  on public.approvals (subject_type, subject_id) where decision = 'pending';

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  actor_email text,
  action text not null,
  subject_type text,
  subject_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index events_status_starts_idx on public.events (status, starts_at);
create index posts_status_published_idx on public.posts (status, published_at);
create index juniors_status_idx on public.juniors (status);
create index approvals_subject_idx on public.approvals (subject_type, subject_id);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

create function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger events_set_updated_at before update on public.events
  for each row execute function public.set_updated_at();
create trigger posts_set_updated_at before update on public.posts
  for each row execute function public.set_updated_at();
create trigger juniors_set_updated_at before update on public.juniors
  for each row execute function public.set_updated_at();

create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.current_user_role()
returns public.user_role language sql security definer set search_path = ''
as $$
  select role from public.profiles where id = auth.uid() limit 1;
$$;

create function public.guard_role_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.role <> old.role and auth.uid() is not null
     and coalesce(public.current_user_role(), 'user') <> 'owner' then
    raise exception 'Only the owner can change roles';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_role before update on public.profiles
  for each row execute function public.guard_role_change();

alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.posts enable row level security;
alter table public.juniors enable row level security;
alter table public.approvals enable row level security;
alter table public.audit_logs enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.current_user_role() in ('owner', 'admin'));
create policy events_select_published on public.events for select to anon, authenticated
  using (status = 'published');
create policy events_select_staff on public.events for select to authenticated
  using (public.current_user_role() in ('owner', 'admin'));
create policy posts_select_published on public.posts for select to anon, authenticated
  using (status = 'published');
create policy posts_select_staff on public.posts for select to authenticated
  using (public.current_user_role() in ('owner', 'admin'));
create policy juniors_select_staff on public.juniors for select to authenticated
  using (public.current_user_role() in ('owner', 'admin'));
create policy approvals_select on public.approvals for select to authenticated
  using (public.current_user_role() = 'owner' or submitted_by = auth.uid());
create policy audit_select_owner on public.audit_logs for select to authenticated
  using (public.current_user_role() = 'owner');

revoke insert, update, delete on public.profiles, public.events, public.posts,
  public.juniors, public.approvals, public.audit_logs from anon, authenticated;
grant select on public.events, public.posts to anon, authenticated;
grant select on public.profiles, public.juniors, public.approvals, public.audit_logs
  to authenticated;
