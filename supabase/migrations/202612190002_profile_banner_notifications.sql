alter table public.profiles
  add column if not exists background_image_url text;

grant select (background_image_url) on public.profiles to anon, authenticated;
grant update (background_image_url) on public.profiles to authenticated;

drop policy if exists "Users delete own profile picture objects" on storage.objects;
create policy "Users delete own profile picture objects"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'profile-pictures'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

alter table public.notifications
  add column if not exists actor_name text;

alter table public.notifications
  drop constraint if exists notifications_notification_type_check,
  add constraint notifications_notification_type_check
    check (
      notification_type in (
        'follow', 'like', 'review', 'upload_approved', 'upload_rejected',
        'report_submitted', 'report_update'
      )
    );

update public.notifications n
set actor_name = coalesce(nullif(trim(p.display_name), ''), '@' || p.username)
from public.profiles p
where n.actor_id = p.user_id
  and n.actor_name is null;

update public.notifications n
set message = coalesce(n.actor_name, nullif(trim(p.display_name), ''), '@' || p.username) || case
  when n.notification_type = 'follow' then ' started following you.'
  when n.notification_type = 'like' then ' liked your book.'
  else n.message
end
from public.profiles p
where n.actor_id = p.user_id
  and n.notification_type in ('follow', 'like')
  and n.message in ('Someone started following you.', 'Someone liked your book.');

create or replace function public.notify_new_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_username text;
  actor_display_name text;
  resolved_actor_name text;
begin
  if new.follower_id = new.following_id then
    return new;
  end if;

  select p.username, p.display_name
  into actor_username, actor_display_name
  from public.profiles p
  where p.user_id = new.follower_id;

  resolved_actor_name := coalesce(
    nullif(trim(actor_display_name), ''),
    case when actor_username is null then null else '@' || actor_username end,
    'A reader'
  );

  insert into public.notifications (
    user_id, actor_id, actor_name, notification_type, message, href
  )
  select
    new.following_id,
    new.follower_id,
    resolved_actor_name,
    'follow',
    resolved_actor_name || ' started following you.',
    case when actor_username is null then '/me' else '/u/' || actor_username end
  where not public.is_blocked_between(new.follower_id, new.following_id);

  return new;
end;
$$;

revoke all on function public.notify_new_follow() from public, anon, authenticated;

create or replace function public.notify_new_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  work_owner uuid;
  work_title text;
  actor_username text;
  actor_display_name text;
  resolved_actor_name text;
begin
  select w.uploaded_by, w.title
  into work_owner, work_title
  from public.works w
  where w.id = new.work_id;

  if work_owner is null
    or work_owner = new.user_id
    or public.is_blocked_between(new.user_id, work_owner) then
    return new;
  end if;

  select p.username, p.display_name
  into actor_username, actor_display_name
  from public.profiles p
  where p.user_id = new.user_id;

  resolved_actor_name := coalesce(
    nullif(trim(actor_display_name), ''),
    case when actor_username is null then null else '@' || actor_username end,
    'A reader'
  );

  insert into public.notifications (
    user_id, actor_id, actor_name, notification_type, message, href
  )
  values (
    work_owner,
    new.user_id,
    resolved_actor_name,
    'like',
    resolved_actor_name || ' liked your book.',
    '/works/' || new.work_id::text
  );

  return new;
end;
$$;

drop trigger if exists notify_new_like_insert on public.likes;
create trigger notify_new_like_insert
after insert on public.likes
for each row execute function public.notify_new_like();

revoke all on function public.notify_new_like() from public, anon, authenticated;
