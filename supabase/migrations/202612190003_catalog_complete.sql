-- Complete the book-only global catalog support.
--
-- External search remains read-only: no rows are added to works, authors,
-- editions, external_book_ids, or book_links until a signed-in verified reader
-- explicitly adds a book to ReadIt. The private book_search_cache table from
-- migration 14 is only a temporary response cache with an expiry timestamp.

alter table public.authors
  add column if not exists website text,
  add column if not exists wikidata_id text;

alter table public.works
  add column if not exists cover_source text,
  add column if not exists cover_attribution text;

alter table public.editions
  add column if not exists cover_source text,
  add column if not exists cover_attribution text;

grant select (website, wikidata_id) on public.authors to anon, authenticated;
grant select (cover_source, cover_attribution) on public.works to anon, authenticated;
grant select (cover_source, cover_attribution) on public.editions to anon, authenticated;

create table if not exists public.external_book_ids (
  work_id uuid not null references public.works(id) on delete cascade,
  source text not null check (source in ('openlibrary', 'googlebooks')),
  external_id text not null check (char_length(btrim(external_id)) between 1 and 120),
  created_at timestamptz not null default now(),
  primary key (work_id, source, external_id),
  constraint external_book_ids_source_external_unique unique (source, external_id)
);

create index if not exists external_book_ids_work_idx
  on public.external_book_ids (work_id);

insert into public.external_book_ids (work_id, source, external_id)
select w.id, w.external_source, w.external_id
from public.works w
where w.external_source is not null
  and w.external_id is not null
on conflict do nothing;

alter table public.external_book_ids enable row level security;

drop policy if exists external_book_ids_public_read on public.external_book_ids;
create policy external_book_ids_public_read on public.external_book_ids
for select to anon, authenticated
using (
  exists (
    select 1
    from public.works w
    where w.id = external_book_ids.work_id
      and w.status = 'published'
      and w.visibility = 'published'
  )
);

revoke all on public.external_book_ids from public, anon, authenticated;
grant select on public.external_book_ids to anon, authenticated;
grant all on public.external_book_ids to service_role;

create table if not exists public.book_links (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete cascade,
  type text not null check (type in ('read', 'buy', 'library')),
  provider text not null check (char_length(btrim(provider)) between 1 and 80),
  url text not null check (char_length(url) between 1 and 1000 and url ~* '^https?://'),
  label text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (work_id, type, provider, url)
);

create index if not exists book_links_work_idx
  on public.book_links (work_id, type, sort_order);

alter table public.book_links enable row level security;

drop policy if exists book_links_public_read on public.book_links;
create policy book_links_public_read on public.book_links
for select to anon, authenticated
using (
  exists (
    select 1
    from public.works w
    where w.id = book_links.work_id
      and w.status = 'published'
      and w.visibility = 'published'
  )
);

revoke all on public.book_links from public, anon, authenticated;
grant select on public.book_links to anon, authenticated;
grant all on public.book_links to service_role;

-- Search all readable metadata fields for books that are already in ReadIt.
-- Drop first so an earlier run of this migration can be re-applied after the
-- return table gains ISBN columns.
drop function if exists public.search_readit_works(text, integer);

create or replace function public.search_readit_works(
  p_query text,
  p_limit integer default 50
)
returns table (
  id uuid,
  title text,
  author_display text,
  description text,
  cover_url text,
  rating_avg numeric,
  rating_count integer,
  like_count integer,
  tts_allowed boolean,
  section text,
  source_type text,
  published_year integer,
  publisher text,
  language text,
  isbn_10 text,
  isbn_13 text,
  subjects text[],
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with params as (
    select
      trim(coalesce(p_query, '')) as raw_query,
      upper(regexp_replace(trim(coalesce(p_query, '')), '[[:space:]-]', '', 'g')) as compact_query,
      '%' || replace(replace(replace(trim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pattern,
      greatest(1, least(coalesce(p_limit, 50), 100)) as result_limit
  )
  select
    w.id,
    w.title,
    w.author_display,
    w.description,
    w.cover_url,
    w.rating_avg,
    w.rating_count,
    w.like_count,
    w.tts_allowed,
    w.section,
    w.source_type,
    w.published_year,
    w.publisher,
    w.language,
    w.isbn_10,
    w.isbn_13,
    w.subjects,
    w.created_at
  from public.works w
  cross join params p
  where p.raw_query <> ''
    and w.status = 'published'
    and w.visibility = 'published'
    and (
      w.title ilike p.pattern
      or coalesce(w.author_display, '') ilike p.pattern
      or coalesce(w.description, '') ilike p.pattern
      or coalesce(w.publisher, '') ilike p.pattern
      or coalesce(w.language, '') ilike p.pattern
      or array_to_string(coalesce(w.subjects, '{}'::text[]), ' ') ilike p.pattern
      or coalesce(w.isbn_10, '') ilike p.pattern
      or coalesce(w.isbn_13, '') ilike p.pattern
      or (
        p.compact_query ~ '^([0-9]{9}[0-9X]|[0-9]{13})$'
        and (
          upper(coalesce(w.isbn_10, '')) = p.compact_query
          or coalesce(w.isbn_13, '') = p.compact_query
        )
      )
      or coalesce(w.published_year::text, '') ilike p.pattern
    )
  order by
    (lower(w.title) = lower(p.raw_query)) desc,
    w.like_count desc,
    w.title
  limit (select result_limit from params);
$$;

revoke all on function public.search_readit_works(text, integer) from public;
grant execute on function public.search_readit_works(text, integer) to anon, authenticated;

-- Allow verified importers to copy an external cover into the public book-covers
-- bucket at catalog/<work_id>/cover.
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

drop policy if exists catalog_book_cover_owner_insert on storage.objects;
create policy catalog_book_cover_owner_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'book-covers'
  and (string_to_array(name, '/'))[1] = 'catalog'
  and array_length(string_to_array(name, '/'), 1) = 3
  and (string_to_array(name, '/'))[3] = 'cover'
  and public.is_verified_reader()
  and exists (
    select 1
    from public.works w
    where w.id::text = (string_to_array(name, '/'))[2]
      and w.source_type = 'external_catalog'
      and w.imported_by = (select auth.uid())
  )
);

drop policy if exists catalog_book_cover_owner_update on storage.objects;
create policy catalog_book_cover_owner_update on storage.objects
for update to authenticated
using (
  bucket_id = 'book-covers'
  and (string_to_array(name, '/'))[1] = 'catalog'
  and array_length(string_to_array(name, '/'), 1) = 3
  and (string_to_array(name, '/'))[3] = 'cover'
  and public.is_verified_reader()
  and exists (
    select 1
    from public.works w
    where w.id::text = (string_to_array(name, '/'))[2]
      and w.source_type = 'external_catalog'
      and w.imported_by = (select auth.uid())
  )
)
with check (
  bucket_id = 'book-covers'
  and (string_to_array(name, '/'))[1] = 'catalog'
  and array_length(string_to_array(name, '/'), 1) = 3
  and (string_to_array(name, '/'))[3] = 'cover'
  and public.is_verified_reader()
  and exists (
    select 1
    from public.works w
    where w.id::text = (string_to_array(name, '/'))[2]
      and w.source_type = 'external_catalog'
      and w.imported_by = (select auth.uid())
  )
);

create or replace function public.set_external_book_cover(
  p_work_id uuid,
  p_cover_url text,
  p_cover_source text,
  p_cover_attribution text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  v_url text := nullif(trim(p_cover_url), '');
  v_source text := left(nullif(trim(p_cover_source), ''), 120);
  v_attribution text := left(nullif(trim(p_cover_attribution), ''), 1000);
begin
  if current_user_id is null or not public.is_verified_reader() then
    raise exception 'Verify your email and sign in before updating a catalog cover.'
      using errcode = '42501';
  end if;

  if v_url is null or char_length(v_url) > 1000 or v_url !~* '^https?://' then
    raise exception 'Invalid cover URL.' using errcode = '22023';
  end if;

  if v_attribution is not null and v_attribution !~* '^https?://' then
    v_attribution := null;
  end if;

  if not exists (
    select 1
    from public.works w
    where w.id = p_work_id
      and w.source_type = 'external_catalog'
      and w.imported_by = current_user_id
  ) then
    raise exception 'You can only update covers for books you added.' using errcode = '42501';
  end if;

  update public.works
  set cover_url = v_url,
      cover_source = coalesce(v_source, cover_source),
      cover_attribution = coalesce(v_attribution, cover_attribution),
      updated_at = now()
  where id = p_work_id;

  update public.editions
  set cover_url = v_url,
      cover_source = coalesce(v_source, cover_source),
      cover_attribution = coalesce(v_attribution, cover_attribution),
      updated_at = now()
  where work_id = p_work_id
    and coalesce(isbn_13, '') = coalesce((
      select w.isbn_13 from public.works w where w.id = p_work_id
    ), '')
    and coalesce(isbn_10, '') = coalesce((
      select w.isbn_10 from public.works w where w.id = p_work_id
    ), '');
end;
$$;

revoke all on function public.set_external_book_cover(uuid, text, text, text) from public, anon;
grant execute on function public.set_external_book_cover(uuid, text, text, text) to authenticated;

create or replace function public.import_external_book(p_book jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  v_source text := nullif(trim(p_book ->> 'source'), '');
  v_external_id text := nullif(trim(p_book ->> 'external_id'), '');
  v_title text := nullif(trim(p_book ->> 'title'), '');
  v_subtitle text := nullif(trim(p_book ->> 'subtitle'), '');
  v_description text := nullif(trim(p_book ->> 'description'), '');
  v_cover_url text := nullif(trim(p_book ->> 'cover_url'), '');
  v_cover_source text := left(nullif(trim(p_book ->> 'cover_source'), ''), 120);
  v_cover_attribution text := left(nullif(trim(p_book ->> 'cover_attribution'), ''), 1000);
  v_external_url text := nullif(trim(p_book ->> 'external_url'), '');
  v_isbn_10 text := nullif(upper(trim(p_book ->> 'isbn_10')), '');
  v_isbn_13 text := nullif(trim(p_book ->> 'isbn_13'), '');
  v_publisher text := nullif(trim(p_book ->> 'publisher'), '');
  v_published_year integer;
  v_page_count integer;
  v_language text := nullif(trim(p_book ->> 'language'), '');
  v_format text := left(nullif(trim(p_book ->> 'format'), ''), 60);
  v_subjects text[] := '{}'::text[];
  v_author_names text[] := '{}'::text[];
  v_author_display text;
  v_work_id uuid;
  v_author_id uuid;
  v_author jsonb;
  v_author_name text;
  v_author_source text;
  v_author_external_id text;
  v_author_bio text;
  v_author_photo text;
  v_author_birth text;
  v_author_death text;
  v_author_website text;
  v_author_url text;
  v_author_wikidata text;
  v_position integer := 0;
  v_edition jsonb;
  v_edition_title text;
  v_edition_subtitle text;
  v_edition_publisher text;
  v_edition_year integer;
  v_edition_isbn_10 text;
  v_edition_isbn_13 text;
  v_edition_pages integer;
  v_edition_language text;
  v_edition_format text;
  v_edition_cover text;
  v_edition_cover_source text;
  v_edition_cover_attribution text;
  v_edition_source text;
  v_edition_external_id text;
  v_external_id_row jsonb;
  v_alt_source text;
  v_alt_external_id text;
  v_alt_index integer;
begin
  if current_user_id is null or not public.is_verified_reader() then
    raise exception 'Verify your email and sign in before adding books to ReadIt.'
      using errcode = '42501';
  end if;

  if jsonb_typeof(p_book) is distinct from 'object' then
    raise exception 'Book data must be a JSON object.' using errcode = '22023';
  end if;

  if v_source is null or v_source not in ('openlibrary', 'googlebooks') then
    raise exception 'Choose a supported external book source.' using errcode = '22023';
  end if;

  if v_external_id is null or v_external_id !~ '^[A-Za-z0-9_-]{1,120}$' then
    raise exception 'Choose a valid external book identifier.' using errcode = '22023';
  end if;

  if v_title is null or char_length(v_title) < 1 or char_length(v_title) > 300 then
    raise exception 'Book titles must be between 1 and 300 characters.' using errcode = '22023';
  end if;

  -- Serialize concurrent imports of the same external record so the catalog
  -- deduplication and author linking stay consistent.
  perform pg_advisory_xact_lock(hashtext('import_external_book:' || v_source || ':' || v_external_id)::bigint);

  if v_subtitle is not null then v_subtitle := left(v_subtitle, 300); end if;
  if v_description is not null then v_description := left(v_description, 20000); end if;
  if v_publisher is not null then v_publisher := left(v_publisher, 200); end if;
  if v_language is not null then v_language := left(v_language, 50); end if;
  if v_isbn_10 is not null and v_isbn_10 !~ '^[0-9]{9}[0-9X]$' then v_isbn_10 := null; end if;
  if v_isbn_13 is not null and v_isbn_13 !~ '^[0-9]{13}$' then v_isbn_13 := null; end if;
  if v_external_url is not null and (char_length(v_external_url) > 1000 or v_external_url !~* '^https?://') then
    v_external_url := null;
  end if;
  if v_cover_url is not null and (char_length(v_cover_url) > 1000 or v_cover_url !~* '^https?://') then
    v_cover_url := null;
  end if;
  if v_cover_attribution is not null and v_cover_attribution !~* '^https?://' then
    v_cover_attribution := null;
  end if;

  if p_book ->> 'published_year' ~ '^[0-9]{1,4}$' then
    v_published_year := (p_book ->> 'published_year')::integer;
    if v_published_year > 3000 then v_published_year := null; end if;
  end if;
  if p_book ->> 'page_count' ~ '^[0-9]{1,6}$' then
    v_page_count := (p_book ->> 'page_count')::integer;
    if v_page_count < 1 or v_page_count > 100000 then v_page_count := null; end if;
  end if;

  if jsonb_typeof(p_book -> 'subjects') = 'array' then
    select coalesce(array_agg(subject_name order by subject_name), '{}'::text[])
    into v_subjects
    from (
      select distinct left(trim(value), 120) as subject_name
      from jsonb_array_elements_text(p_book -> 'subjects') as subject(value)
      where length(trim(value)) > 0
      order by subject_name
      limit 20
    ) subjects;
  end if;

  if jsonb_typeof(p_book -> 'authors') = 'array' then
    select coalesce(array_agg(author_name order by author_order), '{}'::text[])
    into v_author_names
    from (
      select parsed.author_name, parsed.author_order
      from (
        select
          left(
            trim(
              case
                when jsonb_typeof(item.value) = 'string' then item.value #>> '{}'
                when jsonb_typeof(item.value) = 'object' then item.value ->> 'name'
                else null
              end
            ),
            200
          ) as author_name,
          item.ordinality as author_order
        from jsonb_array_elements(p_book -> 'authors') with ordinality as item(value, ordinality)
      ) parsed
      where parsed.author_name is not null and parsed.author_name <> ''
      order by parsed.author_order
      limit 20
    ) authors;
  end if;

  v_author_display := nullif(array_to_string(v_author_names, ', '), '');

  select id
  into v_work_id
  from public.works
  where external_source = v_source
    and external_id = v_external_id
  limit 1;

  if v_work_id is null and v_isbn_13 is not null then
    select id into v_work_id
    from public.works
    where isbn_13 = v_isbn_13
    limit 1;
  end if;

  if v_work_id is null and v_isbn_10 is not null then
    select id into v_work_id
    from public.works
    where isbn_10 = v_isbn_10
    limit 1;
  end if;

  if v_work_id is null and v_author_display is not null then
    select id into v_work_id
    from public.works
    where lower(btrim(title)) = lower(v_title)
      and lower(btrim(coalesce(author_display, ''))) = lower(v_author_display)
      and source_type = 'external_catalog'
      and (
        published_year is null
        or v_published_year is null
        or published_year = v_published_year
      )
    limit 1;
  end if;

  if v_work_id is not null then
    update public.works
    set external_source = coalesce(external_source, v_source),
        external_id = coalesce(external_id, v_external_id),
        isbn_10 = coalesce(isbn_10, v_isbn_10),
        isbn_13 = coalesce(isbn_13, v_isbn_13),
        publisher = coalesce(publisher, v_publisher),
        published_year = coalesce(published_year, v_published_year),
        page_count = coalesce(page_count, v_page_count),
        language = coalesce(language, v_language),
        subjects = case when coalesce(cardinality(subjects), 0) = 0 then v_subjects else subjects end,
        external_url = coalesce(external_url, v_external_url),
        cover_url = coalesce(cover_url, v_cover_url),
        cover_source = coalesce(cover_source, v_cover_source),
        cover_attribution = coalesce(cover_attribution, v_cover_attribution),
        updated_at = now()
    where id = v_work_id;
  else
    insert into public.works (
      title, subtitle, author_display, description, cover_url, section,
      source_type, status, visibility, uploaded_by, imported_by,
      copy_allowed, tts_allowed, external_source, external_id,
      isbn_10, isbn_13, publisher, published_year, page_count, language,
      subjects, external_url, cover_source, cover_attribution
    )
    values (
      v_title, v_subtitle, v_author_display, v_description, v_cover_url, null,
      'external_catalog', 'published', 'published', null, current_user_id,
      false, false, v_source, v_external_id,
      v_isbn_10, v_isbn_13, v_publisher, v_published_year, v_page_count,
      v_language, v_subjects, v_external_url, v_cover_source, v_cover_attribution
    )
    on conflict do nothing
    returning id into v_work_id;

    if v_work_id is null then
      select id into v_work_id
      from public.works
      where external_source = v_source
        and external_id = v_external_id
      limit 1;
    end if;

    if v_work_id is null then
      raise exception 'Could not create the catalog record.' using errcode = 'P0001';
    end if;
  end if;

  insert into public.external_book_ids (work_id, source, external_id)
  values (v_work_id, v_source, v_external_id)
  on conflict do nothing;

  if jsonb_typeof(p_book -> 'external_ids') = 'array' then
    for v_external_id_row in
      select value from jsonb_array_elements(p_book -> 'external_ids') limit 10
    loop
      if jsonb_typeof(v_external_id_row) = 'object' then
        v_alt_source := nullif(trim(v_external_id_row ->> 'source'), '');
        v_alt_external_id := nullif(trim(v_external_id_row ->> 'external_id'), '');
        if v_alt_source in ('openlibrary', 'googlebooks')
          and v_alt_external_id is not null
          and v_alt_external_id ~ '^[A-Za-z0-9_-]{1,120}$' then
          insert into public.external_book_ids (work_id, source, external_id)
          values (v_work_id, v_alt_source, v_alt_external_id)
          on conflict do nothing;
        end if;
      end if;
    end loop;
  end if;

  v_position := 0;

  if jsonb_typeof(p_book -> 'authors') = 'array' then
    for v_author in
      select item.value
      from jsonb_array_elements(p_book -> 'authors') with ordinality as item(value, ordinality)
      order by item.ordinality
      limit 20
    loop
      v_position := v_position + 1;

      v_author_name := left(
        trim(
          case
            when jsonb_typeof(v_author) = 'string' then v_author #>> '{}'
            when jsonb_typeof(v_author) = 'object' then v_author ->> 'name'
            else null
          end
        ),
        200
      );

      if v_author_name is null or v_author_name = '' then
        continue;
      end if;

      v_author_source := null;
      v_author_external_id := null;
      v_author_bio := null;
      v_author_photo := null;
      v_author_birth := null;
      v_author_death := null;
      v_author_website := null;
      v_author_url := null;
      v_author_wikidata := null;

      if jsonb_typeof(v_author) = 'object' then
        v_author_source := nullif(trim(v_author ->> 'source'), '');
        v_author_external_id := nullif(trim(v_author ->> 'external_id'), '');
        v_author_bio := left(nullif(trim(v_author ->> 'bio'), ''), 4000);
        v_author_photo := nullif(trim(coalesce(v_author ->> 'photo_url', v_author ->> 'photo')), '');
        v_author_birth := left(nullif(trim(v_author ->> 'birth_date'), ''), 50);
        v_author_death := left(nullif(trim(v_author ->> 'death_date'), ''), 50);
        v_author_website := nullif(trim(v_author ->> 'website'), '');
        v_author_url := nullif(trim(coalesce(v_author ->> 'url', v_author ->> 'external_url')), '');
        v_author_wikidata := left(nullif(trim(v_author ->> 'wikidata_id'), ''), 40);
      end if;

      if v_author_source is not null and v_author_source not in ('openlibrary', 'googlebooks') then
        v_author_source := null;
      end if;
      if v_author_external_id is null or v_author_external_id !~ '^[A-Za-z0-9_-]{1,120}$' then
        v_author_external_id := null;
      end if;
      if v_author_source is null or v_author_external_id is null then
        v_author_source := null;
        v_author_external_id := null;
      end if;
      if v_author_photo is not null
        and (char_length(v_author_photo) > 1000 or v_author_photo !~* '^https?://') then
        v_author_photo := null;
      end if;
      if v_author_website is not null
        and (char_length(v_author_website) > 1000 or v_author_website !~* '^https?://') then
        v_author_website := null;
      end if;
      if v_author_url is not null
        and (char_length(v_author_url) > 1000 or v_author_url !~* '^https?://') then
        v_author_url := null;
      end if;
      if v_author_wikidata is not null and v_author_wikidata !~ '^Q[0-9]+$' then
        v_author_wikidata := null;
      end if;

      v_author_id := null;

      if v_author_source is not null then
        select id into v_author_id
        from public.authors
        where external_source = v_author_source
          and external_id = v_author_external_id
        limit 1;
      end if;

      if v_author_id is null then
        select id into v_author_id
        from public.authors
        where normalized_name = lower(v_author_name)
        order by created_at
        limit 1;
      end if;

      if v_author_id is null then
        insert into public.authors (
          name, bio, photo_url, birth_date, death_date, website, external_url,
          external_source, external_id, wikidata_id
        )
        values (
          v_author_name, v_author_bio, v_author_photo, v_author_birth,
          v_author_death, v_author_website, v_author_url,
          v_author_source, v_author_external_id, v_author_wikidata
        )
        on conflict do nothing
        returning id into v_author_id;

        if v_author_id is null and v_author_source is not null then
          select id into v_author_id
          from public.authors
          where external_source = v_author_source
            and external_id = v_author_external_id
          limit 1;
        end if;

        if v_author_id is null then
          select id into v_author_id
          from public.authors
          where normalized_name = lower(v_author_name)
          order by created_at
          limit 1;
        end if;
      end if;

      if v_author_id is null then
        raise exception 'Could not create the author record.' using errcode = 'P0001';
      else
        update public.authors
        set bio = coalesce(bio, v_author_bio),
            photo_url = coalesce(photo_url, v_author_photo),
            birth_date = coalesce(birth_date, v_author_birth),
            death_date = coalesce(death_date, v_author_death),
            website = coalesce(website, v_author_website),
            external_url = coalesce(external_url, v_author_url),
            external_source = coalesce(external_source, v_author_source),
            external_id = coalesce(external_id, v_author_external_id),
            wikidata_id = coalesce(wikidata_id, v_author_wikidata),
            updated_at = now()
        where id = v_author_id;
      end if;

      insert into public.work_authors (work_id, author_id, role, position)
      values (v_work_id, v_author_id, 'author', v_position)
      on conflict (work_id, author_id, role) do nothing;
    end loop;
  end if;

  if jsonb_typeof(p_book -> 'editions') = 'array' then
    for v_edition in
      select value from jsonb_array_elements(p_book -> 'editions') limit 20
    loop
      if jsonb_typeof(v_edition) <> 'object' then
        continue;
      end if;
      v_edition_title := left(coalesce(nullif(trim(v_edition ->> 'title'), ''), v_title), 300);
      v_edition_subtitle := left(nullif(trim(v_edition ->> 'subtitle'), ''), 300);
      v_edition_publisher := left(nullif(trim(v_edition ->> 'publisher'), ''), 200);
      v_edition_language := left(nullif(trim(v_edition ->> 'language'), ''), 50);
      v_edition_format := left(nullif(trim(v_edition ->> 'format'), ''), 60);
      v_edition_cover := nullif(trim(v_edition ->> 'cover_url'), '');
      v_edition_cover_source := left(nullif(trim(v_edition ->> 'cover_source'), ''), 120);
      v_edition_cover_attribution := left(nullif(trim(v_edition ->> 'cover_attribution'), ''), 1000);
      v_edition_source := nullif(trim(v_edition ->> 'source'), '');
      v_edition_external_id := nullif(trim(v_edition ->> 'external_id'), '');
      v_edition_year := null;
      v_edition_pages := null;
      v_edition_isbn_10 := nullif(upper(trim(v_edition ->> 'isbn_10')), '');
      v_edition_isbn_13 := nullif(trim(v_edition ->> 'isbn_13'), '');

      if v_edition_source is null or v_edition_source not in ('openlibrary', 'googlebooks') then
        v_edition_source := v_source;
      end if;
      if v_edition_external_id is null or v_edition_external_id !~ '^[A-Za-z0-9_-]{1,120}$' then
        v_edition_external_id := null;
        v_edition_source := null;
      end if;
      if v_edition_external_id is null then
        v_edition_source := null;
      end if;
      if v_edition_isbn_10 is not null and v_edition_isbn_10 !~ '^[0-9]{9}[0-9X]$' then
        v_edition_isbn_10 := null;
      end if;
      if v_edition_isbn_13 is not null and v_edition_isbn_13 !~ '^[0-9]{13}$' then
        v_edition_isbn_13 := null;
      end if;
      if v_edition_cover is not null
        and (char_length(v_edition_cover) > 1000 or v_edition_cover !~* '^https?://') then
        v_edition_cover := null;
      end if;
      if v_edition_cover_attribution is not null
        and v_edition_cover_attribution !~* '^https?://' then
        v_edition_cover_attribution := null;
      end if;
      if v_edition ->> 'published_year' ~ '^[0-9]{1,4}$' then
        v_edition_year := (v_edition ->> 'published_year')::integer;
        if v_edition_year > 3000 then v_edition_year := null; end if;
      end if;
      if v_edition ->> 'page_count' ~ '^[0-9]{1,6}$' then
        v_edition_pages := (v_edition ->> 'page_count')::integer;
        if v_edition_pages < 1 or v_edition_pages > 100000 then v_edition_pages := null; end if;
      end if;

      insert into public.editions (
        work_id, title, subtitle, publisher, published_year, isbn_10, isbn_13,
        page_count, language, format, cover_url, cover_source, cover_attribution,
        external_source, external_id
      )
      values (
        v_work_id, v_edition_title, v_edition_subtitle, v_edition_publisher,
        v_edition_year, v_edition_isbn_10, v_edition_isbn_13, v_edition_pages,
        v_edition_language, v_edition_format, v_edition_cover,
        v_edition_cover_source, v_edition_cover_attribution,
        v_edition_source, v_edition_external_id
      )
      on conflict do nothing;
    end loop;
  end if;

  if not exists (
    select 1
    from public.editions
    where work_id = v_work_id
  ) then
    insert into public.editions (
      work_id, title, subtitle, publisher, published_year, isbn_10, isbn_13,
      page_count, language, format, cover_url, cover_source, cover_attribution,
      external_source, external_id
    )
    values (
      v_work_id, v_title, v_subtitle, v_publisher, v_published_year, v_isbn_10,
      v_isbn_13, v_page_count, v_language, v_format, v_cover_url,
      v_cover_source, v_cover_attribution, v_source, v_external_id
    )
    on conflict do nothing;
  end if;

  return v_work_id;
end;
$$;

revoke all on function public.import_external_book(jsonb) from public, anon;
grant execute on function public.import_external_book(jsonb) to authenticated;
