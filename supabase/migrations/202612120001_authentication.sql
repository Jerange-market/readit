alter table public.profiles
  add column if not exists account_status text not null default 'active';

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

create table if not exists public.account_consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  consent_type text not null check (consent_type in ('age_confirmation', 'terms', 'privacy')),
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, consent_type, version)
);

alter table public.account_consents enable row level security;
revoke all on public.account_consents from anon, authenticated;

create or replace function public.is_active_readit_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = (select auth.uid())
      and p.account_status = 'active'
  );
$$;

revoke all on function public.is_active_readit_user() from public, anon;
grant execute on function public.is_active_readit_user() to authenticated;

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
    join public.profiles p on p.user_id = u.id
    where u.id = (select auth.uid())
      and u.email_confirmed_at is not null
      and p.account_status = 'active'
  );
$$;

revoke all on function public.is_verified_reader() from public, anon;
grant execute on function public.is_verified_reader() to authenticated;

create or replace function public.is_readit_moderator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.user_id = (select auth.uid())
      and p.account_status = 'active'
      and p.role in ('admin', 'moderator')
  );
$$;

revoke all on function public.is_readit_moderator() from public, anon;
grant execute on function public.is_readit_moderator() to authenticated;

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
    raise exception 'Sign in before recording account consent.' using errcode = '42501';
  end if;
  if p_age_confirmed is distinct from true then
    raise exception 'Age confirmation is required.' using errcode = '22023';
  end if;
  if p_terms_version is distinct from 'readit-terms-2026-12-12'
    or p_privacy_version is distinct from 'readit-privacy-2026-12-12' then
    raise exception 'Please review the current terms and privacy notice.' using errcode = '22023';
  end if;

  insert into public.account_consents (user_id, consent_type, version)
  values
    (current_user_id, 'age_confirmation', 'age-13-v1'),
    (current_user_id, 'terms', p_terms_version),
    (current_user_id, 'privacy', p_privacy_version)
  on conflict (user_id, consent_type, version) do nothing;
end;
$$;

revoke all on function public.record_my_auth_consents(text, text, boolean) from public, anon;
grant execute on function public.record_my_auth_consents(text, text, boolean) to authenticated;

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

revoke all on function public.my_auth_consents_complete(text, text) from public, anon;
grant execute on function public.my_auth_consents_complete(text, text) to authenticated;

create or replace function public.record_email_signup_consents()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  signup_metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if coalesce(new.raw_app_meta_data ->> 'provider', 'email') = 'email' then
    if signup_metadata ->> 'age_confirmed' is distinct from 'true'
      or signup_metadata ->> 'terms_version' is distinct from 'readit-terms-2026-12-12'
      or signup_metadata ->> 'privacy_version' is distinct from 'readit-privacy-2026-12-12' then
      raise exception 'Age confirmation and acceptance of the current terms and privacy notice are required.'
        using errcode = '23514';
    end if;

    insert into public.account_consents (user_id, consent_type, version)
    values
      (new.id, 'age_confirmation', 'age-13-v1'),
      (new.id, 'terms', 'readit-terms-2026-12-12'),
      (new.id, 'privacy', 'readit-privacy-2026-12-12');
  end if;

  return new;
end;
$$;

drop trigger if exists record_email_signup_consents_after_signup on auth.users;
create trigger record_email_signup_consents_after_signup
after insert on auth.users
for each row execute function public.record_email_signup_consents();
revoke all on function public.record_email_signup_consents() from public, anon, authenticated;

drop policy if exists profiles_public_read on public.profiles;
create policy profiles_public_read on public.profiles
for select to anon, authenticated
using (
  user_id = (select auth.uid())
  or (
    coalesce(is_private, false) = false
    and account_status = 'active'
    and not public.is_blocked_between((select auth.uid()), user_id)
  )
);

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
for update to authenticated
using (user_id = (select auth.uid()) and public.is_active_readit_user())
with check (user_id = (select auth.uid()) and public.is_active_readit_user());

drop policy if exists follows_delete_own on public.follows;
create policy follows_delete_own on public.follows
for delete to authenticated
using (follower_id = (select auth.uid()) and public.is_active_readit_user());

drop policy if exists blocks_delete_own on public.blocks;
create policy blocks_delete_own on public.blocks
for delete to authenticated
using (blocker_id = (select auth.uid()) and public.is_active_readit_user());

drop policy if exists reviews_delete_own on public.reviews;
create policy reviews_delete_own on public.reviews
for delete to authenticated
using (user_id = (select auth.uid()) and public.is_active_readit_user());

drop policy if exists likes_delete_own on public.likes;
create policy likes_delete_own on public.likes
for delete to authenticated
using (user_id = (select auth.uid()) and public.is_active_readit_user());

drop policy if exists reading_progress_own on public.reading_progress;
create policy reading_progress_own on public.reading_progress
for all to authenticated
using (user_id = (select auth.uid()) and public.is_active_readit_user())
with check (
  user_id = (select auth.uid())
  and public.is_verified_reader()
);

drop policy if exists reading_sessions_own on public.reading_sessions;
create policy reading_sessions_own on public.reading_sessions
for all to authenticated
using (user_id = (select auth.uid()) and public.is_active_readit_user())
with check (user_id = (select auth.uid()) and public.is_verified_reader());

drop policy if exists library_shelves_own on public.library_shelves;
create policy library_shelves_own on public.library_shelves
for all to authenticated
using (user_id = (select auth.uid()) and public.is_active_readit_user())
with check (user_id = (select auth.uid()) and public.is_verified_reader());

drop policy if exists shelf_books_own on public.shelf_books;
create policy shelf_books_own on public.shelf_books
for all to authenticated
using (
  public.is_active_readit_user()
  and exists (
    select 1 from public.library_shelves shelf
    where shelf.id = shelf_books.shelf_id
      and shelf.user_id = (select auth.uid())
  )
)
with check (
  public.is_verified_reader()
  and exists (
    select 1 from public.library_shelves shelf
    where shelf.id = shelf_books.shelf_id
      and shelf.user_id = (select auth.uid())
  )
);

drop policy if exists saved_quotes_own on public.saved_quotes;
create policy saved_quotes_own on public.saved_quotes
for all to authenticated
using (user_id = (select auth.uid()) and public.is_active_readit_user())
with check (user_id = (select auth.uid()) and public.is_verified_reader());

drop policy if exists uploads_owner_or_moderator_read on public.uploads;
create policy uploads_owner_or_moderator_read on public.uploads
for select to authenticated
using (
  (user_id = (select auth.uid()) and public.is_active_readit_user())
  or public.is_readit_moderator()
);

drop policy if exists "Users read own profile picture objects" on storage.objects;
create policy "Users read own profile picture objects"
on storage.objects
for select to authenticated
using (
  bucket_id = 'profile-pictures'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.is_active_readit_user()
);

drop policy if exists "Users upload own profile picture" on storage.objects;
create policy "Users upload own profile picture"
on storage.objects
for insert to authenticated
with check (
  bucket_id = 'profile-pictures'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.is_active_readit_user()
);

drop policy if exists "Users replace own profile picture" on storage.objects;
create policy "Users replace own profile picture"
on storage.objects
for update to authenticated
using (
  bucket_id = 'profile-pictures'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.is_active_readit_user()
)
with check (
  bucket_id = 'profile-pictures'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and public.is_active_readit_user()
);

drop policy if exists book_upload_owner_or_moderator_read on storage.objects;
create policy book_upload_owner_or_moderator_read on storage.objects
for select to authenticated
using (
  bucket_id = 'book-uploads'
  and (
    ((storage.foldername(name))[1] = (select auth.uid())::text and public.is_active_readit_user())
    or public.is_readit_moderator()
  )
);

drop policy if exists pending_book_cover_owner_or_moderator_read on storage.objects;
create policy pending_book_cover_owner_or_moderator_read on storage.objects
for select to authenticated
using (
  bucket_id = 'book-covers-pending'
  and (
    ((storage.foldername(name))[1] = (select auth.uid())::text and public.is_active_readit_user())
    or public.is_readit_moderator()
  )
);
