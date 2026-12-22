-- Profile book actions.
-- Uploaders can pin their published books to the top of their profile and
-- permanently delete books they uploaded. Both actions are owner-only and
-- require an active account. Deleting a work cascades to chapters, pages,
-- reviews, likes, reading progress, shelves, saved quotes, reports, catalog
-- links, and other work-owned rows; the linked upload record is removed too.

alter table public.works
  add column if not exists pinned_at timestamptz;

create index if not exists works_uploader_pinned_idx
  on public.works(uploaded_by, pinned_at desc nulls last)
  where status = 'published' and visibility = 'published';

create or replace function public.set_my_uploaded_work_pinned(
  p_work_id uuid,
  p_pinned boolean
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  pinned_timestamp timestamptz;
begin
  if current_user_id is null or not public.is_active_readit_user() then
    raise exception 'Sign in with an active account before pinning a book.'
      using errcode = '42501';
  end if;
  if p_work_id is null or p_pinned is null then
    raise exception 'Choose a book to pin or unpin.'
      using errcode = '22023';
  end if;

  update public.works
  set pinned_at = case when p_pinned then now() else null end
  where id = p_work_id
    and uploaded_by = current_user_id
    and status = 'published'
    and visibility = 'published'
  returning pinned_at into pinned_timestamp;

  if not found then
    raise exception 'This book could not be found, or you do not have permission to pin it.'
      using errcode = '42501';
  end if;

  return pinned_timestamp;
end;
$$;

revoke all on function public.set_my_uploaded_work_pinned(uuid, boolean) from public, anon;
grant execute on function public.set_my_uploaded_work_pinned(uuid, boolean) to authenticated;

create or replace function public.delete_my_uploaded_work(p_work_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
  work_record public.works%rowtype;
  deleted_file_path text;
  deleted_cover_path text;
begin
  if current_user_id is null or not public.is_active_readit_user() then
    raise exception 'Sign in with an active account before deleting a book.'
      using errcode = '42501';
  end if;
  if p_work_id is null then
    raise exception 'Choose a book to delete.'
      using errcode = '22023';
  end if;

  select *
  into work_record
  from public.works
  where id = p_work_id
    and uploaded_by = current_user_id
  for update;

  if not found then
    raise exception 'This book could not be found, or you do not have permission to delete it.'
      using errcode = '42501';
  end if;

  select u.file_path, u.cover_path
  into deleted_file_path, deleted_cover_path
  from public.uploads u
  where u.resulting_work_id = p_work_id
  order by u.created_at desc
  limit 1;

  -- uploads.resulting_work_id references works without ON DELETE CASCADE,
  -- so remove the upload record before deleting the work.
  delete from public.uploads u
  where u.resulting_work_id = p_work_id;

  -- Delete rows with aggregate-refresh triggers while the work row still exists,
  -- then let the remaining work-owned rows cascade with the work itself.
  delete from public.reviews
  where work_id = p_work_id;

  delete from public.likes
  where work_id = p_work_id;

  delete from public.works
  where id = p_work_id
    and uploaded_by = current_user_id;

  return jsonb_build_object(
    'file_path', deleted_file_path,
    'cover_path', deleted_cover_path
  );
end;
$$;

revoke all on function public.delete_my_uploaded_work(uuid) from public, anon;
grant execute on function public.delete_my_uploaded_work(uuid) to authenticated;

comment on column public.works.pinned_at is
  'When the uploader pinned this work to the top of their profile. Null means not pinned.';
