alter table public.uploads
  drop constraint if exists uploads_file_format_check,
  add constraint uploads_file_format_check check (file_format in ('txt', 'pdf', 'docx')),
  add column if not exists scan_status text not null default 'quarantined',
  add column if not exists scan_completed_at timestamptz;

alter table public.uploads
  drop constraint if exists uploads_scan_status_check,
  add constraint uploads_scan_status_check
    check (scan_status in ('quarantined', 'clean', 'malicious'));

drop policy if exists uploads_verified_owner_insert on public.uploads;
create policy uploads_verified_owner_insert on public.uploads
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and public.is_verified_reader()
  and rights_confirmed
  and agreement_version = 'readit-upload-v2'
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

update storage.buckets
set allowed_mime_types = array[
  'text/plain',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
]
where id = 'book-uploads';

create or replace function public.record_upload_scan_result(
  p_upload_id uuid,
  p_scan_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the trusted scanning service can record scan results.'
      using errcode = '42501';
  end if;
  if p_scan_status not in ('clean', 'malicious') then
    raise exception 'The scan result must be clean or malicious.'
      using errcode = '22023';
  end if;

  update public.uploads
  set scan_status = p_scan_status,
      scan_completed_at = now(),
      status = case when p_scan_status = 'malicious' then 'rejected' else status end,
      reviewer_note = case
        when p_scan_status = 'malicious'
          then 'The uploaded file did not pass the security scan. Please contact ReadIt support if you believe this is an error.'
        else reviewer_note
      end,
      updated_at = now()
  where id = p_upload_id
    and status = 'pending'
    and scan_status = 'quarantined';

  if not found then
    raise exception 'This upload is not awaiting a scan result.'
      using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.record_upload_scan_result(uuid, text) from public, anon, authenticated;
grant execute on function public.record_upload_scan_result(uuid, text) to service_role;

create or replace function public.record_my_auth_consents(
  p_terms_version text,
  p_privacy_version text,
  p_age_confirmed boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null then
    raise exception 'Sign in before recording account consent.' using errcode = '42501';
  end if;
  if p_age_confirmed is distinct from true then
    raise exception 'Age confirmation is required.' using errcode = '22023';
  end if;
  if p_terms_version is distinct from 'readit-terms-2026-12-12-v2'
    or p_privacy_version is distinct from 'readit-privacy-2026-12-12-v2' then
    raise exception 'Please review the current terms and privacy notice.' using errcode = '22023';
  end if;

  insert into public.account_consents (user_id, consent_type, version)
  values
    (current_user_id, 'age_confirmation', 'age-13-v1'),
    (current_user_id, 'terms', p_terms_version),
    (current_user_id, 'privacy', p_privacy_version)
  on conflict (user_id, consent_type, version) do nothing;
end;
$$;

revoke all on function public.record_my_auth_consents(text, text, boolean) from public, anon;
grant execute on function public.record_my_auth_consents(text, text, boolean) to authenticated;

create or replace function public.record_email_signup_consents()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  signup_metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if coalesce(new.raw_app_meta_data ->> 'provider', 'email') = 'email' then
    if signup_metadata ->> 'age_confirmed' is distinct from 'true'
      or signup_metadata ->> 'terms_version' is distinct from 'readit-terms-2026-12-12-v2'
      or signup_metadata ->> 'privacy_version' is distinct from 'readit-privacy-2026-12-12-v2' then
      raise exception 'Age confirmation and acceptance of the current terms and privacy notice are required.'
        using errcode = '23514';
    end if;

    insert into public.account_consents (user_id, consent_type, version)
    values
      (new.id, 'age_confirmation', 'age-13-v1'),
      (new.id, 'terms', 'readit-terms-2026-12-12-v2'),
      (new.id, 'privacy', 'readit-privacy-2026-12-12-v2');
  end if;

  return new;
end;
$$;

revoke all on function public.record_email_signup_consents() from public, anon, authenticated;

create or replace function public.approve_book_upload(
  p_upload_id uuid,
  p_pages jsonb,
  p_cover_url text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  upload_record public.uploads%rowtype;
  created_work_id uuid;
  created_chapter_id uuid;
begin
  if not public.is_readit_moderator() then
    raise exception 'Only moderators can approve uploads.' using errcode = '42501';
  end if;

  select *
  into upload_record
  from public.uploads
  where id = p_upload_id
  for update;

  if not found or upload_record.status <> 'pending' then
    raise exception 'This upload is not pending review.';
  end if;
  if upload_record.scan_status <> 'clean' then
    raise exception 'This upload is quarantined until it passes a malware scan.';
  end if;
  if upload_record.file_format not in ('txt', 'pdf', 'docx')
    or not upload_record.rights_confirmed then
    raise exception 'The upload format or rights confirmation is invalid.';
  end if;
  if jsonb_typeof(p_pages) is distinct from 'array' then
    raise exception 'Upload content must be a JSON array of pages.';
  end if;
  if jsonb_array_length(p_pages) = 0
    or jsonb_array_length(p_pages) > 500 then
    raise exception 'Upload content must contain between 1 and 500 pages.';
  end if;
  if exists (
    select 1
    from jsonb_array_elements_text(p_pages) as page_text(content)
    where length(trim(page_text.content)) = 0
  ) then
    raise exception 'Upload content contains an empty page.';
  end if;
  if (
    select coalesce(sum(length(page_text.content)), 0)
    from jsonb_array_elements_text(p_pages) as page_text(content)
  ) > 1000000 then
    raise exception 'Upload text exceeds the review limit.';
  end if;
  if upload_record.cover_path is null and p_cover_url is not null then
    raise exception 'This submission did not include a book cover.';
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
    raise exception 'The approved book cover has not been copied to public storage.';
  end if;

  insert into public.works (
    title, author_display, description, section, source_type, rights_holder,
    status, visibility, uploaded_by, copy_allowed, tts_allowed, cover_url
  )
  values (
    upload_record.title, upload_record.author_display, upload_record.description,
    'novels', 'user_upload', upload_record.rights_holder,
    'draft', 'draft', upload_record.user_id, false, true, p_cover_url
  )
  returning id into created_work_id;

  insert into public.chapters (work_id, order_index, title)
  values (created_work_id, 1, 'Full text')
  returning id into created_chapter_id;

  insert into public.pages (chapter_id, order_index, content_html, word_count)
  select
    created_chapter_id,
    page_text.page_order::integer,
    replace(
      replace(
        replace(page_text.content, '&', '&amp;'),
        '<', '&lt;'
      ),
      '>', '&gt;'
    ),
    cardinality(regexp_split_to_array(trim(page_text.content), '\s+'))
  from jsonb_array_elements_text(p_pages) with ordinality
    as page_text(content, page_order);

  update public.works
  set status = 'published',
      visibility = 'published',
      updated_at = now()
  where id = created_work_id;

  update public.uploads
  set status = 'approved',
      reviewer_id = (select auth.uid()),
      resulting_work_id = created_work_id,
      reviewer_note = null,
      updated_at = now()
  where id = p_upload_id;

  return created_work_id;
end;
$$;

create or replace function public.update_my_published_work(
  p_work_id uuid,
  p_title text,
  p_author_display text,
  p_description text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_verified_reader() then
    raise exception 'Verify your email before editing a published book.'
      using errcode = '42501';
  end if;
  if length(trim(coalesce(p_title, ''))) not between 1 and 200
    or length(coalesce(p_author_display, '')) > 120
    or length(coalesce(p_description, '')) > 3000 then
    raise exception 'Book details are invalid or exceed the allowed length.'
      using errcode = '22023';
  end if;

  update public.works
  set title = trim(p_title),
      author_display = nullif(trim(p_author_display), ''),
      description = nullif(trim(p_description), ''),
      updated_at = now()
  where id = p_work_id
    and uploaded_by = (select auth.uid())
    and source_type = 'user_upload'
    and status = 'published'
    and visibility = 'published';

  if not found then
    raise exception 'This published book is not available to edit.'
      using errcode = '42501';
  end if;
end;
$$;

create or replace function public.withdraw_my_published_work(p_work_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_verified_reader() then
    raise exception 'Verify your email before withdrawing a published book.'
      using errcode = '42501';
  end if;

  update public.works
  set status = 'withdrawn',
      visibility = 'private',
      updated_at = now()
  where id = p_work_id
    and uploaded_by = (select auth.uid())
    and source_type = 'user_upload'
    and status = 'published'
    and visibility = 'published';

  if not found then
    raise exception 'This published book is not available to withdraw.'
      using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.update_my_published_work(uuid, text, text, text) from public, anon;
revoke all on function public.withdraw_my_published_work(uuid) from public, anon;
grant execute on function public.update_my_published_work(uuid, text, text, text) to authenticated;
grant execute on function public.withdraw_my_published_work(uuid) to authenticated;

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  report_type text not null check (report_type in ('content', 'copyright')),
  reason text not null check (reason in ('spam', 'harmful', 'misleading', 'other')),
  details text not null check (length(trim(details)) between 10 and 5000),
  claimant_name text,
  contact_email text,
  copyrighted_work_description text,
  source_url text,
  good_faith_confirmed boolean not null default false,
  electronic_signature text,
  status text not null default 'submitted'
    check (status in ('submitted', 'in_review', 'resolved', 'dismissed')),
  reviewer_id uuid references auth.users(id) on delete set null,
  resolution_note text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint content_reports_submission_fields_check check (
    (
      report_type = 'content'
      and claimant_name is null
      and contact_email is null
      and copyrighted_work_description is null
      and source_url is null
      and good_faith_confirmed = false
      and electronic_signature is null
    )
    or
    (
      report_type = 'copyright'
      and length(trim(coalesce(claimant_name, ''))) between 2 and 160
      and length(trim(coalesce(contact_email, ''))) between 3 and 320
      and position('@' in contact_email) > 1
      and length(trim(coalesce(copyrighted_work_description, ''))) between 10 and 3000
      and (source_url is null or length(trim(source_url)) <= 2000)
      and good_faith_confirmed
      and length(trim(coalesce(electronic_signature, ''))) between 2 and 160
    )
  )
);

create index if not exists content_reports_moderation_idx
  on public.content_reports(status, created_at);
create index if not exists content_reports_reporter_idx
  on public.content_reports(reporter_id, created_at desc);
create unique index if not exists content_reports_one_open_per_reporter_idx
  on public.content_reports(work_id, reporter_id, report_type)
  where status in ('submitted', 'in_review');

alter table public.content_reports enable row level security;

drop policy if exists content_reports_submit_verified on public.content_reports;
create policy content_reports_submit_verified on public.content_reports
for insert to authenticated
with check (
  reporter_id = (select auth.uid())
  and public.is_verified_reader()
  and status = 'submitted'
  and reviewer_id is null
  and reviewed_at is null
  and resolution_note is null
  and exists (
    select 1 from public.works w
    where w.id = content_reports.work_id
      and w.status = 'published'
      and w.visibility = 'published'
  )
);

drop policy if exists content_reports_reporter_or_moderator_read on public.content_reports;
create policy content_reports_reporter_or_moderator_read on public.content_reports
for select to authenticated
using (
  reporter_id = (select auth.uid())
  or public.is_readit_moderator()
);

grant select, insert on public.content_reports to authenticated;
revoke update, delete on public.content_reports from authenticated;

create or replace function public.update_content_report_status(
  p_report_id uuid,
  p_status text,
  p_resolution_note text,
  p_remove_work boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  report_record public.content_reports%rowtype;
begin
  if not public.is_readit_moderator() then
    raise exception 'Only moderators can update reports.'
      using errcode = '42501';
  end if;
  if p_status not in ('in_review', 'resolved', 'dismissed') then
    raise exception 'Choose a valid report status.'
      using errcode = '22023';
  end if;
  if length(coalesce(p_resolution_note, '')) > 2000
    or (p_status in ('resolved', 'dismissed') and length(trim(coalesce(p_resolution_note, ''))) = 0) then
    raise exception 'A resolution note of up to 2000 characters is required to close a report.'
      using errcode = '22023';
  end if;

  select *
  into report_record
  from public.content_reports
  where id = p_report_id
  for update;

  if not found or report_record.status in ('resolved', 'dismissed') then
    raise exception 'This report is no longer open.'
      using errcode = '22023';
  end if;
  if p_remove_work and p_status <> 'resolved' then
    raise exception 'Only a resolved report can withdraw a book.'
      using errcode = '22023';
  end if;

  if p_remove_work then
    update public.works
    set status = 'withdrawn',
        visibility = 'private',
        updated_at = now()
    where id = report_record.work_id;
  end if;

  update public.content_reports
  set status = p_status,
      reviewer_id = (select auth.uid()),
      resolution_note = nullif(trim(p_resolution_note), ''),
      reviewed_at = case when p_status in ('resolved', 'dismissed') then now() else null end,
      updated_at = now()
  where id = p_report_id;
end;
$$;

revoke all on function public.update_content_report_status(uuid, text, text, boolean) from public, anon;
grant execute on function public.update_content_report_status(uuid, text, text, boolean) to authenticated;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  notification_type text not null check (
    notification_type in (
      'follow', 'review', 'upload_approved', 'upload_rejected',
      'report_submitted', 'report_update'
    )
  ),
  message text not null check (length(trim(message)) between 1 and 300),
  href text not null check (href like '/%' and href not like '//%'),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists notifications_user_unread_idx
  on public.notifications(user_id, created_at desc)
  where read_at is null;
create index if not exists notifications_user_recent_idx
  on public.notifications(user_id, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists notifications_read_own on public.notifications;
create policy notifications_read_own on public.notifications
for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists notifications_delete_own on public.notifications;
create policy notifications_delete_own on public.notifications
for delete to authenticated
using (user_id = (select auth.uid()));

grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create or replace function public.notify_new_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_username text;
begin
  if new.follower_id = new.following_id then
    return new;
  end if;

  select username into actor_username
  from public.profiles
  where user_id = new.follower_id;

  insert into public.notifications (user_id, actor_id, notification_type, message, href)
  select
    new.following_id,
    new.follower_id,
    'follow',
    'Someone started following you.',
    case when actor_username is null then '/me' else '/u/' || actor_username end
  where not public.is_blocked_between(new.follower_id, new.following_id);

  return new;
end;
$$;

drop trigger if exists notify_new_follow_insert on public.follows;
create trigger notify_new_follow_insert
after insert on public.follows
for each row execute function public.notify_new_follow();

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

drop trigger if exists notify_new_review_insert on public.reviews;
create trigger notify_new_review_insert
after insert on public.reviews
for each row execute function public.notify_new_review();

drop trigger if exists notify_review_updated on public.reviews;
create trigger notify_review_updated
after update of rating, body on public.reviews
for each row execute function public.notify_new_review();

create or replace function public.notify_upload_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is not distinct from new.status
    or new.status not in ('approved', 'rejected') then
    return new;
  end if;

  insert into public.notifications (user_id, notification_type, message, href)
  values (
    new.user_id,
    case when new.status = 'approved' then 'upload_approved' else 'upload_rejected' end,
    case
      when new.status = 'approved' then 'Your book submission was approved.'
      else 'Your book submission needs attention. Check the moderator note.'
    end,
    case
      when new.resulting_work_id is not null then '/works/' || new.resulting_work_id::text
      else '/upload'
    end
  );
  return new;
end;
$$;

drop trigger if exists notify_upload_status_change_trigger on public.uploads;
create trigger notify_upload_status_change_trigger
after update of status on public.uploads
for each row execute function public.notify_upload_status_change();

create or replace function public.notify_new_content_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, actor_id, notification_type, message, href)
  select
    p.user_id,
    new.reporter_id,
    'report_submitted',
    case
      when new.report_type = 'copyright' then 'A copyright claim needs moderator review.'
      else 'A book report needs moderator review.'
    end,
    '/admin/reports'
  from public.profiles p
  where p.role in ('admin', 'moderator')
    and p.account_status = 'active';
  return new;
end;
$$;

drop trigger if exists notify_new_content_report_trigger on public.content_reports;
create trigger notify_new_content_report_trigger
after insert on public.content_reports
for each row execute function public.notify_new_content_report();

create or replace function public.notify_report_status_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is not distinct from new.status then
    return new;
  end if;

  insert into public.notifications (user_id, notification_type, message, href)
  values (
    new.reporter_id,
    'report_update',
    case
      when new.status = 'in_review' then 'A moderator is reviewing your report.'
      when new.status = 'resolved' then 'A moderator resolved your report. View the outcome.'
      when new.status = 'dismissed' then 'A moderator closed your report. View the outcome.'
      else 'Your report status changed.'
    end,
    '/reports'
  );
  return new;
end;
$$;

drop trigger if exists notify_report_status_change_trigger on public.content_reports;
create trigger notify_report_status_change_trigger
after update of status on public.content_reports
for each row execute function public.notify_report_status_change();
