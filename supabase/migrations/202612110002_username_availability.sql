create or replace function public.is_username_available(candidate_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(candidate_username ~ '^[a-z0-9_]{3,30}$', false)
    and not exists (
      select 1
      from public.profiles p
      where lower(p.username) = lower(candidate_username)
    );
$$;

revoke all on function public.is_username_available(text) from public;
grant execute on function public.is_username_available(text) to anon, authenticated;
