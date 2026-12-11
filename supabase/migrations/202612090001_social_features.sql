create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  username text not null,
  display_name text,
  bio text,
  avatar_url text,
  is_private boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists user_id uuid references auth.users(id) on delete cascade,
  add column if not exists username text,
  add column if not exists display_name text,
  add column if not exists bio text,
  add column if not exists avatar_url text,
  add column if not exists is_private boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists profiles_user_id_unique on public.profiles(user_id);
create unique index if not exists profiles_username_ci_unique on public.profiles(lower(username));

update public.profiles p
set user_id = p.id
where p.user_id is null
  and exists (select 1 from auth.users u where u.id = p.id);

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'email'
  ) then
    execute
      'update public.profiles p set user_id = u.id ' ||
      'from auth.users u where p.user_id is null ' ||
      'and lower(p.email) = lower(u.email) ' ||
      'and not exists (select 1 from public.profiles existing where existing.user_id = u.id)';
  end if;
end;
$$;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_username text;
begin
  requested_username := lower(coalesce(
    new.raw_user_meta_data ->> 'username',
    split_part(new.email, '@', 1)
  ));

  if requested_username !~ '^[a-z0-9_]{3,30}$' then
    requested_username := 'reader_' || replace(left(new.id::text, 8), '-', '');
  end if;

  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'email'
  ) then
    execute
      'insert into public.profiles (id, user_id, username, display_name, email) ' ||
      'values ($1, $1, $2, $3, $4) on conflict (user_id) do nothing'
    using new.id, requested_username,
      coalesce(new.raw_user_meta_data ->> 'display_name', requested_username),
      new.email;
  else
    insert into public.profiles (id, user_id, username, display_name)
    values (
      new.id,
      new.id,
      requested_username,
      coalesce(new.raw_user_meta_data ->> 'display_name', requested_username)
    )
    on conflict (user_id) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists create_profile_after_signup on auth.users;
create trigger create_profile_after_signup
after insert on auth.users
for each row execute function public.create_profile_for_new_user();

create table if not exists public.follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references auth.users(id) on delete cascade,
  following_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint follows_not_self check (follower_id <> following_id),
  constraint follows_unique_pair unique (follower_id, following_id)
);

create table if not exists public.blocks (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint blocks_not_self check (blocker_id <> blocked_id),
  constraint blocks_unique_pair unique (blocker_id, blocked_id)
);

create or replace function public.is_blocked_between(first_user uuid, second_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select first_user is not null
    and second_user is not null
    and exists (
      select 1
      from public.blocks b
      where (b.blocker_id = first_user and b.blocked_id = second_user)
         or (b.blocker_id = second_user and b.blocked_id = first_user)
    );
$$;

create or replace function public.has_blocked(blocker uuid, target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select blocker is not null
    and target is not null
    and exists (
      select 1
      from public.blocks b
      where b.blocker_id = blocker and b.blocked_id = target
    );
$$;

create or replace function public.is_verified_reader()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    where u.id = (select auth.uid())
      and u.email_confirmed_at is not null
  );
$$;

alter table public.works
  add column if not exists uploaded_by uuid references auth.users(id) on delete set null,
  add column if not exists status text not null default 'published',
  add column if not exists visibility text not null default 'published',
  add column if not exists rating_avg numeric(3,2) not null default 0,
  add column if not exists rating_count integer not null default 0,
  add column if not exists like_count integer not null default 0,
  add column if not exists tts_allowed boolean not null default true,
  add column if not exists copy_allowed boolean not null default false;

alter table public.works alter column status set default 'draft';

create index if not exists works_public_catalog_idx
  on public.works(section, title)
  where status = 'published' and visibility = 'published';

create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete cascade,
  order_index integer not null,
  title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (work_id, order_index)
);

create table if not exists public.pages (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  order_index integer not null,
  content_html text not null,
  word_count integer,
  unique (chapter_id, order_index)
);

alter table public.chapters enable row level security;
alter table public.pages enable row level security;

drop policy if exists chapters_public_read on public.chapters;
create policy chapters_public_read on public.chapters
for select to anon, authenticated
using (
  exists (
    select 1 from public.works w
    where w.id = chapters.work_id
      and (
        (w.status = 'published' and w.visibility = 'published')
        or w.uploaded_by = (select auth.uid())
      )
  )
);

drop policy if exists pages_public_read on public.pages;
create policy pages_public_read on public.pages
for select to anon, authenticated
using (
  exists (
    select 1
    from public.chapters c
    join public.works w on w.id = c.work_id
    where c.id = pages.chapter_id
      and (
        (w.status = 'published' and w.visibility = 'published')
        or w.uploaded_by = (select auth.uid())
      )
  )
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  body text check (body is null or char_length(body) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (work_id, user_id)
);

create table if not exists public.likes (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (work_id, user_id)
);

create table if not exists public.reading_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  work_id uuid not null references public.works(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  page_id uuid not null references public.pages(id) on delete cascade,
  percent_complete numeric(5,2) not null default 0
    check (percent_complete between 0 and 100),
  last_read_at timestamptz not null default now(),
  unique (user_id, work_id)
);

create table if not exists public.movies (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  release_year integer,
  poster_url text,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.movie_book_links (
  id uuid primary key default gen_random_uuid(),
  movie_id uuid not null references public.movies(id) on delete cascade,
  work_id uuid not null references public.works(id) on delete cascade,
  relationship text not null default 'adaptation',
  created_at timestamptz not null default now(),
  unique (movie_id, work_id, relationship)
);

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique,
  description text
);

create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects(id) on delete cascade,
  name text not null,
  slug text not null,
  order_index integer not null default 0,
  unique (subject_id, slug)
);

create table if not exists public.education_resources (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.works(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  resource_type text not null default 'textbook',
  unique (work_id, topic_id)
);

create or replace function public.refresh_work_ratings(target_work_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.works
  set rating_avg = coalesce(
        (select round(avg(rating)::numeric, 2)
         from public.reviews
         where work_id = target_work_id and deleted_at is null),
        0
      ),
      rating_count = (
        select count(*)::integer
        from public.reviews
        where work_id = target_work_id and deleted_at is null
      )
  where id = target_work_id;
$$;

create or replace function public.refresh_work_likes(target_work_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.works
  set like_count = (
    select count(*)::integer from public.likes where work_id = target_work_id
  )
  where id = target_work_id;
$$;

create or replace function public.recalculate_review_aggregates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform public.refresh_work_ratings(old.work_id);
    return old;
  end if;

  perform public.refresh_work_ratings(new.work_id);
  if tg_op = 'UPDATE' and old.work_id <> new.work_id then
    perform public.refresh_work_ratings(old.work_id);
  end if;
  return new;
end;
$$;

create or replace function public.recalculate_like_aggregate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform public.refresh_work_likes(old.work_id);
    return old;
  end if;

  perform public.refresh_work_likes(new.work_id);
  if tg_op = 'UPDATE' and old.work_id <> new.work_id then
    perform public.refresh_work_likes(old.work_id);
  end if;
  return new;
end;
$$;

drop trigger if exists reviews_recalculate_aggregates on public.reviews;
create trigger reviews_recalculate_aggregates
after insert or update or delete on public.reviews
for each row execute function public.recalculate_review_aggregates();

drop trigger if exists likes_recalculate_aggregate on public.likes;
create trigger likes_recalculate_aggregate
after insert or update or delete on public.likes
for each row execute function public.recalculate_like_aggregate();

create or replace function public.search_catalog(search_text text)
returns table (
  result_type text,
  result_id uuid,
  title text,
  detail text,
  work_id uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
  select 'work'::text, w.id, w.title, coalesce(w.author_display, ''), w.id
  from public.works w
  where w.status = 'published'
    and w.visibility = 'published'
    and concat_ws(' ', w.title, w.author_display, w.description)
        ilike '%' || search_text || '%'

  union all

  select movie_result.result_type, movie_result.result_id,
         movie_result.title, movie_result.detail, movie_result.work_id
  from (
    select distinct on (m.id)
      'movie'::text as result_type, m.id as result_id, m.title,
      coalesce(m.release_year::text, '') as detail, l.work_id
    from public.movies m
    left join lateral (
      select l.work_id
      from public.movie_book_links l
      left join public.works linked_work on linked_work.id = l.work_id
      where l.movie_id = m.id
        and (
          linked_work.id is null or (
            linked_work.status = 'published' and linked_work.visibility = 'published'
          )
        )
      order by l.work_id
      limit 1
    ) l on true
    where m.title ilike '%' || search_text || '%'
    order by m.id
  ) movie_result

  union all

  select 'subject'::text, s.id, s.name, coalesce(s.description, ''), null::uuid
  from public.subjects s
  where concat_ws(' ', s.name, s.description) ilike '%' || search_text || '%'

  order by 1, 3
  limit 50;
$$;

alter table public.profiles enable row level security;
alter table public.follows enable row level security;
alter table public.blocks enable row level security;
alter table public.works enable row level security;
alter table public.reviews enable row level security;
alter table public.likes enable row level security;
alter table public.reading_progress enable row level security;

drop policy if exists profiles_public_read on public.profiles;
create policy profiles_public_read on public.profiles
for select to anon, authenticated
using (
  user_id = (select auth.uid())
  or public.has_blocked((select auth.uid()), user_id)
  or (
    coalesce(is_private, false) = false
    and not public.is_blocked_between((select auth.uid()), user_id)
  )
);

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists follows_read on public.follows;
create policy follows_read on public.follows
for select to anon, authenticated
using (
  follower_id = (select auth.uid())
  or following_id = (select auth.uid())
  or (
    exists (
      select 1 from public.profiles follower_profile
      where follower_profile.user_id = follows.follower_id
        and follower_profile.is_private = false
    )
    and exists (
      select 1 from public.profiles following_profile
      where following_profile.user_id = follows.following_id
        and following_profile.is_private = false
    )
  )
);

drop policy if exists follows_insert_own on public.follows;
create policy follows_insert_own on public.follows
for insert to authenticated
with check (
  follower_id = (select auth.uid())
  and follower_id <> following_id
  and public.is_verified_reader()
  and not public.is_blocked_between(follower_id, following_id)
);

drop policy if exists follows_delete_own on public.follows;
create policy follows_delete_own on public.follows
for delete to authenticated
using (follower_id = (select auth.uid()));

drop policy if exists blocks_read_own on public.blocks;
create policy blocks_read_own on public.blocks
for select to authenticated
using (blocker_id = (select auth.uid()));

drop policy if exists blocks_insert_own on public.blocks;
create policy blocks_insert_own on public.blocks
for insert to authenticated
with check (
  blocker_id = (select auth.uid())
  and blocker_id <> blocked_id
  and public.is_verified_reader()
);

drop policy if exists blocks_delete_own on public.blocks;
create policy blocks_delete_own on public.blocks
for delete to authenticated
using (blocker_id = (select auth.uid()));

drop policy if exists works_public_or_owner_read on public.works;
create policy works_public_or_owner_read on public.works
for select to anon, authenticated
using (
  (status = 'published' and visibility = 'published')
  or uploaded_by = (select auth.uid())
);

drop policy if exists reviews_public_read on public.reviews;
create policy reviews_public_read on public.reviews
for select to anon, authenticated
using (
  user_id = (select auth.uid())
  or (
    deleted_at is null
    and exists (
      select 1 from public.works w
      where w.id = work_id and w.status = 'published' and w.visibility = 'published'
    )
  )
);

drop policy if exists reviews_insert_own_non_author on public.reviews;
create policy reviews_insert_own_non_author on public.reviews
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and public.is_verified_reader()
  and exists (
    select 1 from public.works w
    where w.id = work_id
      and w.status = 'published'
      and w.visibility = 'published'
      and w.uploaded_by is distinct from (select auth.uid())
  )
);

drop policy if exists reviews_update_own_non_author on public.reviews;
create policy reviews_update_own_non_author on public.reviews
for update to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and public.is_verified_reader()
  and exists (
    select 1 from public.works w
    where w.id = work_id
      and w.status = 'published'
      and w.visibility = 'published'
      and w.uploaded_by is distinct from (select auth.uid())
  )
);

drop policy if exists reviews_delete_own on public.reviews;
create policy reviews_delete_own on public.reviews
for delete to authenticated
using (user_id = (select auth.uid()));

drop policy if exists likes_public_read on public.likes;
create policy likes_public_read on public.likes
for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.profiles p
    where p.user_id = likes.user_id
      and p.is_private = false
      and exists (
        select 1 from public.works w
        where w.id = likes.work_id and w.status = 'published' and w.visibility = 'published'
      )
  )
);

drop policy if exists likes_insert_own_non_author on public.likes;
create policy likes_insert_own_non_author on public.likes
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and public.is_verified_reader()
  and exists (
    select 1 from public.works w
    where w.id = work_id
      and w.status = 'published'
      and w.visibility = 'published'
      and w.uploaded_by is distinct from (select auth.uid())
  )
);

drop policy if exists likes_delete_own on public.likes;
create policy likes_delete_own on public.likes
for delete to authenticated
using (user_id = (select auth.uid()));

drop policy if exists reading_progress_own on public.reading_progress;
create policy reading_progress_own on public.reading_progress
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and public.is_verified_reader());

revoke select on public.profiles from anon, authenticated;
grant select (id, user_id, username, display_name, bio, avatar_url, is_private, created_at, updated_at)
  on public.profiles to anon, authenticated;
revoke update on public.profiles from authenticated;
grant update (display_name, bio, avatar_url, is_private, updated_at)
  on public.profiles to authenticated;

grant select on public.works, public.reviews, public.movies,
  public.movie_book_links, public.subjects, public.chapters, public.pages to anon, authenticated;
grant select on public.follows to anon, authenticated;
grant insert, delete on public.follows to authenticated;
grant select, insert, delete on public.blocks, public.likes to authenticated;
grant select, insert, update, delete on public.reviews to authenticated;
grant select, insert, update, delete on public.reading_progress to authenticated;
grant execute on function public.search_catalog(text) to anon, authenticated;
grant execute on function public.is_blocked_between(uuid, uuid) to anon, authenticated;
grant execute on function public.has_blocked(uuid, uuid) to anon, authenticated;
grant execute on function public.is_verified_reader() to authenticated;

