alter table public.profiles
  add column if not exists role text not null default 'user';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_readit_role_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_readit_role_check
      check (role in ('user', 'moderator', 'admin'));
  end if;
end;
$$;

alter table public.works
  add column if not exists subtitle text,
  add column if not exists source_type text,
  add column if not exists rights_holder text,
  add column if not exists copy_allowed boolean not null default false,
  add column if not exists tts_allowed boolean not null default true,
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.is_readit_moderator()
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
      and p.role in ('admin', 'moderator')
  );
$$;

revoke all on function public.is_readit_moderator() from public, anon;
grant execute on function public.is_readit_moderator() to authenticated;

create table if not exists public.uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  author_display text,
  description text,
  rights_holder text not null check (length(trim(rights_holder)) between 1 and 160),
  file_path text not null unique,
  file_format text not null check (file_format = 'txt'),
  rights_confirmed boolean not null default false check (rights_confirmed),
  agreement_version text not null,
  accepted_at timestamptz not null default now(),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  reviewer_id uuid references auth.users(id),
  reviewer_note text,
  resulting_work_id uuid references public.works(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.uploads enable row level security;

drop policy if exists uploads_owner_or_moderator_read on public.uploads;
create policy uploads_owner_or_moderator_read on public.uploads
for select to authenticated
using (user_id = (select auth.uid()) or public.is_readit_moderator());

drop policy if exists uploads_verified_owner_insert on public.uploads;
create policy uploads_verified_owner_insert on public.uploads
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and public.is_verified_reader()
  and rights_confirmed
  and agreement_version = 'readit-upload-v1'
  and file_path like ((select auth.uid())::text || '/%')
  and status = 'pending'
  and reviewer_id is null
  and resulting_work_id is null
);

grant select, insert on public.uploads to authenticated;

drop policy if exists book_upload_owner_untracked_delete on storage.objects;
create policy book_upload_owner_untracked_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'book-uploads'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.is_verified_reader()
  and not exists (
    select 1
    from public.uploads u
    where u.file_path = name
      and u.user_id = (select auth.uid())
  )
);

insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
values (
  'book-uploads', 'book-uploads', false, 1048576, array['text/plain']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists book_upload_owner_insert on storage.objects;
create policy book_upload_owner_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'book-uploads'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.is_verified_reader()
);

drop policy if exists book_upload_owner_or_moderator_read on storage.objects;
create policy book_upload_owner_or_moderator_read on storage.objects
for select to authenticated
using (
  bucket_id = 'book-uploads'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or public.is_readit_moderator()
  )
);

create or replace function public.validate_reading_progress_page()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actual_work_id uuid;
begin
  select c.work_id
  into actual_work_id
  from public.pages p
  join public.chapters c on c.id = p.chapter_id
  where p.id = new.page_id
    and p.chapter_id = new.chapter_id;

  if actual_work_id is distinct from new.work_id then
    raise exception 'The selected page does not belong to this work and chapter.';
  end if;

  return new;
end;
$$;

drop trigger if exists reading_progress_page_matches_work on public.reading_progress;
create trigger reading_progress_page_matches_work
before insert or update on public.reading_progress
for each row execute function public.validate_reading_progress_page();

alter table public.movies enable row level security;
alter table public.movie_book_links enable row level security;

drop policy if exists movies_public_read on public.movies;
create policy movies_public_read on public.movies
for select to anon, authenticated using (true);

drop policy if exists movies_moderator_manage on public.movies;
create policy movies_moderator_manage on public.movies
for all to authenticated
using (public.is_readit_moderator())
with check (public.is_readit_moderator());

drop policy if exists movie_book_links_public_read on public.movie_book_links;
create policy movie_book_links_public_read on public.movie_book_links
for select to anon, authenticated
using (
  exists (
    select 1 from public.works w
    where w.id = movie_book_links.work_id
      and w.status = 'published'
      and w.visibility = 'published'
  )
);

drop policy if exists movie_book_links_moderator_manage on public.movie_book_links;
create policy movie_book_links_moderator_manage on public.movie_book_links
for all to authenticated
using (public.is_readit_moderator())
with check (public.is_readit_moderator());

grant insert, update, delete on public.movies to authenticated;
grant insert, update, delete on public.movie_book_links to authenticated;

drop policy if exists works_moderator_insert on public.works;
create policy works_moderator_insert on public.works
for insert to authenticated
with check (public.is_readit_moderator());

grant insert on public.works to authenticated;

drop policy if exists chapters_moderator_insert on public.chapters;
create policy chapters_moderator_insert on public.chapters
for insert to authenticated
with check (public.is_readit_moderator());

drop policy if exists pages_moderator_insert on public.pages;
create policy pages_moderator_insert on public.pages
for insert to authenticated
with check (public.is_readit_moderator());

grant insert on public.chapters, public.pages to authenticated;

create or replace function public.approve_book_upload(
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

  insert into public.works (
    title, author_display, description, section, source_type, rights_holder,
    status, visibility, uploaded_by, copy_allowed, tts_allowed
  )
  values (
    upload_record.title, upload_record.author_display, upload_record.description,
    'novels', 'user_upload', upload_record.rights_holder,
    'draft', 'draft', upload_record.user_id, false, true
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

create or replace function public.reject_book_upload(
  p_upload_id uuid,
  p_reviewer_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_readit_moderator() then
    raise exception 'Only moderators can reject uploads.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reviewer_note, ''))) = 0
    or length(p_reviewer_note) > 2000 then
    raise exception 'A rejection note of 1 to 2000 characters is required.';
  end if;

  update public.uploads
  set status = 'rejected',
      reviewer_id = (select auth.uid()),
      reviewer_note = trim(p_reviewer_note),
      updated_at = now()
  where id = p_upload_id
    and status = 'pending';

  if not found then
    raise exception 'This upload is not pending review.';
  end if;
end;
$$;

revoke all on function public.approve_book_upload(uuid, jsonb) from public, anon;
revoke all on function public.reject_book_upload(uuid, text) from public, anon;
grant execute on function public.approve_book_upload(uuid, jsonb) to authenticated;
grant execute on function public.reject_book_upload(uuid, text) to authenticated;
