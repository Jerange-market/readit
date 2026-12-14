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

The first migration expects the existing `public.works` catalog table and a
Supabase Auth project. The second creates a public profile-picture bucket with
authenticated, per-user upload and replacement policies. Profile images should
not contain private information.
The third migration adds the book cover URL field and allows users to update
their own usernames.
The fourth migration validates that saved reading progress points to a page in
the selected book, enables moderator-managed movie/book links, and creates a
private book-upload and approval workflow. Uploads are limited to 1 MB.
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
`/admin/reports`. The notification bell stores follow, review, upload-decision,
and report-status notifications in the database.
The eleventh migration hardens email signup profile creation and consent
recording. If signup still reports a database error after applying it, inspect
the Supabase Postgres logs for the failing trigger details; trying another
username will not resolve a database-trigger failure.
The twelfth migration refuses new auth users from providers other than email.
It is a database backstop; disable external providers in Supabase Auth as
described below.

After running migrations 004 and 005, assign your own trusted account the moderator
role from the Supabase SQL Editor (replace the username with your exact
`profiles.username`):

```sql
update public.profiles
set role = 'admin'
where username = 'your-username';
```

The user upload page is `/upload`; moderators use `/admin/uploads`,
`/admin/movies`, and `/admin/reports`. Basic privacy, terms, and upload-agreement pages are available
at `/privacy`, `/terms`, and `/upload-agreement`. These are initial product
notices, not legal advice; have them reviewed and completed before a public
launch. The upload workflow requires a rights attestation but does not
independently verify ownership. Submissions remain quarantined until a malware
scanner is configured.

The migration adds Row Level Security policies and keeps profile email addresses
out of client-readable columns. Sign-in currently uses email, not username.
In development, each of the Novels, Entertainment, and Education catalogs
displays 20 clearly labeled sample books to test book details and the reader.
These samples are not saved to Supabase and are not shown in production.
Selecting “Read book” opens a focused reader in a separate tab with a two-column
reading layout, page controls, and text display settings.
The reader's narration uses the best available English browser voice, with a
slower pace and play, pause, and resume controls. Available voices depend on the
reader's browser and operating system.
The `/me` page shows the signed-in reader's activity, progress, shelves, reviews,
and saved quotes. Apply migration 006 before opening it. The separate
`/dashboard` page summarizes a creator's published books, ratings, likes, and
follower counts.

## Authentication setup

The app includes email signup verification, email/password login, logout, and
password recovery. ReadIt does not offer Google or any other social sign-in.

- In Supabase Dashboard > Authentication > Providers, keep **Email** enabled
  and disable Google and every other external provider. The dashboard setting
  controls sign-in; the database trigger in migration 12 only blocks new users
  as a backstop.
- Keep email confirmations enabled. Add the local and deployed
  `/auth/callback` and `/reset-password` URLs to the redirect URL allowlist,
  and set the matching site URL for each environment.
- Configure the confirmation email to use Supabase's confirmation URL. The
  password recovery email must use the recovery link so Supabase can establish
  the short-lived recovery session on `/reset-password`.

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
