alter table public.profiles
  add column if not exists role text not null default 'user',
  add column if not exists account_status text not null default 'active';

create table if not exists public.account_consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  consent_type text not null check (consent_type in ('age_confirmation', 'terms', 'privacy')),
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, consent_type, version)
);

alter table public.account_consents enable row level security;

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

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_account_status_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_account_status_check
      check (account_status in ('active', 'suspended'));
  end if;
end;
$$;

create unique index if not exists profiles_user_id_unique on public.profiles(user_id);
create unique index if not exists profiles_username_ci_unique on public.profiles(lower(username));

create or replace function public.create_profile_for_new_user()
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

  requested_username := base_username;
  while exists (
    select 1
    from public.profiles p
    where lower(p.username) = requested_username
  ) loop
    suffix := '_' || replace(left(new.id::text, 8), '-', '');
    requested_username := left(base_username, 30 - length(suffix)) || suffix;
  end loop;

  display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    requested_username
  );
  display_name := left(display_name, 120);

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
  on conflict (user_id) do update
  set
    username = public.profiles.username,
    display_name = coalesce(public.profiles.display_name, excluded.display_name),
    updated_at = now();

  return new;
exception
  when others then
    raise exception 'ReadIt could not create the account profile: %', SQLERRM;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists create_profile_after_signup on auth.users;
create trigger create_profile_after_signup
after insert on auth.users
for each row execute function public.create_profile_for_new_user();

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

    if terms_version not in (
      'readit-terms-2026-12-12',
      'readit-terms-2026-12-12-v2'
    ) then
      raise exception 'Acceptance of the current Terms of Use is required.'
        using errcode = '23514';
    end if;

    if privacy_version not in (
      'readit-privacy-2026-12-12',
      'readit-privacy-2026-12-12-v2'
    ) then
      raise exception 'Acceptance of the current Privacy Notice is required.'
        using errcode = '23514';
    end if;

    insert into public.account_consents (
      user_id,
      consent_type,
      version
    )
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
  if p_terms_version not in (
    'readit-terms-2026-12-12',
    'readit-terms-2026-12-12-v2'
  ) or p_privacy_version not in (
    'readit-privacy-2026-12-12',
    'readit-privacy-2026-12-12-v2'
  ) then
    raise exception 'Please review the current terms and privacy notice.'
      using errcode = '22023';
  end if;

  insert into public.account_consents (
    user_id,
    consent_type,
    version
  )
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
      select 1
      from public.account_consents c
      where c.user_id = (select auth.uid())
        and c.consent_type = 'age_confirmation'
        and c.version = 'age-13-v1'
    )
    and exists (
      select 1
      from public.account_consents c
      where c.user_id = (select auth.uid())
        and c.consent_type = 'terms'
        and c.version = p_terms_version
    )
    and exists (
      select 1
      from public.account_consents c
      where c.user_id = (select auth.uid())
        and c.consent_type = 'privacy'
        and c.version = p_privacy_version
    );
$$;

revoke all on function public.my_auth_consents_complete(text, text)
  from public, anon;
grant execute on function public.my_auth_consents_complete(text, text)
  to authenticated;
