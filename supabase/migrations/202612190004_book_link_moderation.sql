do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'book_links_label_length_check'
      and conrelid = 'public.book_links'::regclass
  ) then
    alter table public.book_links
      add constraint book_links_label_length_check
      check (label is null or char_length(label) <= 200);
  end if;
end;
$$;

drop policy if exists book_links_moderator_manage on public.book_links;
create policy book_links_moderator_manage on public.book_links
for all to authenticated
using (public.is_readit_moderator())
with check (public.is_readit_moderator());

grant insert, update, delete on public.book_links to authenticated;
