-- Release hardening: upload deduplication, abuse rate limits, and a durable
-- cleanup path for deleted book assets.
--
-- Instant publishing remains enabled by product decision. This migration adds
-- server-enforced limits so an active account cannot mass-upload, mass-report,
-- mass-review, mass-like, or mass-follow. Malware scanning of the original
-- private file is still an infrastructure/service responsibility; the reader
-- only ever renders escaped extracted text.

-- 1. Record a SHA-256 digest for each uploaded file. The browser computes it
-- before uploading, and the upload policy below requires it. A trigger blocks
-- the same account from uploading the same file again while an earlier copy is
-- pending or already published.
alter table public.uploads
  add column if not exists file_sha256 text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'uploads_file_sha256_check'
      and conrelid = 'public.uploads'::regclass
  ) then
    alter table public.uploads
      add constraint uploads_file_sha256_check
      check (file_sha256 is null or file_sha256 ~ '^[0-9a-f]{64}$');
  end if;
end;
$$;

create index if not exists uploads_user_file_sha_idx
  on public.uploads(user_id, file_sha256)
  where file_sha256 is not null;

-- 2. A private event ledger used by security-definer trigger functions. It has
-- no client grants or policies, so authenticated users cannot read or forge
-- events directly.
create table if not exists public.rate_limit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (char_length(action) between 1 and 80),
  created_at timestamptz not null default now()
);

create index if not exists rate_limit_events_lookup_idx
  on public.rate_limit_events(user_id, action, created_at desc);
create index if not exists rate_limit_events_created_at_idx
  on public.rate_limit_events(created_at);

alter table public.rate_limit_events enable row level security;
revoke all on public.rate_limit_events from anon, authenticated;

create or replace function public.consume_rate_limit(
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  recent_count integer;
begin
  -- Service-role jobs and migrations have no end-user identity.
  if current_user_id is null then
    return;
  end if;
  if not public.is_active_readit_user() then
    raise exception 'Your account cannot perform this action right now.'
      using errcode = '42501';
  end if;
  if p_action is null
    or char_length(p_action) not between 1 and 80
    or p_limit is null
    or p_limit < 1
    or p_window_seconds is null
    or p_window_seconds < 1 then
    raise exception 'The rate limit configuration is invalid.'
      using errcode = '22023';
  end if;

  -- The ledger is operational, not an audit log. Keep only recent evidence.
  delete from public.rate_limit_events
  where created_at < now() - interval '30 days';

  select count(*)::integer
  into recent_count
  from public.rate_limit_events e
  where e.user_id = current_user_id
    and e.action = p_action
    and e.created_at > now() - make_interval(secs => p_window_seconds);

  if recent_count >= p_limit then
    raise exception 'You are doing that too often. Please wait a while and try again.'
      using errcode = 'P0001';
  end if;

  insert into public.rate_limit_events (user_id, action)
  values (current_user_id, p_action);
end;
$$;

revoke all on function public.consume_rate_limit(text, integer, integer)
  from public, anon, authenticated;

-- Generic trigger: arguments are action name, maximum events, and window in
-- seconds. Trigger functions are invoked by PostgreSQL, not by clients.
create or replace function public.enforce_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.consume_rate_limit(
    tg_argv[0],
    tg_argv[1]::integer,
    tg_argv[2]::integer
  );
  return new;
end;
$$;

revoke all on function public.enforce_rate_limit() from public, anon, authenticated;

drop trigger if exists enforce_upload_rate_limit on public.uploads;
create trigger enforce_upload_rate_limit
before insert on public.uploads
for each row execute function public.enforce_rate_limit('upload.create', '10', '86400');

drop trigger if exists enforce_report_rate_limit on public.content_reports;
create trigger enforce_report_rate_limit
before insert on public.content_reports
for each row execute function public.enforce_rate_limit('report.create', '20', '86400');

drop trigger if exists enforce_review_rate_limit on public.reviews;
create trigger enforce_review_rate_limit
before insert on public.reviews
for each row execute function public.enforce_rate_limit('review.create', '30', '86400');

drop trigger if exists enforce_like_rate_limit on public.likes;
create trigger enforce_like_rate_limit
before insert on public.likes
for each row execute function public.enforce_rate_limit('like.create', '300', '86400');

drop trigger if exists enforce_follow_rate_limit on public.follows;
create trigger enforce_follow_rate_limit
before insert on public.follows
for each row execute function public.enforce_rate_limit('follow.create', '200', '86400');

create or replace function public.reject_duplicate_upload()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.file_sha256 is null then
    return new;
  end if;

  if exists (
    select 1
    from public.uploads u
    where u.user_id = new.user_id
      and u.file_sha256 = new.file_sha256
      and u.status in ('pending', 'approved')
  ) then
    raise exception 'This book file has already been uploaded. Open your existing submission instead of uploading it again.'
      using errcode = '23505';
  end if;

  return new;
end;
$$;

revoke all on function public.reject_duplicate_upload() from public, anon, authenticated;

drop trigger if exists check_duplicate_upload_insert on public.uploads;
create trigger check_duplicate_upload_insert
before insert on public.uploads
for each row execute function public.reject_duplicate_upload();

-- 3. Require the digest in the owner upload policy. Everything else matches
-- 202612210005_instant_book_publishing.sql.
drop policy if exists uploads_active_owner_insert on public.uploads;
create policy uploads_active_owner_insert on public.uploads
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and public.is_active_readit_user()
  and rights_confirmed
  and agreement_version = 'readit-upload-v2'
  and file_sha256 ~ '^[0-9a-f]{64}$'
  and file_path like ((select auth.uid())::text || '/%')
  and (
    cover_path is null
    or (
      cover_path like ((select auth.uid())::text || '/%')
      and cover_mime_type in ('image/jpeg', 'image/png', 'image/webp')
    )
  )
  and (cover_path is null) = (cover_mime_type is null)
  and status = 'pending'
  and scan_status = 'quarantined'
  and scan_completed_at is null
  and reviewer_id is null
  and resulting_work_id is null
);

-- 4. Structural content safety before any page becomes readable. This is not
-- a replacement for human moderation or an illegal-content classifier; it
-- blocks malformed text, invisible-text abuse, and bidirectional overrides
-- that can disguise what a reader sees.
create or replace function public.assert_safe_book_text(p_text text)
returns void
language plpgsql
immutable
security definer
set search_path = ''
as $$
declare
  normalized_text text := coalesce(p_text, '');
  invisible_count integer;
  forbidden_bidi text := chr(8234) || chr(8235) || chr(8236) || chr(8237)
    || chr(8238) || chr(8294) || chr(8295) || chr(8296) || chr(8297);
begin
  if translate(normalized_text, E'\n\r\t', '') ~ '[[:cntrl:]]' then
    raise exception 'This book contains unsupported control characters.'
      using errcode = '22023';
  end if;

  if normalized_text ~ ('[' || forbidden_bidi || ']') then
    raise exception 'This book contains text-direction characters that are not allowed.'
      using errcode = '22023';
  end if;

  invisible_count := length(normalized_text) - length(
    translate(normalized_text, chr(8203) || chr(8204) || chr(8205) || chr(65279), '')
  );
  if invisible_count > 0 and invisible_count * 100 > greatest(length(normalized_text), 1) then
    raise exception 'This book contains too many invisible characters.'
      using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.assert_safe_book_text(text) from public, anon, authenticated;

create or replace function public.validate_book_page_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_safe_book_text(new.content_html);
  return new;
end;
$$;

revoke all on function public.validate_book_page_content() from public, anon, authenticated;

drop trigger if exists validate_book_page_content_insert on public.pages;
create trigger validate_book_page_content_insert
before insert or update of content_html on public.pages
for each row execute function public.validate_book_page_content();

-- 5. Keep verification notification copy aligned with the badge policy.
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
      'Congratulations! Your account now has the ReadIt verified badge. It is a platform designation, not proof of identity.',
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

comment on column public.uploads.file_sha256 is
  'SHA-256 of the uploaded file, used for duplicate-upload detection.';

comment on table public.rate_limit_events is
  'Private operational ledger for server-enforced per-account action rate limits.';
