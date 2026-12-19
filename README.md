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

The first migration expects the existing `public.works` catalog table and a
Supabase Auth project. The second creates a public profile-picture bucket with
authenticated, per-user upload and replacement policies. Profile images should
not contain private information.
The third migration adds the book cover URL field and allows users to update
their own usernames.
The fourth migration validates that saved reading progress points to a page in
the selected book and creates a private book-upload and approval workflow.
Uploads are limited to 1 MB.
The fifth migration adds optional, private cover-image submissions. Covers
become public only when their book is approved; JPG, PNG, and WebP files up to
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
can update them in the Supabase SQL Editor.
The Authors tab also searches public ReadIt profiles by username and display
name. Usernames are case-insensitively unique; the database index remains the
source of truth if two signups race for the same name.
Public profiles link to their visible follower and following lists.

The ninth migration adds TXT, PDF, and DOCX upload metadata and parsing support,
author editing and withdrawal controls, private content reports and copyright
claims, and persistent notifications. PDF uploads must contain extractable text;
image-only PDFs do not receive OCR. DOCX import extracts text and does not
preserve document formatting or images.
It also advances the Terms, Privacy Notice, and Upload Agreement versions.
Existing signed-in users will be asked to accept the updated Terms and Privacy
Notice after this migration is applied.
Migration 9 depends on migration 5: migration 5 adds `uploads.cover_path` and
`uploads.cover_mime_type`, which migration 9 uses in its upload policy. If
migration 9 is run first, that policy fails and the rest of the file is not
applied.

**Upload scanning is deliberately fail-closed.** New submissions stay private
and quarantined and cannot be previewed or published until a trusted malware
scanner marks them clean. No scanner service is configured by this repository.
When one is deployed, its trusted server-side integration can call
`public.record_upload_scan_result` with the Supabase `service_role` credential.
Never expose that credential to a browser or client application. Until that
integration exists, submissions will remain quarantined.

Authors can edit the metadata of their published books or withdraw them from
public reading; withdrawal keeps the book record and content rather than
deleting it. Readers can report a book or submit a private copyright claim at
the book page, then track the outcome at `/reports`. Moderators handle these at
`/admin/reports`. The notification bell stores follow, like, review, upload-decision,
and report-status notifications in the database.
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

## Global book catalog search

The `/search` page supports Books, Authors, and ISBN search. The Books and ISBN
tabs check ReadIt first by searching all readable metadata fields (title,
author, ISBN-10/ISBN-13, publisher, genre/subject, publication year, and
language), then search the wider book catalog using Open Library as the primary
source and Google Books as a fallback. The Authors tab returns external author
results as well as public ReadIt profiles. Typing is debounced (~300ms), and
results can be filtered by genre/subject, language, year range, and
format/availability, and sorted by relevance, newest, or popular.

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
- `SUPABASE_SERVICE_ROLE_KEY` (optional): when set, recent external search
  responses are cached temporarily in the private `book_search_cache` table.
  Find it in the Supabase Dashboard under **Project Settings > API >
  service_role**. This key bypasses Row Level Security and must remain
  server-only; never expose it to a browser or prefix it with `NEXT_PUBLIC_`.
  Without it, search still works and relies on Next.js fetch caching.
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

After applying the migrations above, assign your own trusted account the moderator
role from the Supabase SQL Editor (replace the username with your exact
`profiles.username`):

```sql
update public.profiles
set role = 'admin'
where username = 'your-username';
```

The For You Page at `/fyp` is the app home and displays only published books
created by ReadIt users, ranked by likes, ratings, and reader momentum. The old
Education, Novels, Entertainment, and movie pages were removed; `/education`,
`/novels`, `/entertainment`, `/entertainment/:id`, and `/movies/:id` redirect to
`/fyp`, and `/admin/movies` redirects to `/admin/uploads`. The FYP uses the
existing `works`, `profiles`, `library_shelves`, and `shelf_books` tables, so it
needs no new database migration. Its "Add to library" button saves a book to the
signed-in user's "Want to Read" shelf.

The user upload page is `/upload`; moderators use `/admin/uploads` and
`/admin/reports`. Basic privacy, terms, and upload-agreement pages are available
at `/privacy`, `/terms`, and `/upload-agreement`. These are initial product
notices, not legal advice; have them reviewed and completed before a public
launch. The upload workflow requires a rights attestation but does not
independently verify ownership. Submissions remain quarantined until a malware
scanner is configured.

The migration adds Row Level Security policies and keeps profile email addresses
out of client-readable columns. Sign-in currently uses email, not username.
In development, the search page displays clearly labeled sample previews to test
book details and the reader. These samples are not saved to Supabase, are not
shown in production, and never appear on the FYP. Selecting “Read book” opens a
focused reader in a separate tab with a dark navy open-book spread, chapter
headers and page footers, fade and book-open animations, page controls, font
size and serif/sans toggles, a night/warm page theme switch, fullscreen support,
and quote saving. The reader's narration uses the best available English browser
voice, with a slower pace and play, pause, and resume controls. Available voices
depend on the reader's browser and operating system.
The `/me` page shows the signed-in reader's activity, progress, shelves, reviews,
and saved quotes. Apply migration 006 before opening it. The separate
`/dashboard` page summarizes a creator's published books, ratings, likes, and
follower counts. Signed-in users can add or change a profile background image at
the top-right of the Edit Profile header (`/me/edit`, after applying migration
15); it is rendered as the banner on `/u/[username]`. The global slide-out menu
is the single navigation surface for For You, search, library, author
dashboard, uploads, profile, social lists, reports, moderation (for moderators),
account actions, and support/legal pages.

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
trusted SQL Editor. To suspend an account, set its `account_status` to
`'suspended'`; set it back to `'active'` to restore access.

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
