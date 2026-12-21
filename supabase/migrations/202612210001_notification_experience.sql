-- Notification experience improvements:
-- preferences, grouped/noisy-event control, moderation queue notifications,
-- actionable moderation messages, and realtime publication.

-- 1. Add the upload_submitted notification type used for moderator queue alerts.
alter table public.notifications
  drop constraint if exists notifications_notification_type_check;

alter table public.notifications
  add constraint notifications_notification_type_check
  check (
    notification_type in (
      'follow', 'like', 'review', 'upload_approved', 'upload_rejected',
      'report_submitted', 'report_update', 'verified', 'upload_submitted'
    )
  );

-- 2. Per-user notification preferences. Important account and moderation
-- notifications are always delivered; these control social activity only.
create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  likes_enabled boolean not null default true,
  follows_enabled boolean not null default true,
  reviews_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;

drop policy if exists notification_preferences_own on public.notification_preferences;
create policy notification_preferences_own on public.notification_preferences
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

grant select, insert, update on public.notification_preferences to authenticated;

-- Give existing accounts a preferences row so the settings UI has defaults.
insert into public.notification_preferences (user_id)
select p.user_id
from public.profiles p
on conflict (user_id) do nothing;

-- 3. Respect preferences in social notification triggers.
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

  if not coalesce((
    select np.follows_enabled
    from public.notification_preferences np
    where np.user_id = new.following_id
  ), true) then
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

  if not coalesce((
    select np.likes_enabled
    from public.notification_preferences np
    where np.user_id = work_owner
  ), true) then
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

revoke all on function public.notify_new_like() from public, anon, authenticated;

create or replace function public.notify_new_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  work_owner uuid;
begin
  select uploaded_by into work_owner
  from public.works
  where id = new.work_id;

  if work_owner is null or work_owner = new.user_id
    or public.is_blocked_between(new.user_id, work_owner) then
    return new;
  end if;

  if not coalesce((
    select np.reviews_enabled
    from public.notification_preferences np
    where np.user_id = work_owner
  ), true) then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.rating is not distinct from new.rating
      and old.body is not distinct from new.body then
      return new;
    end if;
  end if;

  insert into public.notifications (user_id, actor_id, notification_type, message, href)
  values (
    work_owner,
    new.user_id,
    'review',
    'Someone left feedback on your book.',
    '/works/' || new.work_id::text || '#reviews'
  );
  return new;
end;
$$;

-- Stop edit-triggered review notifications. Only a new review notifies the author.
drop trigger if exists notify_review_updated on public.reviews;

-- 4. Make moderation outcomes actionable by including the moderator note.
create or replace function public.notify_upload_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  upload_title text;
  note_excerpt text;
  notification_message text;
begin
  if old.status is not distinct from new.status
    or new.status not in ('approved', 'rejected') then
    return new;
  end if;

  upload_title := coalesce(nullif(trim(new.title), ''), 'Untitled book');
  note_excerpt := left(regexp_replace(coalesce(new.reviewer_note, ''), '\s+', ' ', 'g'), 160);

  if new.status = 'approved' then
    notification_message := format(
      'Your book submission “%s” was approved and published.',
      left(upload_title, 120)
    );
  elsif note_excerpt <> '' then
    notification_message := format(
      'Your book submission “%s” was rejected: %s',
      left(upload_title, 90),
      note_excerpt
    );
  else
    notification_message := format(
      'Your book submission “%s” was rejected. Check your upload page for details.',
      left(upload_title, 120)
    );
  end if;

  insert into public.notifications (user_id, notification_type, message, href)
  values (
    new.user_id,
    case when new.status = 'approved' then 'upload_approved' else 'upload_rejected' end,
    left(trim(notification_message), 300),
    case
      when new.resulting_work_id is not null then '/works/' || new.resulting_work_id::text
      else '/upload'
    end
  );
  return new;
end;
$$;

create or replace function public.notify_new_content_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  work_title text;
  report_label text;
begin
  work_title := 'a book';
  report_label := case
    when new.report_type = 'copyright' then 'copyright claim'
    else 'book report'
  end;

  select coalesce(nullif(trim(w.title), ''), 'a book')
  into work_title
  from public.works w
  where w.id = new.work_id;
  work_title := coalesce(work_title, 'a book');

  insert into public.notifications (user_id, actor_id, notification_type, message, href)
  select
    p.user_id,
    new.reporter_id,
    'report_submitted',
    left(
      format('A %s needs moderator review: “%s”.', report_label, left(work_title, 140)),
      300
    ),
    '/admin/reports'
  from public.profiles p
  where p.role in ('admin', 'moderator')
    and p.account_status = 'active';
  return new;
end;
$$;

create or replace function public.notify_report_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  work_title text;
  note_excerpt text;
  notification_message text;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;

  work_title := 'this book';
  note_excerpt := left(regexp_replace(coalesce(new.resolution_note, ''), '\s+', ' ', 'g'), 160);

  select coalesce(nullif(trim(w.title), ''), 'this book')
  into work_title
  from public.works w
  where w.id = new.work_id;
  work_title := coalesce(work_title, 'this book');

  if new.status = 'in_review' then
    notification_message := case
      when note_excerpt <> '' then format(
        'A moderator is reviewing your report on “%s”: %s',
        left(work_title, 100),
        note_excerpt
      )
      else format('A moderator is reviewing your report on “%s”.', left(work_title, 120))
    end;
  elsif new.status = 'resolved' then
    notification_message := case
      when note_excerpt <> '' then format(
        'A moderator resolved your report on “%s”: %s',
        left(work_title, 100),
        note_excerpt
      )
      else format('A moderator resolved your report on “%s”.', left(work_title, 120))
    end;
  elsif new.status = 'dismissed' then
    notification_message := case
      when note_excerpt <> '' then format(
        'A moderator closed your report on “%s”: %s',
        left(work_title, 100),
        note_excerpt
      )
      else format('A moderator closed your report on “%s”.', left(work_title, 120))
    end;
  else
    notification_message := 'Your report status changed.';
  end if;

  insert into public.notifications (user_id, notification_type, message, href)
  values (
    new.reporter_id,
    'report_update',
    left(trim(notification_message), 300),
    '/reports'
  );
  return new;
end;
$$;

-- 5. Notify active moderators and administrators when a new upload is submitted.
create or replace function public.notify_new_upload()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  upload_title text;
begin
  if new.status <> 'pending' then
    return new;
  end if;

  upload_title := coalesce(nullif(trim(new.title), ''), 'Untitled book');

  insert into public.notifications (
    user_id, actor_id, actor_name, notification_type, message, href
  )
  select
    p.user_id,
    new.user_id,
    coalesce(
      nullif(trim(uploader.display_name), ''),
      case when uploader.username is null then null else '@' || uploader.username end,
      'A reader'
    ),
    'upload_submitted',
    left(
      format('New book submission needs review: “%s”.', left(upload_title, 160)),
      300
    ),
    '/admin/uploads'
  from public.profiles p
  left join public.profiles uploader on uploader.user_id = new.user_id
  where p.role in ('admin', 'moderator')
    and p.account_status = 'active'
    and p.user_id <> new.user_id;

  return new;
end;
$$;

revoke all on function public.notify_new_upload() from public, anon, authenticated;

drop trigger if exists notify_new_upload_trigger on public.uploads;
create trigger notify_new_upload_trigger
after insert on public.uploads
for each row execute function public.notify_new_upload();

-- 6. Enable Supabase Realtime for the tables used by live notifications and
-- moderation queue badges. Safe to run more than once.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'notifications'
    ) then
      execute 'alter publication supabase_realtime add table public.notifications';
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'uploads'
    ) then
      execute 'alter publication supabase_realtime add table public.uploads';
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'content_reports'
    ) then
      execute 'alter publication supabase_realtime add table public.content_reports';
    end if;
  end if;
end;
$$;
