-- Full access for every active ReadIt account.
-- Manual profile verification now only controls the optional blue badge; it no
-- longer restricts likes, reviews, library shelves, reading progress, quotes,
-- reports, catalog imports, or author editing/publishing features.
--
-- Existing RLS policies and RPCs call public.is_verified_reader() as their
-- permission check, so making that legacy helper match active-account status
-- opens those features to every active reader in one place.

create or replace function public.is_verified_reader()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_active_readit_user();
$$;

revoke all on function public.is_verified_reader() from public, anon;
grant execute on function public.is_verified_reader() to authenticated;

comment on function public.is_verified_reader() is
  'Legacy permission helper. Returns true for every active ReadIt account; manual profile verification only controls the cosmetic badge.';
