-- Allow any active reader to follow another account.
-- Follow insertion no longer requires account verification; blocking still applies.

drop policy if exists follows_insert_own on public.follows;

create policy follows_insert_own on public.follows
for insert to authenticated
with check (
  follower_id = (select auth.uid())
  and follower_id <> following_id
  and public.is_active_readit_user()
  and not public.is_blocked_between(follower_id, following_id)
);
