-- Manual reader verification.
-- Administrators verify a reader in the Supabase SQL Editor by username:
--   update public.profiles
--   set is_verified = true
--   where username = 'person-username';

alter table public.profiles
  add column if not exists is_verified boolean not null default false;

-- Verification is administrator-controlled; readers cannot grant it to themselves.
revoke update (is_verified) on table public.profiles from anon, authenticated;

comment on column public.profiles.is_verified is
  'Whether an administrator has manually verified this reader account.';

create or replace function public.is_verified_reader()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = (select auth.uid())
      and p.is_verified = true
      and p.account_status = 'active'
  );
$$;

revoke all on function public.is_verified_reader() from public, anon;
grant execute on function public.is_verified_reader() to authenticated;
