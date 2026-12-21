-- Show the blue verified tick beside verified reader names.
-- Only the badge flag is publicly readable; it remains administrator-controlled.
grant select (is_verified) on public.profiles to anon, authenticated;
