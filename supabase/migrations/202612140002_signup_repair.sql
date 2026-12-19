-- Repairs the signup path for ReadIt.
--
-- Apply this after the other pending migrations. It is also safe to run on a
-- database that only has the older auth migrations, so it can be used to stop
-- the "Database error saving new user" error immediately.
--
-- The two known causes this fixes:
--   1. The older consent trigger only accepted the v1 Terms/Privacy versions,
--      while the current signup form sends the v2 versions.
--   2. Old databases can have a legacy public.profiles.email column that is
--      NOT NULL, but the newer profile trigger does not write that column.

-- 1. Make sure the profile table has the columns and indexes the trigger needs.
alter table public.profiles
  add column if not exists role text not null default 'user',
  add column if not exists account_status text not null default 'active',
  add column if not exists is_private boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists profiles_user_id_unique
  on public.profiles(user_id);
create unique index if not exists profiles_username_ci_unique
  on public.profiles(lower(username));

-- 2. The app reads email addresses from auth.users, not public.profiles. If the
-- legacy column exists, make it optional instead of deleting existing data.
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'email'
  ) then
    execute 'alter table public.profiles alter column email drop not null';
  end if;
end;
$$;

-- 3. Ensure the consent table exists.
create table if not exists public.account_consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  consent_type text not null check (consent_type in ('age_confirmation', 'terms', 'privacy')),
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, consent_type, version)
);

alter table public.account_consents enable row level security;
revoke all on public.account_consents from anon, authenticated;

-- 4. Recreate the profile trigger with retry handling for duplicate usernames.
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
  has_email_column boolean;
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

  select exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'email'
  ) into has_email_column;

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
      if has_email_column then
        execute
          'insert into public.profiles (
             id, user_id, username, display_name, email, is_private,
             role, account_status, created_at, updated_at
           )
           values ($1, $1, $2, $3, $4, false, ''user'', ''active'', now(), now())
           on conflict (user_id) do nothing'
        using new.id, requested_username, display_name, new.email;
      else
        insert into public.profiles (
          id,
          user_id,
          username,
          display_name,
          is_private,
          role,
          account_status,
          created_at,
          updated_at
        )
        values (
          new.id,
          new.id,
          requested_username,
          display_name,
          false,
          'user',
          'active',
          now(),
          now()
        )
        on conflict (user_id) do nothing;
      end if;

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

-- Remove any older profile trigger and install only the repaired one.
drop trigger if exists create_profile_after_signup on auth.users;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- 5. Accept both the old and current Terms/Privacy versions during signup.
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
  provider text := lower(coalesce(nullif(new.raw_app_meta_data ->> 'provider', ''), 'email'));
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

-- 6. Keep the client consent RPCs aligned with both versions.
create or replace function public.record_my_auth_consents(
  p_terms_version text,
  p_privacy_version text,
  p_age_confirmed boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null then
    raise exception 'Sign in before recording account consent.'
      using errcode = '42501';
  end if;
  if p_age_confirmed is distinct from true then
    raise exception 'Age confirmation is required.'
      using errcode = '22023';
  end if;
  if p_terms_version is null or p_terms_version not in (
    'readit-terms-2026-12-12',
    'readit-terms-2026-12-12-v2'
  ) or p_privacy_version is null or p_privacy_version not in (
    'readit-privacy-2026-12-12',
    'readit-privacy-2026-12-12-v2'
  ) then
    raise exception 'Please review the current terms and privacy notice.'
      using errcode = '22023';
  end if;

  insert into public.account_consents (user_id, consent_type, version)
  values
    (current_user_id, 'age_confirmation', 'age-13-v1'),
    (current_user_id, 'terms', p_terms_version),
    (current_user_id, 'privacy', p_privacy_version)
  on conflict (user_id, consent_type, version) do nothing;
end;
$$;

revoke all on function public.record_my_auth_consents(text, text, boolean)
  from public, anon;
grant execute on function public.record_my_auth_consents(text, text, boolean)
  to authenticated;

create or replace function public.my_auth_consents_complete(
  p_terms_version text,
  p_privacy_version text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1 from public.account_consents c
      where c.user_id = (select auth.uid())
        and c.consent_type = 'age_confirmation'
        and c.version = 'age-13-v1'
    )
    and exists (
      select 1 from public.account_consents c
      where c.user_id = (select auth.uid())
        and c.consent_type = 'terms'
        and c.version = p_terms_version
    )
    and exists (
      select 1 from public.account_consents c
      where c.user_id = (select auth.uid())
        and c.consent_type = 'privacy'
        and c.version = p_privacy_version
    );
$$;

revoke all on function public.my_auth_consents_complete(text, text)
  from public, anon;
grant execute on function public.my_auth_consents_complete(text, text)
  to authenticated;

-- 7. Keep the email-only backstop from migration 12.
create or replace function public.enforce_email_password_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  provider text := lower(coalesce(nullif(new.raw_app_meta_data ->> 'provider', ''), 'email'));
begin
  if provider <> 'email' then
    raise exception 'ReadIt only supports email and password accounts.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_email_password_signup_before_insert on auth.users;
create trigger enforce_email_password_signup_before_insert
before insert on auth.users
for each row execute function public.enforce_email_password_signup();

revoke all on function public.enforce_email_password_signup()
  from public, anon, authenticated;
