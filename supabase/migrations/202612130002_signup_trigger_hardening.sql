create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  username text not null,
  display_name text,
  bio text,
  avatar_url text,
  is_private boolean not null default false,
  role text not null default 'user',
  account_status text not null default 'active',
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
  add column if not exists role text not null default 'user',
  add column if not exists account_status text not null default 'active',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.account_consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  consent_type text not null check (consent_type in ('age_confirmation', 'terms', 'privacy')),
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, consent_type, version)
);

alter table public.account_consents enable row level security;

create unique index if not exists profiles_user_id_unique
  on public.profiles(user_id);
create unique index if not exists profiles_username_ci_unique
  on public.profiles(lower(username));

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  base_username text;
  requested_username text;
  suffix text;
  display_name text;
  attempt integer := 0;
  created_profile boolean := false;
begin
  base_username := lower(coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    split_part(coalesce(new.email, ''), '@', 1),
    'reader'
  ));
  base_username := regexp_replace(base_username, '[^a-z0-9_]', '_', 'g');
  base_username := regexp_replace(base_username, '_+', '_', 'g');
  base_username := trim(both '_' from base_username);
  base_username := left(base_username, 24);

  if base_username !~ '^[a-z0-9_]{3,30}$' then
    base_username := 'reader';
  end if;

  display_name := left(coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    base_username
  ), 120);

  loop
    if attempt = 0 then
      requested_username := base_username;
    else
      suffix := '_' || replace(left(new.id::text, 8), '-', '');
      if attempt > 1 then
        suffix := suffix || '_' || attempt::text;
      end if;
      requested_username := left(base_username, 30 - length(suffix)) || suffix;
    end if;

    begin
      insert into public.profiles (
        id,
        user_id,
        username,
        display_name,
        role,
        account_status
      )
      values (
        new.id,
        new.id,
        requested_username,
        display_name,
        'user',
        'active'
      )
      on conflict (user_id) do nothing;

      select exists (
        select 1 from public.profiles p where p.user_id = new.id
      ) into created_profile;
    exception
      when unique_violation then
        created_profile := false;
    end;

    if created_profile then
      return new;
    end if;

    attempt := attempt + 1;
    if attempt > 10 then
      raise exception 'Could not assign a unique profile username after several attempts.'
        using errcode = '23505';
    end if;
  end loop;
end;
$$;

drop trigger if exists create_profile_after_signup on auth.users;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.record_email_signup_consents()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  signup_metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  terms_version text;
  privacy_version text;
  provider text := coalesce(nullif(new.raw_app_meta_data ->> 'provider', ''), 'email');
begin
  if provider = 'email' then
    if signup_metadata ->> 'age_confirmed' is distinct from 'true' then
      raise exception 'Age confirmation is required.'
        using errcode = '23514';
    end if;

    terms_version := signup_metadata ->> 'terms_version';
    privacy_version := signup_metadata ->> 'privacy_version';

    if terms_version is null or terms_version not in (
      'readit-terms-2026-12-12',
      'readit-terms-2026-12-12-v2'
    ) then
      raise exception 'Terms acceptance is missing or outdated.'
        using errcode = '23514';
    end if;
    if privacy_version is null or privacy_version not in (
      'readit-privacy-2026-12-12',
      'readit-privacy-2026-12-12-v2'
    ) then
      raise exception 'Privacy acceptance is missing or outdated.'
        using errcode = '23514';
    end if;

    insert into public.account_consents (user_id, consent_type, version)
    values
      (new.id, 'age_confirmation', 'age-13-v1'),
      (new.id, 'terms', terms_version),
      (new.id, 'privacy', privacy_version)
    on conflict (user_id, consent_type, version) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists record_email_signup_consents_after_signup on auth.users;
create trigger record_email_signup_consents_after_signup
after insert on auth.users
for each row execute function public.record_email_signup_consents();

revoke all on function public.record_email_signup_consents()
  from public, anon, authenticated;
