-- Automatic book formatting, chapter detection, and pagination.
-- publish_my_upload now accepts pages with optional chapter metadata:
--   [{ "chapter_title": "Chapter One: The Unknown Number", "content": "..." }]
-- Legacy arrays of plain page strings still work and become one chapter.
-- republish_my_upload lets an uploader reformat an already-published upload.

create or replace function public.insert_formatted_book_pages(
  p_work_id uuid,
  p_pages jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  page_item jsonb;
  page_content text;
  page_chapter_title text;
  last_chapter_title text;
  current_chapter_id uuid;
  chapter_order integer := 0;
  page_order integer := 0;
  page_count integer := 0;
  total_characters bigint := 0;
begin
  if jsonb_typeof(p_pages) is distinct from 'array' then
    raise exception 'Book content must be a JSON array of pages.'
      using errcode = '22023';
  end if;

  page_count := jsonb_array_length(p_pages);
  if page_count = 0 or page_count > 500 then
    raise exception 'Book content must contain between 1 and 500 pages.'
      using errcode = '22023';
  end if;

  for page_item in select value from jsonb_array_elements(p_pages) loop
    if jsonb_typeof(page_item) = 'string' then
      page_content := trim(page_item #>> '{}');
      page_chapter_title := 'Full text';
    elsif jsonb_typeof(page_item) = 'object' then
      page_content := trim(coalesce(page_item ->> 'content', ''));
      page_chapter_title := nullif(trim(coalesce(page_item ->> 'chapter_title', '')), '');
    else
      raise exception 'Each book page must be text or a page object.'
        using errcode = '22023';
    end if;

    if page_content is null or length(page_content) = 0 then
      raise exception 'Book content contains an empty page.'
        using errcode = '22023';
    end if;

    total_characters := total_characters + length(page_content);
    if total_characters > 1000000 then
      raise exception 'Book text exceeds the publishing limit.'
        using errcode = '22023';
    end if;

    if current_chapter_id is null
      or page_chapter_title is distinct from last_chapter_title then
      chapter_order := chapter_order + 1;
      insert into public.chapters (work_id, order_index, title)
      values (p_work_id, chapter_order, page_chapter_title)
      returning id into current_chapter_id;
      last_chapter_title := page_chapter_title;
      page_order := 0;
    end if;

    page_order := page_order + 1;
    insert into public.pages (chapter_id, order_index, content_html, word_count)
    values (
      current_chapter_id,
      page_order,
      replace(
        replace(
          replace(page_content, '&', '&amp;'),
          '<', '&lt;'
        ),
        '>', '&gt;'
      ),
      cardinality(regexp_split_to_array(trim(page_content), '\s+'))
    );
  end loop;
end;
$$;

revoke all on function public.insert_formatted_book_pages(uuid, jsonb)
  from public, anon, authenticated;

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

  perform public.insert_formatted_book_pages(created_work_id, p_pages);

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

-- The app calls this version so an unapplied migration is detected before a
-- legacy publish function could store formatted page objects as JSON text.
create or replace function public.publish_my_formatted_upload(
  p_upload_id uuid,
  p_pages jsonb,
  p_cover_url text
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select public.publish_my_upload(p_upload_id, p_pages, p_cover_url);
$$;

revoke all on function public.publish_my_formatted_upload(uuid, jsonb, text) from public, anon;
grant execute on function public.publish_my_formatted_upload(uuid, jsonb, text) to authenticated;

create or replace function public.republish_my_upload(
  p_upload_id uuid,
  p_pages jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  upload_record public.uploads%rowtype;
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null or not public.is_active_readit_user() then
    raise exception 'Sign in with an active account before updating a book.'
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
  if upload_record.status <> 'approved' or upload_record.resulting_work_id is null then
    raise exception 'Only published uploads can be reformatted.'
      using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.works w
    where w.id = upload_record.resulting_work_id
      and w.uploaded_by = current_user_id
      and w.source_type = 'user_upload'
  ) then
    raise exception 'This published book is not available to reformat.'
      using errcode = '42501';
  end if;

  delete from public.chapters
  where work_id = upload_record.resulting_work_id;

  perform public.insert_formatted_book_pages(upload_record.resulting_work_id, p_pages);

  update public.works
  set updated_at = now()
  where id = upload_record.resulting_work_id;

  return upload_record.resulting_work_id;
end;
$$;

revoke all on function public.republish_my_upload(uuid, jsonb) from public, anon;
grant execute on function public.republish_my_upload(uuid, jsonb) to authenticated;
