-- App release announcements shown as in-app update prompts.
--
-- Administrators publish a version and short release notes. Installed desktop
-- and mobile apps compare the release version with their own version and prompt
-- users to update when a newer release exists. The web app also prompts open
-- sessions to reload after a newer web version is deployed.

create table if not exists public.app_releases (
  id uuid primary key default gen_random_uuid(),
  version text not null check (version ~ '^[0-9]+(\.[0-9]+){0,2}$'),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  notes text not null default '' check (char_length(notes) <= 4000),
  platform text not null default 'all' check (
    platform in ('all', 'web', 'windows', 'macos', 'linux', 'ios', 'android')
  ),
  download_url text check (download_url is null or download_url ~ '^https?://'),
  is_required boolean not null default false,
  published boolean not null default false,
  published_at timestamptz,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists app_releases_published_idx
  on public.app_releases (published, published_at desc);

alter table public.app_releases enable row level security;

drop policy if exists "Anyone can read published app releases" on public.app_releases;
create policy "Anyone can read published app releases"
  on public.app_releases
  for select
  to anon, authenticated
  using (published = true);

drop policy if exists "Administrators can read all app releases" on public.app_releases;
create policy "Administrators can read all app releases"
  on public.app_releases
  for select
  to authenticated
  using (public.is_readit_admin());

drop policy if exists "Administrators can create app releases" on public.app_releases;
create policy "Administrators can create app releases"
  on public.app_releases
  for insert
  to authenticated
  with check (public.is_readit_admin());

drop policy if exists "Administrators can update app releases" on public.app_releases;
create policy "Administrators can update app releases"
  on public.app_releases
  for update
  to authenticated
  using (public.is_readit_admin())
  with check (public.is_readit_admin());

drop policy if exists "Administrators can delete app releases" on public.app_releases;
create policy "Administrators can delete app releases"
  on public.app_releases
  for delete
  to authenticated
  using (public.is_readit_admin());

revoke all on table public.app_releases from anon, authenticated;
grant select (
  id, version, title, notes, platform, download_url, is_required,
  published, published_at, created_at, updated_at
) on table public.app_releases to anon, authenticated;
grant insert, update, delete on table public.app_releases to authenticated;

comment on table public.app_releases is
  'Administrator-managed release notes used by desktop, mobile, and web update prompts.';

notify pgrst, 'reload schema';
