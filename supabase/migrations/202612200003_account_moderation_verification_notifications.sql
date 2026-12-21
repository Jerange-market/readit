-- Account moderation, verification notifications, and administrator controls.
-- Run this after 202612200001_manual_profile_verification.sql and
-- 202612200002_public_profile_verification_badge.sql.

-- 1. Allow administrators to ban accounts in addition to suspending them.
alter table public.profiles
  drop constraint if exists profiles_account_status_check;

alter table public.profiles
  add constraint profiles_account_status_check
  check (account_status in ('active', 'suspended', 'banned'));

-- 2. Add the 'verified' notification type used when a reader becomes verified.
alter table public.notifications
  drop constraint if exists notifications_notification_type_check;

alter table public.notifications
  add constraint notifications_notification_type_check
  check (
    notification_type in (
      'follow', 'like', 'review', 'upload_approved', 'upload_rejected',
      'report_submitted', 'report_update', 'verified'
    )
  );

-- 3. Send a congratulatory notification whenever a profile becomes verified.
-- This trigger also fires for manual updates in the Supabase SQL Editor.
create or replace function public.notify_profile_verified()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_verified is not true and new.is_verified is true then
    insert into public.notifications (user_id, notification_type, message, href)
    values (
      new.user_id,
      'verified',
      'Congratulations! You have been verified. Your profile now shows the blue verified badge.',
      case
        when nullif(trim(new.username), '') is null then '/me'
        else '/u/' || new.username
      end
    );
  end if;

  return new;
end;
$$;

revoke all on function public.notify_profile_verified() from public, anon, authenticated;

drop trigger if exists notify_profile_verified_update on public.profiles;
create trigger notify_profile_verified_update
after update of is_verified on public.profiles
for each row execute function public.notify_profile_verified();

-- Give readers who were already verified before this migration a one-time
-- congratulatory notification.
insert into public.notifications (user_id, notification_type, message, href)
select
  p.user_id,
  'verified',
  'Congratulations! You have been verified. Your profile now shows the blue verified badge.',
  case
    when nullif(trim(p.username), '') is null then '/me'
    else '/u/' || p.username
  end
from public.profiles p
where p.is_verified = true
  and not exists (
    select 1
    from public.notifications n
    where n.user_id = p.user_id
      and n.notification_type = 'verified'
  );

-- 4. Administrator-only account management helpers.
create or replace function public.is_readit_admin()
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
      and p.account_status = 'active'
      and p.role = 'admin'
  );
$$;

revoke all on function public.is_readit_admin() from public, anon;
grant execute on function public.is_readit_admin() to authenticated;

-- List public account details plus moderation fields for the admin page.
-- Direct selects on profiles cannot read account_status or role, so this
-- security-definer function returns only the fields administrators need.
create or replace function public.admin_list_profiles(p_search text default null)
returns table (
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  is_verified boolean,
  account_status text,
  role text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  search_term text := lower(trim(coalesce(p_search, '')));
begin
  if not public.is_readit_admin() then
    raise exception 'Administrator access is required.' using errcode = '42501';
  end if;

  return query
  select
    p.user_id,
    p.username,
    p.display_name,
    p.avatar_url,
    p.is_verified,
    p.account_status,
    p.role,
    p.created_at
  from public.profiles p
  where search_term = ''
     or lower(p.username) like '%' || search_term || '%'
     or lower(coalesce(p.display_name, '')) like '%' || search_term || '%'
  order by
    case p.account_status when 'active' then 0 else 1 end,
    lower(p.username)
  limit 100;
end;
$$;

revoke all on function public.admin_list_profiles(text) from public, anon;
grant execute on function public.admin_list_profiles(text) to authenticated;

create or replace function public.admin_set_reader_verification(
  p_username text,
  p_verified boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_username text := lower(trim(coalesce(p_username, '')));
  target_user_id uuid;
begin
  if not public.is_readit_admin() then
    raise exception 'Administrator access is required.' using errcode = '42501';
  end if;
  if p_verified is null then
    raise exception 'A verification value is required.' using errcode = '22023';
  end if;
  if target_username = '' then
    raise exception 'A username is required.' using errcode = '22023';
  end if;

  select p.user_id
  into target_user_id
  from public.profiles p
  where lower(p.username) = target_username
  limit 1;

  if target_user_id is null then
    raise exception 'No ReadIt account found for @%.', target_username using errcode = 'P0002';
  end if;

  update public.profiles
  set is_verified = p_verified,
      updated_at = now()
  where user_id = target_user_id;
end;
$$;

revoke all on function public.admin_set_reader_verification(text, boolean) from public, anon;
grant execute on function public.admin_set_reader_verification(text, boolean) to authenticated;

create or replace function public.admin_set_account_status(
  p_username text,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_username text := lower(trim(coalesce(p_username, '')));
  normalized_status text := lower(trim(coalesce(p_status, '')));
  target_user_id uuid;
begin
  if not public.is_readit_admin() then
    raise exception 'Administrator access is required.' using errcode = '42501';
  end if;
  if normalized_status not in ('active', 'suspended', 'banned') then
    raise exception 'Status must be active, suspended, or banned.' using errcode = '22023';
  end if;
  if target_username = '' then
    raise exception 'A username is required.' using errcode = '22023';
  end if;

  select p.user_id
  into target_user_id
  from public.profiles p
  where lower(p.username) = target_username
  limit 1;

  if target_user_id is null then
    raise exception 'No ReadIt account found for @%.', target_username using errcode = 'P0002';
  end if;
  if target_user_id = (select auth.uid()) then
    raise exception 'You cannot change your own account status.' using errcode = '22023';
  end if;

  update public.profiles
  set account_status = normalized_status,
      updated_at = now()
  where user_id = target_user_id;
end;
$$;

revoke all on function public.admin_set_account_status(text, text) from public, anon;
grant execute on function public.admin_set_account_status(text, text) to authenticated;
