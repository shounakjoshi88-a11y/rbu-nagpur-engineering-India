-- Device token registration: never transfer an existing token to another
-- account. A token already owned by a different user is rejected; the owner
-- can refresh platform/updated_at/created_at on their own row.
-- (2026-12-18)

begin;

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
  v_rows integer := 0;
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

  insert into public.device_tokens as dt (user_id, token, platform, created_at, updated_at)
  values (auth.uid(), v_token, v_platform, now(), now())
  on conflict (token) do update
    set platform = excluded.platform,
        updated_at = now()
    where dt.user_id = auth.uid();

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'This device token is linked to another account.';
  end if;

  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.register_device_token(text, text) from public, anon, service_role;
grant execute on function public.register_device_token(text, text) to authenticated;

commit;
