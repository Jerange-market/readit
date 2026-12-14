create table if not exists public.reading_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  work_id uuid not null references public.works(id) on delete cascade,
  started_at timestamptz not null default now(),
  duration_seconds integer not null check (duration_seconds between 1 and 3600)
);

create index if not exists reading_sessions_user_started_idx
  on public.reading_sessions(user_id, started_at desc);

create table if not exists public.library_shelves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create unique index if not exists library_shelves_user_name_ci_unique
  on public.library_shelves(user_id, lower(name));

create table if not exists public.shelf_books (
  shelf_id uuid not null references public.library_shelves(id) on delete cascade,
  work_id uuid not null references public.works(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (shelf_id, work_id)
);

create table if not exists public.saved_quotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  work_id uuid not null references public.works(id) on delete cascade,
  quote_text text not null check (char_length(btrim(quote_text)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists saved_quotes_user_created_idx
  on public.saved_quotes(user_id, created_at desc);

alter table public.reading_sessions enable row level security;
alter table public.library_shelves enable row level security;
alter table public.shelf_books enable row level security;
alter table public.saved_quotes enable row level security;

drop policy if exists reading_sessions_own on public.reading_sessions;
create policy reading_sessions_own on public.reading_sessions
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists library_shelves_own on public.library_shelves;
create policy library_shelves_own on public.library_shelves
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists shelf_books_own on public.shelf_books;
create policy shelf_books_own on public.shelf_books
for all to authenticated
using (
  exists (
    select 1 from public.library_shelves shelf
    where shelf.id = shelf_books.shelf_id
      and shelf.user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.library_shelves shelf
    where shelf.id = shelf_books.shelf_id
      and shelf.user_id = (select auth.uid())
  )
);

drop policy if exists saved_quotes_own on public.saved_quotes;
create policy saved_quotes_own on public.saved_quotes
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

grant select, insert on public.reading_sessions to authenticated;
grant select, insert, update, delete on public.library_shelves to authenticated;
grant select, insert, delete on public.shelf_books to authenticated;
grant select, insert, update, delete on public.saved_quotes to authenticated;
