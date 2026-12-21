-- Instant book publishing.
-- Active accounts can upload and publish without a manual review or malware-scan gate.
-- Published books remain reportable and can still be withdrawn or moderated after publication.

alter table public.uploads
  drop constraint if exists uploads_scan_status_check,
  add constraint uploads_scan_status_check
    check (scan_status in ('quarantined', 'clean', 'malicious', 'skipped'));

update storage.buckets
set file_size_limit = 10485760
where id = 'book-uploads';

-- Upload rows: any active account can submit; verification is no longer a gate.
drop policy if exists uploads_verified_owner_insert on public.uploads;
drop policy if exists uploads_active_owner_insert on public.uploads;
create policy uploads_active_owner_insert on public.uploads
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and public.is_active_readit_user()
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

-- Private upload storage: active accounts can upload and clean up their own files.
drop policy if exists book_upload_owner_insert on storage.objects;
create policy book_upload_owner_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'book-uploads'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.is_active_readit_user()
);

drop policy if exists book_upload_owner_untracked_delete on storage.objects;
create policy book_upload_owner_untracked_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'book-uploads'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.is_active_readit_user()
  and not exists (
    select 1
    from public.uploads u
    where u.file_path = name
      and u.user_id = (select auth.uid())
  )
);

drop policy if exists pending_book_cover_owner_insert on storage.objects;
create policy pending_book_cover_owner_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'book-covers-pending'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.is_active_readit_user()
);

drop policy if exists pending_book_cover_untracked_owner_delete on storage.objects;
create policy pending_book_cover_untracked_owner_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'book-covers-pending'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.is_active_readit_user()
  and not exists (
    select 1
    from public.uploads u
    where u.cover_path = name
      and u.user_id = (select auth.uid())
  )
);

-- The uploader may copy their own pending cover into the public cover bucket.
drop policy if exists upload_cover_owner_publish_insert on storage.objects;
create policy upload_cover_owner_publish_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'book-covers'
  and array_length(string_to_array(name, '/'), 1) = 2
  and (string_to_array(name, '/'))[2] = 'cover'
  and public.is_active_readit_user()
  and exists (
    select 1
    from public.uploads u
    where u.id::text = (string_to_array(name, '/'))[1]
      and u.user_id = (select auth.uid())
      and u.status = 'pending'
  )
);

drop policy if exists upload_cover_owner_publish_update on storage.objects;
create policy upload_cover_owner_publish_update on storage.objects
for update to authenticated
using (
  bucket_id = 'book-covers'
  and array_length(string_to_array(name, '/'), 1) = 2
  and (string_to_array(name, '/'))[2] = 'cover'
  and public.is_active_readit_user()
  and exists (
    select 1
    from public.uploads u
    where u.id::text = (string_to_array(name, '/'))[1]
      and u.user_id = (select auth.uid())
      and u.status = 'pending'
  )
)
with check (
  bucket_id = 'book-covers'
  and array_length(string_to_array(name, '/'), 1) = 2
  and (string_to_array(name, '/'))[2] = 'cover'
  and public.is_active_readit_user()
  and exists (
    select 1
    from public.uploads u
    where u.id::text = (string_to_array(name, '/'))[1]
      and u.user_id = (select auth.uid())
      and u.status = 'pending'
  )
);

create or replace function public.publish_my_upload(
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
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null or not public.is_active_readit_user() then
    raise exception 'Sign in with an active account before publishing a book.'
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
  if upload_record.status = 'approved' and upload_record.resulting_work_id is not null then
    return upload_record.resulting_work_id;
  end if;
  if upload_record.status <> 'pending' then
    raise exception 'This upload is not available to publish.'
      using errcode = '22023';
  end if;
  if upload_record.file_format not in ('txt', 'pdf', 'docx')
    or not upload_record.rights_confirmed
    or upload_record.agreement_version <> 'readit-upload-v2' then
    raise exception 'The upload format, rights confirmation, or agreement is invalid.'
      using errcode = '22023';
  end if;
  if jsonb_typeof(p_pages) is distinct from 'array' then
    raise exception 'Upload content must be a JSON array of pages.'
      using errcode = '22023';
  end if;
  if jsonb_array_length(p_pages) = 0
    or jsonb_array_length(p_pages) > 500 then
    raise exception 'Upload content must contain between 1 and 500 pages.'
      using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_array_elements_text(p_pages) as page_text(content)
    where length(trim(page_text.content)) = 0
  ) then
    raise exception 'Upload content contains an empty page.'
      using errcode = '22023';
  end if;
  if (
    select coalesce(sum(length(page_text.content)), 0)
    from jsonb_array_elements_text(p_pages) as page_text(content)
  ) > 1000000 then
    raise exception 'Upload text exceeds the publishing limit.'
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
      scan_status = 'skipped',
      scan_completed_at = now(),
      reviewer_id = null,
      resulting_work_id = created_work_id,
      reviewer_note = null,
      updated_at = now()
  where id = p_upload_id;

  return created_work_id;
end;
$$;

revoke all on function public.publish_my_upload(uuid, jsonb, text) from public, anon;
grant execute on function public.publish_my_upload(uuid, jsonb, text) to authenticated;
