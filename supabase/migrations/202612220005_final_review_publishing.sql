-- Controlled instant publishing with a lean author final-review step.
--
-- New uploads are private drafts. A server-side validation pass parses the file,
-- stores the formatted pages, runs basic local checks, and marks the upload
-- ready (or quarantined/pending with a reason). The author then confirms final
-- metadata, rights, Terms, and Privacy on the review page. Publishing is a fast
-- database transaction that reads only server-stored parsed pages.
--
-- The legacy `publish_my_upload`, `publish_my_formatted_upload`, and
-- `republish_my_upload` functions remain for historical rows, but their execute
-- grants are removed from authenticated users so a client cannot bypass review
-- by submitting arbitrary pages.

-- ---------------------------------------------------------------------------
-- 1. Upload staging columns and constraints
-- ---------------------------------------------------------------------------

alter table public.uploads
  add column if not exists subtitle text,
  add column if not exists language text not null default 'en',
  add column if not exists genre text not null default 'novels',
  add column if not exists original_file_name text,
  add column if not exists mime_type text,
  add column if not exists file_size_bytes bigint,
  add column if not exists scan_engine text not null default 'basic-local-v1',
  add column if not exists scan_reason text,
  add column if not exists parsed_page_count integer not null default 0,
  add column if not exists parsed_chapter_count integer not null default 0,
  add column if not exists parsed_metadata jsonb not null default '{}'::jsonb,
  add column if not exists parsed_pages jsonb not null default '[]'::jsonb,
  add column if not exists rights_confirmed_at timestamptz,
  add column if not exists terms_version text,
  add column if not exists privacy_version text,
  add column if not exists ready_at timestamptz,
  add column if not exists publish_requested_at timestamptz,
  add column if not exists published_at timestamptz,
  add column if not exists quarantine_reason text,
  add column if not exists duplicate_of uuid references public.uploads(id) on delete set null;

-- `agreement_version` is the existing upload agreement version column. It is
-- intentionally reused rather than duplicated as upload_agreement_version.

alter table public.uploads alter column scan_status set default 'pending';

alter table public.uploads drop constraint if exists uploads_status_check;
alter table public.uploads
  add constraint uploads_status_check check (
    status in (
      'draft', 'scanning', 'ready', 'published', 'quarantined',
      'pending', 'rejected', 'blocked', 'approved'
    )
  );

alter table public.uploads drop constraint if exists uploads_scan_status_check;
alter table public.uploads
  add constraint uploads_scan_status_check check (
    scan_status in (
      'pending', 'scanning', 'clean', 'failed',
      'quarantined', 'malicious', 'skipped'
    )
  );

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'uploads_parsed_pages_array_check'
      and conrelid = 'public.uploads'::regclass
  ) then
    alter table public.uploads
      add constraint uploads_parsed_pages_array_check
      check (jsonb_typeof(parsed_pages) = 'array');
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'uploads_parsed_metadata_object_check'
      and conrelid = 'public.uploads'::regclass
  ) then
    alter table public.uploads
      add constraint uploads_parsed_metadata_object_check
      check (jsonb_typeof(parsed_metadata) = 'object');
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'uploads_file_size_check'
      and conrelid = 'public.uploads'::regclass
  ) then
    alter table public.uploads
      add constraint uploads_file_size_check
      check (file_size_bytes is null or file_size_bytes between 1 and 10485760);
  end if;
end;
$$;

create index if not exists uploads_user_created_idx
  on public.uploads(user_id, created_at desc);
create index if not exists uploads_status_idx
  on public.uploads(status);
create index if not exists uploads_file_sha256_idx
  on public.uploads(file_sha256)
  where file_sha256 is not null;

comment on column public.uploads.parsed_pages is
  'Server-generated formatted pages. Publishing reads this column, never client-submitted pages.';
comment on column public.uploads.parsed_metadata is
  'Small review summary: chapters, first-page preview, parser warnings, and file details.';
comment on column public.uploads.rights_confirmed_at is
  'When the author confirmed rights on the final review page.';

create or replace function public.is_confirmed_active_readit_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.profiles p on p.user_id = u.id
    where u.id = (select auth.uid())
      and u.email_confirmed_at is not null
      and p.account_status = 'active'
  );
$$;

revoke all on function public.is_confirmed_active_readit_user() from public, anon;
grant execute on function public.is_confirmed_active_readit_user() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Upload event audit log
-- ---------------------------------------------------------------------------

create table if not exists public.upload_events (
  id bigint generated always as identity primary key,
  upload_id uuid not null references public.uploads(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (
    event_type in (
      'upload_created', 'validation_passed', 'validation_failed',
      'scan_started', 'scan_cleaned', 'scan_failed',
      'publish_requested', 'publish_succeeded', 'publish_blocked',
      'quarantined', 'pending_review', 'admin_override',
      'metadata_updated'
    )
  ),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists upload_events_upload_created_idx
  on public.upload_events(upload_id, created_at desc);
create index if not exists upload_events_type_created_idx
  on public.upload_events(event_type, created_at desc);

alter table public.upload_events enable row level security;
revoke all on public.upload_events from anon, authenticated;
grant select on public.upload_events to authenticated;

drop policy if exists upload_events_owner_or_moderator_read on public.upload_events;
create policy upload_events_owner_or_moderator_read on public.upload_events
for select to authenticated
using (
  public.is_readit_moderator()
  or exists (
    select 1
    from public.uploads u
    where u.id = upload_events.upload_id
      and u.user_id = (select auth.uid())
      and public.is_active_readit_user()
  )
);

create or replace function public.record_upload_lifecycle_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  reason text := left(coalesce(new.quarantine_reason, new.scan_reason, ''), 500);
  status_event text;
begin
  if tg_op = 'INSERT' then
    insert into public.upload_events (upload_id, actor_id, event_type, metadata)
    values (
      new.id, actor, 'upload_created',
      jsonb_build_object('status', new.status, 'scan_status', new.scan_status)
    );
    return new;
  end if;

  if new.scan_status is distinct from old.scan_status then
    insert into public.upload_events (upload_id, actor_id, event_type, metadata)
    values (
      new.id,
      actor,
      case new.scan_status
        when 'scanning' then 'scan_started'
        when 'clean' then 'scan_cleaned'
        when 'failed' then 'scan_failed'
        else 'scan_failed'
      end,
      jsonb_build_object(
        'from', old.scan_status,
        'to', new.scan_status,
        'engine', new.scan_engine,
        'reason', reason
      )
    );
  end if;

  if new.status is distinct from old.status then
    status_event := case new.status
      when 'ready' then 'validation_passed'
      when 'quarantined' then 'quarantined'
      when 'pending' then 'pending_review'
      when 'published' then 'publish_succeeded'
      when 'rejected' then 'publish_blocked'
      when 'blocked' then 'publish_blocked'
      else null
    end;
    if status_event is not null then
      insert into public.upload_events (upload_id, actor_id, event_type, metadata)
      values (
        new.id,
        actor,
        status_event,
        jsonb_build_object(
          'from', old.status,
          'to', new.status,
          'reason', reason
        )
      );
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.record_upload_lifecycle_event() from public, anon, authenticated;

drop trigger if exists record_upload_lifecycle_event_trigger on public.uploads;
create trigger record_upload_lifecycle_event_trigger
after insert or update of status, scan_status on public.uploads
for each row execute function public.record_upload_lifecycle_event();

-- ---------------------------------------------------------------------------
-- 3. Owner insert/update policies and private review access
-- ---------------------------------------------------------------------------

drop policy if exists uploads_active_owner_insert on public.uploads;
create policy uploads_active_owner_insert on public.uploads
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and public.is_confirmed_active_readit_user()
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
  and file_size_bytes between 1 and 10485760
  and (
    (file_format = 'txt' and mime_type = 'text/plain')
    or (file_format = 'pdf' and mime_type = 'application/pdf')
    or (
      file_format = 'docx'
      and mime_type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    )
  )
  and status = 'draft'
  and scan_status = 'pending'
  and scan_completed_at is null
  and reviewer_id is null
  and resulting_work_id is null
  and duplicate_of is null
  and published_at is null
  and rights_confirmed_at is null
  and terms_version is null
  and privacy_version is null
  and parsed_page_count = 0
  and parsed_chapter_count = 0
  and parsed_metadata = '{}'::jsonb
  and parsed_pages = '[]'::jsonb
);

drop policy if exists uploads_owner_update_safe_metadata on public.uploads;
create policy uploads_owner_update_safe_metadata on public.uploads
for update to authenticated
using (
  user_id = (select auth.uid())
  and public.is_active_readit_user()
  and status in ('draft', 'scanning', 'ready')
  and resulting_work_id is null
)
with check (
  user_id = (select auth.uid())
  and public.is_active_readit_user()
  and status in ('draft', 'scanning', 'ready')
  and resulting_work_id is null
  and (cover_path is null or cover_path like ((select auth.uid())::text || '/%'))
  and (cover_path is null) = (cover_mime_type is null)
);

grant update (title, subtitle, author_display, description, language, genre, cover_path, cover_mime_type)
  on public.uploads to authenticated;

drop policy if exists uploads_moderator_update on public.uploads;
create policy uploads_moderator_update on public.uploads
for update to authenticated
using (public.is_readit_moderator())
with check (public.is_readit_moderator());

-- Keep the legacy public cover policy valid for existing pending uploads.
-- New final-review publishing copies the cover with the server-only service role.
drop policy if exists upload_cover_owner_publish_insert on storage.objects;
create policy upload_cover_owner_publish_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'book-covers'
  and array_length(string_to_array(name, '/'), 1) = 2
  and (string_to_array(name, '/'))[2] = 'cover'
  and public.is_active_readit_user()
  and exists (
    select 1 from public.uploads u
    where u.id::text = (string_to_array(name, '/'))[1]
      and u.user_id = (select auth.uid())
      and u.status = 'pending'
  )
);

-- ---------------------------------------------------------------------------
-- 4. Rate limits for the new flow
-- ---------------------------------------------------------------------------

drop trigger if exists enforce_upload_rate_limit on public.uploads;
create trigger enforce_upload_rate_limit
before insert on public.uploads
for each row execute function public.enforce_rate_limit('upload.create', '5', '86400');

-- Duplicate files are now marked for review by the validation API instead of
-- being hard-rejected at insert time.
drop trigger if exists check_duplicate_upload_insert on public.uploads;

-- Called by the server validation route with the author's JWT. It rate-limits
-- validation attempts and marks the row as scanning before the file is parsed.
create or replace function public.begin_my_upload_validation(p_upload_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  upload_record public.uploads%rowtype;
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null or not public.is_confirmed_active_readit_user() then
    raise exception 'Confirm your email and sign in with an active account before validating a book.'
      using errcode = '42501';
  end if;

  select *
  into upload_record
  from public.uploads
  where id = p_upload_id
    and user_id = current_user_id
  for update;

  if not found then
    raise exception 'This upload could not be found.'
      using errcode = '42501';
  end if;
  if upload_record.status in ('published', 'approved') and upload_record.resulting_work_id is not null then
    return 'published';
  end if;
  if upload_record.status in ('blocked', 'rejected') then
    raise exception 'This upload is blocked or rejected. Contact ReadIt support or upload a corrected file.'
      using errcode = '42501';
  end if;
  if upload_record.status = 'scanning'
    and upload_record.updated_at > now() - interval '2 minutes' then
    return 'scanning';
  end if;

  perform public.consume_rate_limit('upload.validate', 20, 3600);

  update public.uploads
  set status = 'scanning',
      scan_status = 'scanning',
      scan_reason = null,
      quarantine_reason = null,
      duplicate_of = null,
      ready_at = null,
      updated_at = now()
  where id = upload_record.id;

  return 'started';
end;
$$;

revoke all on function public.begin_my_upload_validation(uuid) from public, anon;
grant execute on function public.begin_my_upload_validation(uuid) to authenticated;

create or replace function public.begin_my_republish(p_upload_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  upload_record public.uploads%rowtype;
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null or not public.is_confirmed_active_readit_user() then
    raise exception 'Confirm your email and sign in with an active account before updating a book.'
      using errcode = '42501';
  end if;

  select *
  into upload_record
  from public.uploads
  where id = p_upload_id
    and user_id = current_user_id;

  if not found then
    raise exception 'This upload could not be found.'
      using errcode = '42501';
  end if;
  if upload_record.status not in ('published', 'approved') or upload_record.resulting_work_id is null then
    raise exception 'Only a published book can be reformatted.'
      using errcode = '22023';
  end if;

  perform public.consume_rate_limit('republish.parse', 10, 3600);
end;
$$;

revoke all on function public.begin_my_republish(uuid) from public, anon;
grant execute on function public.begin_my_republish(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Fast publish gate
-- ---------------------------------------------------------------------------

create or replace function public.publish_my_reviewed_upload(
  p_upload_id uuid,
  p_cover_url text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  upload_record public.uploads%rowtype;
  current_user_id uuid := (select auth.uid());
  created_work_id uuid;
  page_count integer;
begin
  if current_user_id is null or not public.is_confirmed_active_readit_user() then
    raise exception 'Confirm your email and sign in with an active account before publishing a book.'
      using errcode = '42501';
  end if;

  select *
  into upload_record
  from public.uploads
  where id = p_upload_id
    and user_id = current_user_id
  for update;

  if not found then
    raise exception 'This upload could not be found.'
      using errcode = '42501';
  end if;

  -- Idempotent publish: a retry returns the existing work.
  if upload_record.status = 'published' and upload_record.resulting_work_id is not null then
    return upload_record.resulting_work_id;
  end if;
  if upload_record.status = 'approved' and upload_record.resulting_work_id is not null then
    return upload_record.resulting_work_id;
  end if;

  if upload_record.status = 'scanning' or upload_record.scan_status = 'scanning' then
    raise exception 'scan_in_progress' using errcode = 'P0002';
  end if;
  if upload_record.status <> 'ready' then
    raise exception 'This book is not ready to publish. Complete final review or resolve the review reason first.'
      using errcode = '22023';
  end if;
  if upload_record.scan_status <> 'clean' then
    raise exception 'This book has not passed the required validation scan.'
      using errcode = '22023';
  end if;
  if coalesce(upload_record.scan_engine, '') not in (
    'basic-local-v1', 'clamav-v1', 'virustotal-v1', 'manual-admin-v1'
  ) then
    raise exception 'The recorded scan engine is not accepted for publishing.'
      using errcode = '22023';
  end if;
  if upload_record.rights_confirmed_at is null or not upload_record.rights_confirmed then
    raise exception 'Confirm that you own this work or it is legally in the Public Domain.'
      using errcode = '22023';
  end if;
  if upload_record.terms_version is distinct from 'readit-terms-2026-12-12-v2'
    or upload_record.privacy_version is distinct from 'readit-privacy-2026-12-12-v2' then
    raise exception 'Accept the current Terms and Privacy Policy before publishing.'
      using errcode = '22023';
  end if;
  if upload_record.agreement_version is distinct from 'readit-upload-v2' then
    raise exception 'The upload agreement is out of date. Review and accept it again.'
      using errcode = '22023';
  end if;
  if upload_record.duplicate_of is not null then
    raise exception 'This file matches another upload and needs moderator review before publishing.'
      using errcode = '23505';
  end if;
  if jsonb_typeof(upload_record.parsed_pages) is distinct from 'array'
    or jsonb_array_length(upload_record.parsed_pages) = 0 then
    raise exception 'The parsed book pages are missing. Validate the file again.'
      using errcode = '22023';
  end if;
  page_count := jsonb_array_length(upload_record.parsed_pages);
  if page_count > 500 then
    raise exception 'The parsed book exceeds the 500-page limit.'
      using errcode = '22023';
  end if;
  if upload_record.cover_path is null and p_cover_url is not null then
    raise exception 'This upload did not include a book cover.'
      using errcode = '22023';
  end if;
  if upload_record.cover_path is not null and (
    p_cover_url is null
    or strpos(
      p_cover_url,
      '/storage/v1/object/public/book-covers/' || upload_record.id::text || '/cover'
    ) = 0
    or not exists (
      select 1
      from storage.objects o
      where o.bucket_id = 'book-covers'
        and o.name = upload_record.id::text || '/cover'
    )
  ) then
    raise exception 'The published book cover is missing.'
      using errcode = '22023';
  end if;

  perform public.consume_rate_limit('publish.attempt', 20, 3600);

  insert into public.upload_events (upload_id, actor_id, event_type, metadata)
  values (
    upload_record.id,
    current_user_id,
    'publish_requested',
    jsonb_build_object('page_count', page_count, 'scan_engine', upload_record.scan_engine)
  );

  insert into public.works (
    title, subtitle, author_display, description, section, language,
    source_type, rights_holder, status, visibility, uploaded_by,
    copy_allowed, tts_allowed, cover_url
  )
  values (
    upload_record.title,
    nullif(trim(upload_record.subtitle), ''),
    upload_record.author_display,
    upload_record.description,
    coalesce(nullif(trim(upload_record.genre), ''), 'novels'),
    coalesce(nullif(trim(upload_record.language), ''), 'en'),
    'user_upload',
    upload_record.rights_holder,
    'draft',
    'draft',
    upload_record.user_id,
    false,
    true,
    p_cover_url
  )
  returning id into created_work_id;

  perform public.insert_formatted_book_pages(created_work_id, upload_record.parsed_pages);

  update public.works
  set status = 'published',
      visibility = 'published',
      updated_at = now()
  where id = created_work_id;

  update public.uploads
  set status = 'published',
      published_at = now(),
      publish_requested_at = coalesce(publish_requested_at, now()),
      scan_completed_at = coalesce(scan_completed_at, now()),
      resulting_work_id = created_work_id,
      reviewer_id = null,
      reviewer_note = null,
      quarantine_reason = null,
      updated_at = now()
  where id = upload_record.id;

  return created_work_id;
end;
$$;

revoke all on function public.publish_my_reviewed_upload(uuid, text) from public, anon;
grant execute on function public.publish_my_reviewed_upload(uuid, text) to authenticated;

create or replace function public.republish_my_reviewed_upload(p_upload_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  upload_record public.uploads%rowtype;
  current_user_id uuid := (select auth.uid());
  target_work_id uuid;
begin
  if current_user_id is null or not public.is_confirmed_active_readit_user() then
    raise exception 'Confirm your email and sign in with an active account before updating a book.'
      using errcode = '42501';
  end if;

  select *
  into upload_record
  from public.uploads
  where id = p_upload_id
    and user_id = current_user_id
  for update;

  if not found then
    raise exception 'This upload could not be found.'
      using errcode = '42501';
  end if;
  target_work_id := upload_record.resulting_work_id;
  if upload_record.status not in ('published', 'approved') or target_work_id is null then
    raise exception 'Only a published book can be reformatted.'
      using errcode = '22023';
  end if;
  if jsonb_typeof(upload_record.parsed_pages) is distinct from 'array'
    or jsonb_array_length(upload_record.parsed_pages) = 0 then
    raise exception 'The parsed book pages are missing. Validate the file again.'
      using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.works w
    where w.id = target_work_id
      and w.uploaded_by = current_user_id
  ) then
    raise exception 'This published book is not available to update.'
      using errcode = '42501';
  end if;

  perform public.consume_rate_limit('republish.attempt', 10, 3600);

  delete from public.chapters where work_id = target_work_id;
  perform public.insert_formatted_book_pages(target_work_id, upload_record.parsed_pages);
  update public.works set updated_at = now() where id = target_work_id;

  insert into public.upload_events (upload_id, actor_id, event_type, metadata)
  values (
    upload_record.id,
    current_user_id,
    'publish_succeeded',
    jsonb_build_object('republish', true, 'work_id', target_work_id)
  );

  return target_work_id;
end;
$$;

revoke all on function public.republish_my_reviewed_upload(uuid) from public, anon;
grant execute on function public.republish_my_reviewed_upload(uuid) to authenticated;

-- Close the legacy bypass: old functions accepted pages from the client.
revoke execute on function public.publish_my_upload(uuid, jsonb, text) from authenticated;
revoke execute on function public.publish_my_formatted_upload(uuid, jsonb, text) from authenticated;
revoke execute on function public.republish_my_upload(uuid, jsonb) from authenticated;

-- ---------------------------------------------------------------------------
-- 6. Moderator override for duplicates/quarantine
-- ---------------------------------------------------------------------------

create or replace function public.admin_set_upload_status(
  p_upload_id uuid,
  p_status text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  upload_record public.uploads%rowtype;
  normalized_status text := lower(trim(coalesce(p_status, '')));
  normalized_note text := nullif(left(trim(coalesce(p_note, '')), 2000), '');
begin
  if not public.is_readit_moderator() then
    raise exception 'Only moderators can update an upload review status.'
      using errcode = '42501';
  end if;
  if normalized_status not in ('pending', 'ready', 'quarantined', 'rejected', 'blocked') then
    raise exception 'Choose a valid review status.'
      using errcode = '22023';
  end if;

  select *
  into upload_record
  from public.uploads
  where id = p_upload_id
  for update;
  if not found then
    raise exception 'This upload could not be found.'
      using errcode = 'P0002';
  end if;
  if upload_record.status in ('published', 'approved')
    and normalized_status not in ('pending', 'blocked') then
    raise exception 'A published book can only be sent back to review or blocked. Use the report/takedown controls for other changes.'
      using errcode = '22023';
  end if;
  if normalized_status = 'ready' and (
    upload_record.scan_status <> 'clean'
    or jsonb_typeof(upload_record.parsed_pages) is distinct from 'array'
    or jsonb_array_length(upload_record.parsed_pages) = 0
  ) then
    raise exception 'This upload must have a clean scan and parsed pages before it can be marked ready.'
      using errcode = '22023';
  end if;

  if normalized_status = 'blocked' and upload_record.resulting_work_id is not null then
    update public.works
    set status = 'withdrawn',
        visibility = 'private',
        updated_at = now()
    where id = upload_record.resulting_work_id;
  end if;

  update public.uploads
  set status = normalized_status,
      duplicate_of = case when normalized_status = 'ready' then null else duplicate_of end,
      quarantine_reason = case when normalized_status = 'ready' then null else coalesce(normalized_note, quarantine_reason) end,
      reviewer_note = coalesce(normalized_note, reviewer_note),
      reviewer_id = (select auth.uid()),
      ready_at = case when normalized_status = 'ready' then coalesce(ready_at, now()) else ready_at end,
      updated_at = now()
  where id = p_upload_id;

  insert into public.upload_events (upload_id, actor_id, event_type, metadata)
  values (
    p_upload_id,
    (select auth.uid()),
    'admin_override',
    jsonb_build_object(
      'from', upload_record.status,
      'to', normalized_status,
      'note', normalized_note
    )
  );
end;
$$;

revoke all on function public.admin_set_upload_status(uuid, text, text) from public, anon;
grant execute on function public.admin_set_upload_status(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Author notifications for the new statuses
-- ---------------------------------------------------------------------------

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
    or new.status not in ('published', 'approved', 'rejected', 'blocked') then
    return new;
  end if;

  upload_title := coalesce(nullif(trim(new.title), ''), 'Untitled book');
  note_excerpt := left(regexp_replace(coalesce(new.reviewer_note, new.quarantine_reason, ''), '\s+', ' ', 'g'), 160);

  if new.status in ('published', 'approved') then
    notification_message := format('Your book “%s” is published and ready to read.', left(upload_title, 120));
  elsif note_excerpt <> '' then
    notification_message := format('Your book “%s” was blocked: %s', left(upload_title, 90), note_excerpt);
  else
    notification_message := format('Your book “%s” was blocked. Check your upload page for details.', left(upload_title, 120));
  end if;

  insert into public.notifications (user_id, notification_type, message, href)
  values (
    new.user_id,
    case when new.status in ('published', 'approved') then 'upload_approved' else 'upload_rejected' end,
    left(trim(notification_message), 300),
    case
      when new.resulting_work_id is not null then '/works/' || new.resulting_work_id::text
      else '/upload'
    end
  );
  return new;
end;
$$;

revoke all on function public.notify_upload_status_change() from public, anon, authenticated;

-- Queue alerts fire when server validation moves a draft into pending or
-- quarantined, not for every clean upload.
create or replace function public.notify_new_upload()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  upload_title text;
begin
  if new.status not in ('pending', 'quarantined') then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then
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
      format(
        case
          when new.status = 'quarantined' then 'A book upload was quarantined and needs review: “%s”.'
          else 'A book upload needs review: “%s”.'
        end,
        left(upload_title, 160)
      ),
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
after insert or update of status on public.uploads
for each row execute function public.notify_new_upload();

comment on function public.publish_my_reviewed_upload(uuid, text) is
  'Fast, owner-only publish gate. Uses server-stored parsed_pages and enforces scan, rights, terms, duplicate, and rate-limit checks.';
comment on function public.admin_set_upload_status(uuid, text, text) is
  'Moderator override for duplicate, quarantine, pending, ready, rejected, and blocked upload states.';
