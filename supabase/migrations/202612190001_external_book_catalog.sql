-- External book/author catalog and global search support.
--
-- This migration is additive. It keeps the existing public.works catalog and
-- adds optional metadata, normalized authors/editions, and a private server-side
-- search cache. Imported books are metadata-only catalog records until a later
-- phase copies their covers into ReadIt storage.

create extension if not exists pg_trgm;

alter table public.works
  add column if not exists external_source text,
  add column if not exists external_id text,
  add column if not exists isbn_10 text,
  add column if not exists isbn_13 text,
  add column if not exists publisher text,
  add column if not exists published_year integer,
  add column if not exists page_count integer,
  add column if not exists language text,
  add column if not exists subjects text[] not null default '{}'::text[],
  add column if not exists external_url text,
  add column if not exists imported_by uuid references auth.users(id) on delete set null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'works_external_source_check'
      and conrelid = 'public.works'::regclass
  ) then
    alter table public.works
      add constraint works_external_source_check
      check (external_source is null or external_source in ('openlibrary', 'googlebooks'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'works_external_identity_pair_check'
      and conrelid = 'public.works'::regclass
  ) then
    alter table public.works
      add constraint works_external_identity_pair_check
      check ((external_source is null) = (external_id is null));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'works_published_year_check'
      and conrelid = 'public.works'::regclass
  ) then
    alter table public.works
      add constraint works_published_year_check
      check (published_year is null or published_year between 0 and 3000);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'works_page_count_check'
      and conrelid = 'public.works'::regclass
  ) then
    alter table public.works
      add constraint works_page_count_check
      check (page_count is null or page_count between 1 and 100000);
  end if;
end;
$$;

create unique index if not exists works_external_identity_unique
  on public.works (external_source, external_id)
  where external_source is not null and external_id is not null;

create index if not exists works_isbn_13_idx
  on public.works (isbn_13)
  where isbn_13 is not null;

create index if not exists works_isbn_10_idx
  on public.works (isbn_10)
  where isbn_10 is not null;

create index if not exists works_external_catalog_idx
  on public.works (source_type, title)
  where source_type = 'external_catalog';

create table if not exists public.authors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  normalized_name text generated always as (lower(btrim(name))) stored,
  bio text,
  photo_url text,
  birth_date text,
  death_date text,
  external_source text,
  external_id text,
  external_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint authors_external_source_check
    check (external_source is null or external_source in ('openlibrary', 'googlebooks')),
  constraint authors_external_identity_pair_check
    check ((external_source is null) = (external_id is null))
);

create unique index if not exists authors_external_identity_unique
  on public.authors (external_source, external_id)
  where external_source is not null and external_id is not null;

create index if not exists authors_normalized_name_idx
  on public.authors (normalized_name);

do $$
declare
  trgm_schema text;
begin
  select n.nspname
  into trgm_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pg_trgm';

  if trgm_schema is null then
    raise exception 'The pg_trgm extension is required for book catalog search.';
  end if;

  execute format(
    'create index if not exists works_title_trgm_idx on public.works using gin (title %I.gin_trgm_ops)',
    trgm_schema
  );
  execute format(
    'create index if not exists works_author_display_trgm_idx on public.works using gin (author_display %I.gin_trgm_ops)',
    trgm_schema
  );
  execute format(
    'create index if not exists authors_name_trgm_idx on public.authors using gin (name %I.gin_trgm_ops)',
    trgm_schema
  );
end;
$$;

create table if not exists public.work_authors (
  work_id uuid not null references public.works(id) on delete cascade,
  author_id uuid not null references public.authors(id) on delete cascade,
  role text not null default 'author'
    check (role in ('author', 'coauthor', 'editor', 'translator', 'illustrator')),
  position integer not null default 0 check (position >= 0),
  created_at timestamptz not null default now(),
  primary key (work_id, author_id, role)
);

create index if not exists work_authors_author_idx
  on public.work_authors (author_id);

create table if not exists public.editions (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 300),
  subtitle text,
  publisher text,
  published_year integer,
  isbn_10 text,
  isbn_13 text,
  page_count integer,
  language text,
  format text,
  cover_url text,
  external_source text,
  external_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint editions_external_source_check
    check (external_source is null or external_source in ('openlibrary', 'googlebooks')),
  constraint editions_external_identity_pair_check
    check ((external_source is null) = (external_id is null)),
  constraint editions_published_year_check
    check (published_year is null or published_year between 0 and 3000),
  constraint editions_page_count_check
    check (page_count is null or page_count between 1 and 100000)
);

create unique index if not exists editions_external_identity_unique
  on public.editions (external_source, external_id)
  where external_source is not null and external_id is not null;

create unique index if not exists editions_isbn_13_unique
  on public.editions (isbn_13)
  where isbn_13 is not null;

create unique index if not exists editions_isbn_10_unique
  on public.editions (isbn_10)
  where isbn_10 is not null;

create index if not exists editions_work_idx
  on public.editions (work_id);

create table if not exists public.book_search_cache (
  id uuid primary key default gen_random_uuid(),
  cache_key text not null unique,
  kind text not null check (kind in ('books', 'authors')),
  query text not null,
  payload jsonb not null,
  source text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists book_search_cache_expires_idx
  on public.book_search_cache (expires_at);

alter table public.authors enable row level security;
alter table public.work_authors enable row level security;
alter table public.editions enable row level security;
alter table public.book_search_cache enable row level security;

drop policy if exists authors_public_read on public.authors;
create policy authors_public_read on public.authors
for select to anon, authenticated
using (true);

drop policy if exists work_authors_public_read on public.work_authors;
create policy work_authors_public_read on public.work_authors
for select to anon, authenticated
using (
  exists (
    select 1
    from public.works w
    where w.id = work_authors.work_id
      and w.status = 'published'
      and w.visibility = 'published'
  )
);

drop policy if exists editions_public_read on public.editions;
create policy editions_public_read on public.editions
for select to anon, authenticated
using (
  exists (
    select 1
    from public.works w
    where w.id = editions.work_id
      and w.status = 'published'
      and w.visibility = 'published'
  )
);

revoke all on public.authors, public.work_authors, public.editions from public, anon, authenticated;
grant select on public.authors, public.work_authors, public.editions to anon, authenticated;
grant all on public.authors, public.work_authors, public.editions to service_role;
revoke all on public.book_search_cache from public, anon, authenticated;
grant all on public.book_search_cache to service_role;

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
  v_external_url text := nullif(trim(p_book ->> 'external_url'), '');
  v_isbn_10 text := nullif(upper(trim(p_book ->> 'isbn_10')), '');
  v_isbn_13 text := nullif(trim(p_book ->> 'isbn_13'), '');
  v_publisher text := nullif(trim(p_book ->> 'publisher'), '');
  v_published_year integer;
  v_page_count integer;
  v_language text := nullif(trim(p_book ->> 'language'), '');
  v_subjects text[] := '{}'::text[];
  v_author_names text[] := '{}'::text[];
  v_author_display text;
  v_work_id uuid;
  v_author_id uuid;
  v_author jsonb;
  v_author_name text;
  v_author_source text;
  v_author_external_id text;
  v_position integer := 0;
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
        updated_at = now()
    where id = v_work_id;
  else
    insert into public.works (
      title, subtitle, author_display, description, cover_url, section,
      source_type, status, visibility, uploaded_by, imported_by,
      copy_allowed, tts_allowed, external_source, external_id,
      isbn_10, isbn_13, publisher, published_year, page_count, language,
      subjects, external_url
    )
    values (
      v_title, v_subtitle, v_author_display, v_description, v_cover_url, null,
      'external_catalog', 'published', 'published', null, current_user_id,
      false, false, v_source, v_external_id,
      v_isbn_10, v_isbn_13, v_publisher, v_published_year, v_page_count,
      v_language, v_subjects, v_external_url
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

      v_author_source := case
        when jsonb_typeof(v_author) = 'object' then nullif(trim(v_author ->> 'source'), '')
        else null
      end;
      v_author_external_id := case
        when jsonb_typeof(v_author) = 'object' then nullif(trim(v_author ->> 'external_id'), '')
        else null
      end;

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
        insert into public.authors (name, external_source, external_id)
        values (v_author_name, v_author_source, v_author_external_id)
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
      elsif v_author_source is not null then
        update public.authors
        set external_source = coalesce(external_source, v_author_source),
            external_id = coalesce(external_id, v_author_external_id),
            updated_at = now()
        where id = v_author_id;
      end if;

      insert into public.work_authors (work_id, author_id, role, position)
      values (v_work_id, v_author_id, 'author', v_position)
      on conflict (work_id, author_id, role) do nothing;
    end loop;
  end if;

  if not exists (
    select 1
    from public.editions
    where (external_source = v_source and external_id = v_external_id)
      or (v_isbn_13 is not null and isbn_13 = v_isbn_13)
      or (v_isbn_10 is not null and isbn_10 = v_isbn_10)
  ) then
    insert into public.editions (
      work_id, title, subtitle, publisher, published_year, isbn_10, isbn_13,
      page_count, language, cover_url, external_source, external_id
    )
    values (
      v_work_id, v_title, v_subtitle, v_publisher, v_published_year, v_isbn_10,
      v_isbn_13, v_page_count, v_language, v_cover_url, v_source, v_external_id
    )
    on conflict do nothing;
  end if;

  return v_work_id;
end;
$$;

revoke all on function public.import_external_book(jsonb) from public, anon;
grant execute on function public.import_external_book(jsonb) to authenticated;
