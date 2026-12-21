-- Complete follow/block access and scale improvements.
-- The preceding migration already removed verification from follows; this adds
-- active-target checks, active-account blocks, and indexes for large lists.
-- There is intentionally no per-account follower or following limit.

-- 1. Check that a target account exists and is active. Security definer keeps
-- this working even when the target profile is private (profiles RLS would
-- otherwise hide the row from the follower).
create or replace function public.is_active_readit_profile(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = target_user_id
      and p.account_status = 'active'
  );
$$;

revoke all on function public.is_active_readit_profile(uuid) from public, anon;
grant execute on function public.is_active_readit_profile(uuid) to authenticated;

-- 2. Ensure any active account can follow any other active account without
-- requiring administrator verification, while still honoring blocks.
drop policy if exists follows_insert_own on public.follows;
create policy follows_insert_own on public.follows
for insert to authenticated
with check (
  follower_id = (select auth.uid())
  and follower_id <> following_id
  and public.is_active_readit_user()
  and public.is_active_readit_profile(following_id)
  and not public.is_blocked_between(follower_id, following_id)
);

-- 3. Keep blocking available to every active account as well. The profile page
-- exposes Follow and Block together, so both should work for new accounts.
drop policy if exists blocks_insert_own on public.blocks;
create policy blocks_insert_own on public.blocks
for insert to authenticated
with check (
  blocker_id = (select auth.uid())
  and blocker_id <> blocked_id
  and public.is_active_readit_user()
);

-- 4. Indexes for counts, paginated follower/following lists, and reverse
-- lookups. These support accounts with well over 1,000 connections.
create index if not exists follows_following_id_created_at_idx
  on public.follows (following_id, created_at desc, follower_id desc);

create index if not exists follows_follower_id_created_at_idx
  on public.follows (follower_id, created_at desc, following_id desc);

-- 5. Let readers list the accounts they have blocked. Profiles RLS hides
-- blocked profiles from the blocker, so this security-definer function returns
-- only rows owned by the current user for the Settings privacy section.
create or replace function public.list_my_blocked_accounts()
returns table (
  block_id uuid,
  blocked_id uuid,
  username text,
  display_name text,
  avatar_url text,
  is_verified boolean,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    b.id as block_id,
    b.blocked_id,
    p.username,
    p.display_name,
    p.avatar_url,
    coalesce(p.is_verified, false) as is_verified,
    b.created_at
  from public.blocks b
  left join public.profiles p on p.user_id = b.blocked_id
  where b.blocker_id = (select auth.uid())
  order by b.created_at desc;
$$;

revoke all on function public.list_my_blocked_accounts() from public, anon;
grant execute on function public.list_my_blocked_accounts() to authenticated;
