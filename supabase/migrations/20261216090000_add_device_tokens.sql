-- Device tokens for FCM push notifications (opened the admin app's
-- heads-up notifications). One row per installed device/token.

create table if not exists public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  token text not null unique,
  platform text not null default 'android',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists device_tokens_user_id_idx on public.device_tokens(user_id);

alter table public.device_tokens enable row level security;

drop policy if exists device_tokens_own_select on public.device_tokens;
drop policy if exists device_tokens_staff_read on public.device_tokens;
drop policy if exists device_tokens_own_insert on public.device_tokens;
drop policy if exists device_tokens_own_update on public.device_tokens;
drop policy if exists device_tokens_own_delete on public.device_tokens;

-- Users manage their ownTokens.
create policy device_tokens_own_select on public.device_tokens
  for select to authenticated using (auth.uid() = user_id);
create policy device_tokens_own_insert on public.device_tokens
  for insert to authenticated with check (auth.uid() = user_id);
create policy device_tokens_own_update on public.device_tokens
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy device_tokens_own_delete on public.device_tokens
  for delete to authenticated using (auth.uid() = user_id);

-- The backend fan-out runs as the submitting staff user and must be able to
-- look up device tokens of notification recipients (owners/staff).
create policy device_tokens_staff_read on public.device_tokens
  for select to authenticated using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role in ('owner', 'admin')
    )
  );
