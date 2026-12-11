alter table public.works
  add column if not exists cover_url text;

grant update (username) on table public.profiles to authenticated;
