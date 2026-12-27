This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## ReadIt database features

The search, profiles, follows/blocks, reviews/likes, and reading-progress features
use Supabase. Apply the migrations in order in the Supabase SQL Editor:

1. [`202612090001_social_features.sql`](./supabase/migrations/202612090001_social_features.sql)
2. [`202612090002_profile_picture_storage.sql`](./supabase/migrations/202612090002_profile_picture_storage.sql)
3. [`202612090003_profile_edit_and_book_covers.sql`](./supabase/migrations/202612090003_profile_edit_and_book_covers.sql)
4. [`202612090004_reading_movies_uploads.sql`](./supabase/migrations/202612090004_reading_movies_uploads.sql)
5. [`202612090005_book_cover_uploads.sql`](./supabase/migrations/202612090005_book_cover_uploads.sql)
6. [`202612110001_library_dashboard.sql`](./supabase/migrations/202612110001_library_dashboard.sql)
7. [`202612110002_username_availability.sql`](./supabase/migrations/202612110002_username_availability.sql)
8. [`202612120001_authentication.sql`](./supabase/migrations/202612120001_authentication.sql)
9. [`202612120002_creator_reports_notifications_scanning.sql`](./supabase/migrations/202612120002_creator_reports_notifications_scanning.sql)
10. [`202612130001_email_signup_repair.sql`](./supabase/migrations/202612130001_email_signup_repair.sql)
11. [`202612130002_signup_trigger_hardening.sql`](./supabase/migrations/202612130002_signup_trigger_hardening.sql)
12. [`202612140001_email_password_only.sql`](./supabase/migrations/202612140001_email_password_only.sql)
13. [`202612140002_signup_repair.sql`](./supabase/migrations/202612140002_signup_repair.sql)
14. [`202612190001_external_book_catalog.sql`](./supabase/migrations/202612190001_external_book_catalog.sql)
15. [`202612190002_profile_banner_notifications.sql`](./supabase/migrations/202612190002_profile_banner_notifications.sql)
16. [`202612190003_catalog_complete.sql`](./supabase/migrations/202612190003_catalog_complete.sql)
17. [`202612190004_book_link_moderation.sql`](./supabase/migrations/202612190004_book_link_moderation.sql)
18. [`202612200001_manual_profile_verification.sql`](./supabase/migrations/202612200001_manual_profile_verification.sql)
19. [`202612200002_public_profile_verification_badge.sql`](./supabase/migrations/202612200002_public_profile_verification_badge.sql)
20. [`202612200003_account_moderation_verification_notifications.sql`](./supabase/migrations/202612200003_account_moderation_verification_notifications.sql)
21. [`202612200004_remove_sample_books.sql`](./supabase/migrations/202612200004_remove_sample_books.sql)
22. [`202612210001_notification_experience.sql`](./supabase/migrations/202612210001_notification_experience.sql)
23. [`202612210002_profile_change_cooldowns.sql`](./supabase/migrations/202612210002_profile_change_cooldowns.sql)
24. [`202612210003_follow_requirements.sql`](./supabase/migrations/202612210003_follow_requirements.sql)
25. [`202612210004_follow_access_and_scale.sql`](./supabase/migrations/202612210004_follow_access_and_scale.sql)
26. [`202612210005_instant_book_publishing.sql`](./supabase/migrations/202612210005_instant_book_publishing.sql)
27. [`202612220001_active_account_full_access.sql`](./supabase/migrations/202612220001_active_account_full_access.sql)
28. [`202612220002_book_formatting_and_pagination.sql`](./supabase/migrations/202612220002_book_formatting_and_pagination.sql)
29. [`202612220003_book_profile_actions.sql`](./supabase/migrations/202612220003_book_profile_actions.sql)
30. [`202612220004_release_hardening.sql`](./supabase/migrations/202612220004_release_hardening.sql)
31. [`202612220005_final_review_publishing.sql`](./supabase/migrations/202612220005_final_review_publishing.sql)
32. [`202612250001_app_releases.sql`](./supabase/migrations/202612250001_app_releases.sql)

After configuring `.env.local`, `npm run check:supabase` checks the configured
Supabase project for the database objects added by the recent migrations
without printing any keys. `npm run check` runs TypeScript, ESLint, and a
production build. The full release checklist, including production-only email,
backup, monitoring, and smoke-test steps, is in
[`docs/RELEASE_READINESS.md`](./docs/RELEASE_READINESS.md).

Administrators can publish in-app update notices at `/admin/updates` after
applying the app releases migration. ReadIt also has an Electron desktop app
(`desktop/`, for Windows, macOS, and Linux) and a Capacitor mobile app
(`mobile/`, for Android and iOS). See [`docs/APPS.md`](./docs/APPS.md) for
building the installers, configuring `READIT_APP_URL`, update prompts, and
store-signing requirements.

The first migration expects the existing `public.works` catalog table and a
Supabase Auth project. The second creates a public profile-picture bucket with
authenticated, per-user upload and replacement policies. Profile images should
not contain private information.
The third migration adds the book cover URL field and allows users to update
their own usernames.
The fourth migration validates that saved reading progress points to a page in
the selected book and creates a private book-upload and approval workflow.
Uploads are limited to 10 MB.
The fifth migration adds optional, private cover-image submissions. Covers
become public when their book is published; JPG, PNG, and WebP files up to
3 MB are supported.
The sixth migration adds private reading-time sessions, personal book shelves,
and saved quotes for the My Library dashboard.
The seventh migration adds a safe username-availability check for signup. Keep
the case-insensitive unique index from migration 001 as the final protection
against concurrent signups claiming the same username.
The eighth migration stores the 13+ age confirmation and accepted Terms and
Privacy versions with database timestamps. It also adds `account_status`
(`active` or `suspended`) and makes verified-user and moderator checks respect
that status. Account roles and status are not user-editable; an administrator
can update them in the Supabase SQL Editor. The twentieth migration adds
`banned` as a third status and administrator tools for managing accounts.
The Authors tab also searches public ReadIt profiles by username and display
name. Usernames are case-insensitively unique; the database index remains the
source of truth if two signups race for the same name.
Public profiles link to their visible follower and following lists.

The ninth migration adds TXT, PDF, and DOCX upload metadata and parsing support,
author editing and withdrawal controls, private content reports and copyright
claims, and persistent notifications. PDF uploads must contain extractable text;
image-only PDFs do not receive OCR. DOCX import extracts text and does not
preserve document formatting or images.
It also advances the Terms, Privacy Policy, and Content Policy versions.
Existing signed-in users will be asked to accept the updated Terms and Privacy
Policy after this migration is applied.
Migration 9 depends on migration 5: migration 5 adds `uploads.cover_path` and
`uploads.cover_mime_type`, which migration 9 uses in its upload policy. If
migration 9 is run first, that policy fails and the rest of the file is not
applied.

**Book uploads publish immediately after automated validation.** The `/upload`
form accepts TXT, PDF, and DOCX files up to 10 MB, extracts the text on the
server, and publishes the resulting book without a manual review queue. Active
accounts can upload; the older quarantine and moderator-approval path remains in
the database for legacy pending submissions. No malware scanner or AI moderation
service is configured by this repository, so validation is limited to file
signatures, size limits, and readable-text extraction. Parser failures show a
short code in the toast, such as `PDF_PASSWORD` or `PDF_INVALID`, so file issues
can be diagnosed without the server console. Readers can still report
books and submit copyright claims, and moderators handle those reports at
`/admin/reports`. If a trusted scanner is deployed later, its server-side
integration can call `public.record_upload_scan_result` with the Supabase
`service_role` credential. Never expose that credential to a browser or client
application.

The twenty-sixth migration switches new uploads to instant publishing: active
accounts can submit, the book file limit is 10 MB, and the owner-authorized
`publish_my_upload` function creates the public work, chapters, and pages. The
upload stays private in storage; only the extracted book text is published.
ReadIt has no payment or checkout flow for publishing.

The twenty-eighth migration adds automatic book formatting support. Uploaded
TXT, PDF, and DOCX files are normalized into readable paragraphs, detected
chapter headings (such as `Chapter One: The Unknown Number`) become chapters,
and the text is split into pages sized for the reader instead of one giant
"Full text" page. The same migration adds `republish_my_upload`, which lets the
uploader rebuild an already-published upload from its original file. Existing
published uploads show a **Reformat book** button under **My submissions** on
the upload page; when more than one exists, **Reformat all** rebuilds them
sequentially after a confirmation. Migration 27 and migration 28 should both be
applied for full active-account access and formatted book uploads.

The twenty-ninth migration adds right-click book actions on your own profile.
Right-clicking an uploaded book card, or choosing its **•••** actions button,
opens a menu with **Read now**, **Pin book / Unpin book**, **Open book page**,
**Copy link**, **Edit book details**, and **Delete book**. Pinned books stay at
the top of the profile and display a pin badge. Deleting a book shows an
**Are you sure?** popup with **No, keep it** and **Yes, delete book** choices.
Confirmed deletion permanently removes the work and its chapters, pages,
reviews, likes, reading progress, shelves, saved quotes, reports, catalog
links, and linked upload record from the database; private upload files are
cleaned up best-effort. Both pinning and deletion are owner-only, require an
active account, and are enforced by database functions.

The thirtieth migration adds release hardening. Uploads now carry a SHA-256
file digest so the same account cannot upload the same book repeatedly while an
earlier copy is pending or published. A private rate-limit ledger and database
triggers limit mass uploads, reports, reviews, likes, and follows. Page content
is checked for unsupported control characters, bidirectional overrides, and
invisible-character abuse before it becomes readable. The blue verification
badge is documented at `/verification` as a ReadIt platform designation, not
legal proof of identity. The security rationale and residual risks are recorded
in [`docs/SECURITY_DECISION_INSTANT_PUBLISHING.md`](./docs/SECURITY_DECISION_INSTANT_PUBLISHING.md).

The thirty-first migration adds controlled final-review publishing. A new
upload is a private draft; the server validates the file, parses it, records a
basic local scan, and stores formatted pages. The author then reviews metadata,
cover, chapter names, the first-page preview, text-to-speech, rights, Terms, and
Privacy at `/uploads/[id]/review`. Publishing uses a fast owner-only database
gate that reads only server-stored pages and records scan, rights, terms,
duplicate, and rate-limit checks. Legacy pending uploads and the existing admin
approval queue remain available. Set `INSTANT_PUBLISH_ENABLED=false` to force
new publish requests into moderator review. The formal decision is in
[`docs/RELEASE_SIGNOFF_INSTANT_PUBLISH.md`](./docs/RELEASE_SIGNOFF_INSTANT_PUBLISH.md).

Authors can edit the metadata of their published books, pin them, delete them
permanently from their profile, or withdraw them from public reading;
withdrawal keeps the book record and content rather than deleting it. Readers
can report a book or submit a private copyright claim at
the book page, then track the outcome at `/reports`. Moderators handle these at
`/admin/reports`. The notification bell stores follow, like, review, upload-decision,
report-status, verification, and moderation-queue notifications in the database.
It updates live through Supabase Realtime, groups repeated likes and follows,
shows browser alerts for important updates while ReadIt is open, and links to
the full notification center at `/notifications` for filtering, preferences,
read/unread controls, and clearing read notifications.
The eleventh migration hardens email signup profile creation and consent
recording. If signup reports a database error, apply the thirteenth migration
below; it repairs the two known trigger causes. If signup still fails after
that, inspect the Supabase Postgres logs for the failing trigger details;
trying another username will not resolve a database-trigger failure.
The twelfth migration refuses new auth users from providers other than email.
It is a database backstop; disable external providers in Supabase Auth as
described below.
The thirteenth migration repairs signup on databases that skipped or failed an
earlier migration. It accepts the v1 and v2 Terms/Privacy versions and makes a
legacy `profiles.email` column optional. Apply it after the earlier migrations
if signup reports "Database error saving new user".

The fourteenth migration adds optional external-catalog metadata to `works`,
normalized `authors`, `work_authors`, and `editions` tables, a private
server-side search cache, and the `import_external_book` RPC. Run it after the
earlier migrations. It keeps existing books and the existing upload/reader
workflow unchanged; imported books are metadata-only catalog records.

The fifteenth migration adds the `profiles.background_image_url` column and its
select/update grants for the Edit Profile banner uploader, a delete policy for
owner profile-picture objects, and `notifications.actor_name` plus named
follow/like notification triggers. The notification bell also includes a
fallback path so notifications still load if this migration has not been
applied yet, but banner uploads require it.

The sixteenth migration completes the external catalog with alternate book IDs,
ISBN-aware ReadIt search, normalized author metadata, full edition persistence,
curated read/buy/library links, and catalog cover attribution/storage support.
The seventeenth migration lets moderators add, edit, and remove those links;
database RLS prevents non-moderators from changing them.
The eighteenth migration adds the administrator-controlled `profiles.is_verified`
flag that controls the optional blue verified badge. The nineteenth migration grants
public read access to that badge flag so the tick can appear beside a verified
reader's username on their profile page, search results, follower/following lists,
the For You Page, book pages and reviews, navigation, and My Library. The flag remains
administrator-controlled and readers cannot update it. The twenty-seventh migration
ensures this badge does not restrict any active account from using app features.
Elsewhere in the app the tick appears beside the reader's display name, including
search results, follower/following lists, the For You Page, book pages and
reviews, navigation, and My Library.

The twentieth migration adds the `banned` account status, a `verified`
notification type, a database trigger that sends a congratulations notification
when a reader becomes verified, and administrator-only RPCs for listing accounts,
changing verification, and suspending, banning, or restoring accounts. It also
backfills the congratulations notification for readers who were already verified
before the migration; the notification bell displays it with the blue verified
tick. Administrators can manage accounts at `/admin/users`; the page appears in
the slide-out menu under Moderation for accounts with the `admin` role.

The twenty-first migration removes the six legacy seeded sample books
(Frankenstein, Dracula, The Jungle Book, Pride and Prejudice, Moby Dick, and
1984) from the catalog, so they no longer appear in Books, Authors, or any other
section. Real imported catalog books and user-uploaded books are unaffected.

The twenty-second migration adds notification preferences (`likes_enabled`,
`follows_enabled`, `reviews_enabled`), an `upload_submitted` notification type
for moderators, a trigger that alerts active moderators and administrators when
a new upload is submitted, richer rejection/report outcome messages with the
moderator note, and a trigger change so only a new review notifies the author
(not later edits). It also adds the notification tables to the
`supabase_realtime` publication for live bell updates, notification-center
updates, and moderation queue badges. The `/notifications` page lets signed-in
readers filter, mark read/unread, delete, and clear read notifications.
Notification preferences (`likes`, `follows`, and `reviews`) and browser
notification controls now live on the `/settings` page. Browser notifications
use the browser Notification API for important updates while ReadIt is open; no
email or closed-tab push provider is configured by this repository. Action
feedback, new-notification alerts, errors, warnings, and conditional migration notices
appear as small bottom-centered rounded toast popups with a close button that
auto-dismiss after 15 seconds instead of inline error banners. Raw SQL, schema-cache,
and RLS failures are mapped to short user-friendly messages where possible. Full-page
fallbacks remain only when page content cannot load. Every active account can use
all reader, library, upload, and publishing features. Manual profile verification
only controls the optional blue badge and no longer gates any action. The
twenty-seventh migration updates the legacy `is_verified_reader()` permission helper
to match active-account status, opening all existing RLS policies and RPCs in one
place. The twenty-eighth migration keeps publishing and reformatting available
to every active account. Suspended and banned accounts remain blocked until
restored by an administrator.

The twenty-third migration adds profile identity change cooldowns. Readers can
change their username once every 30 days and their display name once every 7
days. The edit-profile form shows the rule and the remaining wait time, and a
database trigger enforces the same limits even if a client bypasses the form.
Existing accounts may make their first change immediately; later changes are
subject to the cooldown.

The twenty-fourth migration allows any active reader to insert follows without
account verification. The twenty-fifth migration extends that to blocks,
prevents follows targeting suspended or banned accounts, adds indexes for
follower/following counts and paginated lists, and adds
`list_my_blocked_accounts()` so Settings can show a reader's blocked accounts
even though profile RLS hides blocked profiles. The profile follower/following
pages load 50 accounts at a time with **Load more** so accounts with more than
1,000 followers or following remain accessible. There is no per-account follower
or following limit.

## Settings

The `/settings` page opens from the gear-icon **Settings** link in the slide-out
menu, placed beside Browse books. It presents a grouped menu with icon rows for
Account, Reading, Activity, and Support; tapping a row opens that section's
dedicated detail view with a back button, and section hashes such as
`/settings#notifications` open the matching detail view directly. The page
includes account overview links, reading
defaults (page theme, text size, and serif/sans typeface with a live preview),
appearance and accessibility controls (reduce motion), notification preferences
and browser alerts, privacy controls (private profile toggle and a blocked-account
list with Unblock), security controls (password reset email and sign out), and
legal/support links. Reading and accessibility preferences are saved locally in
the browser and shared with the reader; account, notification, privacy, and
security settings use the existing Supabase tables and RLS policies. Signed-out
visitors can still change local reading and accessibility preferences and open
legal links, while account-bound sections prompt them to sign in. The
blocked-account list uses the `list_my_blocked_accounts()` RPC added in
migration 25; no separate Settings migration is required.

## Global book catalog search

The `/search` page supports Books, Authors, and ISBN search. The Books and ISBN
tabs check ReadIt first by searching all readable metadata fields (title,
author, ISBN-10/ISBN-13, publisher, genre/subject, publication year, and
language), then search the wider book catalog using Open Library as the primary
source and Google Books as a fallback. The Authors tab shows matching public
ReadIt accounts first, followed by external author results from the global
catalog. The old ReadIt book authors section was removed, so local catalog
authors are no longer listed separately and matching global authors are no
longer hidden. Typing is debounced (~300ms), and results can be filtered by
genre/subject, language, year range, and format/availability, and sorted by
relevance, newest, or popular.

External search is read-only: no works, authors, editions, external book IDs, or
links are stored in Supabase unless a signed-in, verified reader explicitly
chooses **Add to ReadIt** after confirming the cover preview. During search, the
only external data stored is a temporary, expiring entry in the private
`book_search_cache` table when `SUPABASE_SERVICE_ROLE_KEY` is configured. Adding
a book imports metadata only (no full book text, and no automatic shelf
assignment), copies its cover into Supabase Storage when possible, records
`cover_source` and `cover_attribution`, and creates a work page at `/works/[id]`.
Global search results that are already in ReadIt are marked **In ReadIt** and
link to that work page.

Work pages display linked authors (with photos, bios, dates, websites, and
Wikidata/source links), available editions with cover thumbnails and
attribution, and read/buy/library link cards. For external records, a read card
is generated from the source record URL and buy/library cards show "Not
available" unless a moderator curates verified links. Import never scrapes
Amazon or Goodreads and never inserts `book_links` rows.

External author profiles are available at
`/authors/[source]/[externalId]` (backed by
`/api/authors/[source]/[externalId]`), using normalized author data with
Open Library details enriched from Wikidata when available. ISBN scanner/camera
input is not implemented.

Apply the four new migrations in order before using the catalog features:
14. `202612190001_external_book_catalog.sql`,
15. `202612190002_profile_banner_notifications.sql`,
16. `202612190003_catalog_complete.sql`, and
17. `202612190004_book_link_moderation.sql`.

Copy `.env.example` to `.env.local` (and configure the same variables in the
deployment environment) and set:

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (required): the
  Supabase project URL and anon/public key.
- `GOOGLE_BOOKS_API_KEY` (optional, recommended): without it, the Google Books
  fallback uses the shared unauthenticated quota and may return HTTP 429
  rate-limit errors. To create one, open the Google Cloud Console, enable
  **Books API** under **APIs & Services > Library** (API Library), then create
  an API key under **APIs & Services > Credentials**. Restrict the key to the
  Books API where possible. Never prefix it with `NEXT_PUBLIC_`.
- `SUPABASE_SERVICE_ROLE_KEY` (recommended for creator publishing): required by
  the final-review validation routes to record server-verified parsed pages,
  and used to clean up public cover objects after a book is deleted. It also
  enables the external-search cache. Find it in the Supabase Dashboard under
  **Project Settings > API > service_role**. This key bypasses Row Level
  Security and must remain server-only; never expose it to a browser or prefix
  it with `NEXT_PUBLIC_`. Without it, search still works, but final-review
  validation and public-cover cleanup return a clear configuration error.
- `INSTANT_PUBLISH_ENABLED` (optional, server-only): defaults to `true`. Set it
  to `false` to force publish requests into moderator review instead.
- `OPEN_LIBRARY_CONTACT_URL` (optional): contact URL included in the Open
  Library User-Agent header; defaults to `https://readit.app`. Open Library is
  free and does not require an API key. Set your own contact or project URL
  before deploying a production fork.

The server routes are `app/api/books/search/route.ts`,
`app/api/books/import/route.ts`, and
`app/api/authors/[source]/[externalId]/route.ts`. The import route authenticates
the bearer token, verifies the account, re-fetches canonical metadata from the
selected external source, and imports through the security-definer RPC instead
of trusting client-submitted book details.

After applying the migrations above, assign your own trusted account the
administrator role from the Supabase SQL Editor (replace the username with your
exact `profiles.username`):

```sql
update public.profiles
set role = 'admin'
where username = 'your-username';
```

The blue verified badge is manual and administrator-controlled. It is cosmetic and
does not gate any account feature. It is a ReadIt platform designation, not legal
proof of identity; the criteria and workflow are documented at `/verification`.
After applying migration 20, administrators can
use `/admin/users` to search for an account and choose **Verify**, **Unverify**,
**Suspend account**, **Ban account**, or **Restore account**. The same actions are available in the Supabase SQL Editor
with the reader's exact `profiles.username` (usernames are stored lowercase):

```sql
-- Verify a reader
update public.profiles
set is_verified = true
where username = 'person-username';

-- Unverify a reader
update public.profiles
set is_verified = false
where username = 'person-username';

-- Suspend an account temporarily
update public.profiles
set account_status = 'suspended'
where username = 'person-username';

-- Ban an account
update public.profiles
set account_status = 'banned'
where username = 'person-username';

-- Restore an account after a suspension or ban
update public.profiles
set account_status = 'active'
where username = 'person-username';

-- View verification and moderation status
select username, is_verified, account_status, role
from public.profiles
order by username;
```

Every active account can follow and be followed, block readers, like and review
books, upload and publish books, edit, pin, delete, or withdraw their own published
books, submit reports, add catalog books, save reading progress, and manage shelves
and saved quotes without manual verification; follower and following lists have no
per-account cap. Manual verification only adds the optional blue badge. Suspended and banned
accounts are signed out by the app and blocked from protected actions until an
administrator restores them.

The For You Page at `/fyp` is the app home and displays only published books
created by ReadIt users, ranked by likes, ratings, and reader momentum. The old
Education, Novels, Entertainment, and movie pages were removed; `/education`,
`/novels`, `/entertainment`, `/entertainment/:id`, and `/movies/:id` redirect to
`/fyp`, and `/admin/movies` redirects to `/admin/uploads`. The FYP uses the
existing `works`, `profiles`, `library_shelves`, and `shelf_books` tables, so it
needs no new database migration. Its "Add to library" button saves a book to the
signed-in user's "Want to Read" shelf.

The user upload page is `/upload`; moderators use `/admin/uploads` and
`/admin/reports`, and administrators manage verification and account access at
`/admin/users` after applying migration 20. Legal pages are hosted at
`https://jerange-market.github.io/readit-legal/` (Terms & Conditions, Privacy
Policy, Content Policy, About Us, and Support). The legacy `/privacy`, `/terms`,
and `/upload-agreement` routes redirect to the matching external pages. The
upload workflow requires a rights attestation but does not independently verify
ownership. Books are published immediately after the author completes final
review and the server-side validation gate; reports and copyright claims remain
available for post-publication moderation.

The migration adds Row Level Security policies and keeps profile email addresses
out of client-readable columns. Sign-in currently uses email, not username.
Selecting “Read book” opens a focused reader in a separate tab with a dark navy
open-book spread, chapter headers and page footers, fade and book-open
animations, page controls, font size and serif/sans toggles, a night/warm page
theme switch, fullscreen support, and quote saving. Reader defaults for page
theme, text size, and typeface can be set on `/settings` and are saved on the
device; the in-reader controls still work and update the same local preference.
The reduce-motion accessibility setting applies across the app. The reader's
narration uses the best available English browser voice, with a slower pace and
play, pause, and resume controls. Available voices depend on the reader's
browser and operating system.
The `/me` page shows the signed-in reader's activity, progress, shelves, reviews,
and saved quotes. Apply migration 006 before opening it. The separate
`/dashboard` page summarizes a creator's published books, ratings, likes, and
follower counts. Signed-in users can add or change a profile background image at
the top-right of the Edit Profile header (`/me/edit`, after applying migration
15); it is rendered as the banner on `/u/[username]`. The global slide-out menu
is the single navigation surface for For You, search, Settings (with a gear icon
beside Browse books), library, author dashboard, uploads, profile, social lists,
reports, moderation (for moderators), account actions, and support/legal pages.

## Authentication setup

The app includes email/password signup and login, logout, and password recovery.
New accounts sign in immediately after signup; email ownership is not verified.
ReadIt does not offer Google or any other social sign-in.

- In Supabase Dashboard > Authentication > Providers, keep **Email** enabled
  and disable Google and every other external provider. The dashboard setting
  controls sign-in; the database trigger in migration 12 only blocks new users
  as a backstop.
- Turn off **Confirm email** in Supabase's Email provider settings. If it stays
  enabled, Supabase will withhold the signup session and direct sign-in will
  not work. Disabling confirmation means users can register without proving
  they own the email address they enter.
- Add the deployed `/reset-password` URL to the redirect URL allowlist and set
  the matching site URL for each environment. The password recovery email must
  use the recovery link so Supabase can establish the short-lived recovery
  session on `/reset-password`.

For moderator access, assign `role = 'moderator'` or `role = 'admin'` using the
trusted SQL Editor. The verified badge is separate from sign-in email confirmation;
grant it with `is_verified = true` as shown above if desired. It only controls the
blue badge and does not restrict active accounts from using features. To suspend
an account, set its `account_status` to `'suspended'`; to ban it, use `'banned'`;
set it back to `'active'` to restore access. Administrators can perform the same
actions at `/admin/users` after applying migration 20.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
