alter table public.works
  add column if not exists cover_url text;

alter table public.uploads
  add column if not exists cover_path text,
  add column if not exists cover_mime_type text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'uploads_cover_metadata_check'
      and conrelid = 'public.uploads'::regclass
  ) then
    alter table public.uploads
      add constraint uploads_cover_metadata_check
      check (
        (cover_path is null) = (cover_mime_type is null)
        and (
          cover_mime_type is null
          or cover_mime_type in ('image/jpeg', 'image/png', 'image/webp')
        )
      );
  end if;
end;
$$;

drop policy if exists uploads_verified_owner_insert on public.uploads;
create policy uploads_verified_owner_insert on public.uploads
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and public.is_verified_reader()
  and rights_confirmed
  and agreement_version = 'readit-upload-v1'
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
  and reviewer_id is null
  and resulting_work_id is null
);

insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
values (
  'book-covers-pending', 'book-covers-pending', false, 3145728,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
values (
  'book-covers', 'book-covers', true, 3145728,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = true,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists pending_book_cover_owner_insert on storage.objects;
create policy pending_book_cover_owner_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'book-covers-pending'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.is_verified_reader()
);

drop policy if exists pending_book_cover_owner_or_moderator_read on storage.objects;
create policy pending_book_cover_owner_or_moderator_read on storage.objects
for select to authenticated
using (
  bucket_id = 'book-covers-pending'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or public.is_readit_moderator()
  )
);

drop policy if exists pending_book_cover_untracked_owner_delete on storage.objects;
create policy pending_book_cover_untracked_owner_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'book-covers-pending'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.is_verified_reader()
  and not exists (
    select 1
    from public.uploads u
    where u.cover_path = name
      and u.user_id = (select auth.uid())
  )
);

drop policy if exists pending_book_cover_moderator_delete on storage.objects;
create policy pending_book_cover_moderator_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'book-covers-pending'
  and public.is_readit_moderator()
);

drop policy if exists approved_book_cover_public_read on storage.objects;
create policy approved_book_cover_public_read on storage.objects
for select to anon, authenticated
using (bucket_id = 'book-covers');

drop policy if exists approved_book_cover_moderator_insert on storage.objects;
create policy approved_book_cover_moderator_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'book-covers'
  and public.is_readit_moderator()
);

drop policy if exists approved_book_cover_moderator_delete on storage.objects;
create policy approved_book_cover_moderator_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'book-covers'
  and public.is_readit_moderator()
);

drop function if exists public.approve_book_upload(uuid, jsonb);

create function public.approve_book_upload(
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
  if upload_record.file_format <> 'txt' or not upload_record.rights_confirmed then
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

revoke all on function public.approve_book_upload(uuid, jsonb, text) from public, anon;
grant execute on function public.approve_book_upload(uuid, jsonb, text) to authenticated;
