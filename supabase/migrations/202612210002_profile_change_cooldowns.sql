-- Profile identity change cooldowns:
-- usernames can be changed once every 30 days; display names once every 7 days.

alter table public.profiles
  add column if not exists username_changed_at timestamptz,
  add column if not exists display_name_changed_at timestamptz;

-- The edit form reads these timestamps to show the remaining cooldown.
-- They are not client-updatable; the trigger below maintains them.
grant select (username_changed_at, display_name_changed_at)
  on public.profiles to anon, authenticated;

create or replace function public.enforce_profile_change_cooldowns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  username_cooldown constant interval := interval '30 days';
  display_name_cooldown constant interval := interval '7 days';
  next_username_change timestamptz;
  next_display_name_change timestamptz;
begin
  if new.username is distinct from old.username then
    if old.username_changed_at is not null
      and old.username_changed_at + username_cooldown > now() then
      next_username_change := old.username_changed_at + username_cooldown;
      raise exception 'Username can only be changed once every 30 days. Try again on %.', to_char(next_username_change, 'YYYY-MM-DD')
        using errcode = 'P0001';
    end if;
    new.username_changed_at := now();
  else
    new.username_changed_at := old.username_changed_at;
  end if;

  if new.display_name is distinct from old.display_name then
    if old.display_name_changed_at is not null
      and old.display_name_changed_at + display_name_cooldown > now() then
      next_display_name_change := old.display_name_changed_at + display_name_cooldown;
      raise exception 'Name can only be changed once every 7 days. Try again on %.', to_char(next_display_name_change, 'YYYY-MM-DD')
        using errcode = 'P0001';
    end if;
    new.display_name_changed_at := now();
  else
    new.display_name_changed_at := old.display_name_changed_at;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_profile_change_cooldowns() from public, anon, authenticated;

drop trigger if exists enforce_profile_change_cooldowns_update on public.profiles;
create trigger enforce_profile_change_cooldowns_update
before update on public.profiles
for each row execute function public.enforce_profile_change_cooldowns();
