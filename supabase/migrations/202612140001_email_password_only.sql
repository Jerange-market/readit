-- ReadIt uses email + password sign-in only.
--
-- Supabase Auth reads enabled providers from the dashboard, not from this
-- database. To remove Google sign-in, open:
--   Supabase Dashboard > Authentication > Providers > Google
-- and disable it. Leave Email enabled and turn off every other external
-- provider (GitHub, Apple, Facebook, etc.) as well.
--
-- This trigger is the database backstop. It refuses to create a new auth user
-- for any provider other than email, even if a provider is enabled by mistake.
-- It does not delete accounts that already exist. See the audit query at the
-- bottom of this file.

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

comment on function public.enforce_email_password_signup() is
  'Rejects sign-ups from any auth provider other than email/password.';

revoke all on function public.enforce_email_password_signup()
  from public, anon, authenticated;

drop trigger if exists enforce_email_password_signup_before_insert on auth.users;
create trigger enforce_email_password_signup_before_insert
before insert on auth.users
for each row execute function public.enforce_email_password_signup();

-- Optional audit: list existing accounts that have a non-email identity.
-- Run this separately if you want to see who was created through Google or
-- another external provider:
--
-- select u.id, u.email, i.provider, i.created_at
-- from auth.identities i
-- join auth.users u on u.id = i.user_id
-- where lower(i.provider) <> 'email'
-- order by i.created_at;

-- Optional cleanup (keeps the accounts): this removes the Google/external
-- login method but leaves the email/password account and its data in place.
-- Anyone who only had that external login will need a password reset before
-- they can sign in again.
--
-- delete from auth.identities
-- where lower(provider) <> 'email';

-- Optional cleanup (deletes the accounts): this permanently deletes every auth
-- user that has a non-email identity. Deleting an auth user also deletes its
-- public.profiles row and any other rows that reference it. Only uncomment and
-- run this if you are sure those accounts have no data you need:
--
-- delete from auth.users u
-- where exists (
--   select 1 from auth.identities i
--   where i.user_id = u.id and lower(i.provider) <> 'email'
-- );
