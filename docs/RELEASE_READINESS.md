# ReadIt release readiness

Last reviewed: 2026-12-25

This document separates what has been completed in the repository from what
only the production owner can complete in Supabase, hosting, email, and
monitoring dashboards. Do not treat the app as released until the manual gates
below are signed off.

## Automated status

Run these from the repository root:

```powershell
npm run check
npm run check:supabase
```

- `npm run check` runs TypeScript, ESLint, and a production build.
- `npm run check:supabase` reads `.env.local` (or process environment) and checks
  the configured Supabase project for the database objects added by migrations
  26, 28, 29, 30, 31, and 32. It never prints keys.
- The check on 2026-12-25 found migrations 26, 28, 29, 30, and 31 already
  present on the configured project. Migration 32 still needs to be applied.
- Migration 32 (`202612250001_app_releases.sql`) adds the administrator-managed
  update release table used by desktop, mobile, and web update prompts; the
  readiness check reports it as missing until it is applied.
- Migration 27 changes the behavior of `is_verified_reader()` rather than
  adding a new object, so the REST schema check cannot prove it is applied.
  Verify it with an authenticated active account that does not have the blue
  badge: uploads, reviews, shelves, reports, and reading progress should work.

## Release blockers that require production access

### 1. Apply the pending migrations

Apply pending migrations in order in the Supabase SQL Editor (or with the
Supabase CLI against the production project). Migrations through
`202612220005_final_review_publishing.sql` are already present on the configured
project; `202612250001_app_releases.sql` is still pending:

1. `supabase/migrations/202612220001_active_account_full_access.sql`
2. `supabase/migrations/202612220002_book_formatting_and_pagination.sql`
3. `supabase/migrations/202612220003_book_profile_actions.sql`
4. `supabase/migrations/202612220004_release_hardening.sql`
5. `supabase/migrations/202612220005_final_review_publishing.sql`
6. `supabase/migrations/202612250001_app_releases.sql` (pending)

Then run:

```powershell
npm run check:supabase
```

All checked items must show `OK`. If PostgREST has not refreshed, run
`notify pgrst, 'reload schema';` in the SQL Editor and retry.

### 2. Make the instant-publishing security decision explicit

The product currently publishes validated uploads immediately. The rationale,
implemented controls, and residual risk are recorded in
[`SECURITY_DECISION_INSTANT_PUBLISHING.md`](./SECURITY_DECISION_INSTANT_PUBLISHING.md).
The production owner must formally accept or change that decision before launch.
If instant publishing stays enabled, plan a malware scanner and moderation
staffing. If it is disabled, the product needs a workable review queue and a
scanner before uploads can be approved.

### 3. Configure production email

Supabase's built-in email service is rate-limited and is not suitable for a
public launch. Configure custom SMTP (Resend, Postmark, SendGrid, or similar) in
Supabase Dashboard → Authentication → SMTP, then verify:

- Signup and email confirmation (if enabled).
- Password reset.
- Sender name, sender address, and templates.
- Auth redirect URLs include the production domain and `/auth/callback`.

### 4. Configure backups and prove a restore

- Supabase Free does not include automated daily backups. Use a paid plan or a
  scheduled `pg_dump`/`supabase db dump` job stored outside the project.
- Back up the database and, separately, the `book-uploads`,
  `book-covers-pending`, `book-covers`, and `profile-pictures` storage buckets.
- Restore a backup into a separate project and verify sign-in data, works,
  chapters, pages, uploads, and storage references before trusting the backup.

### 5. Configure error monitoring and alerting

- Add an error tracker such as Sentry (or the hosting provider's equivalent).
- Monitor `/api/health`; it returns `200` when Supabase is reachable and `503`
  when configuration or database connectivity is broken.
- Alert on 5xx responses, failed publishing requests, auth failures, and
  database/storage errors.
- Keep logs free of access tokens, anon/service keys, passwords, and full book
  contents.

### 6. Audit production environment variables

Configure these in the deployment environment, not only locally:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only; required for final-review validation
  writes, public cover cleanup after book deletion, and the optional
  book-search cache)
- `INSTANT_PUBLISH_ENABLED` (server-only; defaults to `true`, set `false` to
  route publish requests to moderator review)
- `GOOGLE_BOOKS_API_KEY` (optional)
- `OPEN_LIBRARY_CONTACT_URL` (optional but recommended)

Never expose `SUPABASE_SERVICE_ROLE_KEY` with a `NEXT_PUBLIC_` prefix.

### 7. Run the authenticated production smoke test

Use at least two real accounts, one admin/moderator account, and one suspended
test account:

- [ ] Sign up, confirm email if enabled, log in, log out, reset password.
- [ ] Search the catalog and import an external book.
- [ ] Upload TXT, PDF, and DOCX books; confirm each opens the final-review page.
- [ ] Confirm the review page shows the scan result, page/chapter counts, cover,
      chapter names, first-page preview, and TTS test.
- [ ] Confirm publishing is blocked without rights/Terms/Privacy confirmation.
- [ ] Confirm a clean reviewed book publishes and is readable; confirm a second
      publish request returns the same work ID.
- [ ] Confirm a duplicate file is held for moderator review and cannot publish.
- [ ] Confirm `INSTANT_PUBLISH_ENABLED=false` routes a publish request to review.
- [ ] Confirm paragraphs, detected chapters, pagination, and text-to-speech.
- [ ] Reformat an existing published book from My submissions.
- [ ] Open your own profile: both Shelves and Books tabs appear.
- [ ] Open another profile: only the Shelves tab appears.
- [ ] Right-click a book, use `•••`, and use `Shift+F10`; test Read now,
      Pin/Unpin, Open book page, Copy link, Edit details, and Delete.
- [ ] Delete a test book with No, keep it first; then Yes, delete book.
- [ ] Report a book and process the report as a moderator.
- [ ] Suspend a test account and confirm it cannot upload, review, like,
      follow, report, pin, or delete.
- [ ] Confirm success/error messages are bottom-center toasts that dismiss
      after about 15 seconds.
- [ ] As an admin, publish a test release at `/admin/updates` with a version
      newer than the running app; confirm older desktop/mobile/web sessions show
      the update prompt and that dismissing an optional prompt remembers it.

### 8. Verify permanent deletion in Supabase

After deleting a test book, run this with the book's UUID:

```sql
select count(*) from public.works where id = '<book-id>';
select count(*) from public.chapters where work_id = '<book-id>';
select count(*) from public.uploads where resulting_work_id = '<book-id>';
select count(*) from public.reviews where work_id = '<book-id>';
select count(*) from public.likes where work_id = '<book-id>';
select count(*) from public.reading_progress where work_id = '<book-id>';
```

Every count must be `0`. If `SUPABASE_SERVICE_ROLE_KEY` is configured, confirm
the public cover object was removed from the `book-covers` bucket as well.

## Verification badge policy

The badge is a ReadIt platform designation, not legal proof of identity.
The in-app policy is at `/verification`; administrators award or remove it from
Admin → Users. Criteria and workflow are documented on that page. Update the
external legal pages if they make a stronger verification claim.

## Non-blocking items

- Camera/barcode ISBN scanning is not implemented. Typed ISBN search works.
- Older uploads keep their existing formatting until the uploader uses
  **Reformat book** or **Reformat all** on the upload page. There is no
  server-side bulk migration, and each original file must still exist.
- Deleted public cover objects are only cleaned when the server has
  `SUPABASE_SERVICE_ROLE_KEY`. Without it, the database rows and private files
  are still deleted, but the public cover object may remain orphaned.
- No automated end-to-end browser test suite exists yet.

## Desktop and mobile app releases

See [`APPS.md`](./APPS.md) for the Electron desktop app (Windows, macOS, Linux)
and Capacitor mobile app (iOS, Android), the `Build Apps` workflow, and the
administrator update prompt flow.

- [ ] Set the GitHub Actions repository variable `READIT_APP_URL` to the
      production HTTPS site URL.
- [ ] Apply migration 32 so `/admin/updates` and update prompts work.
- [ ] Build and test the Windows installer, macOS DMG/ZIP, and Linux
      AppImage/DEB from the `Build Apps` workflow.
- [ ] Test the Android debug APK on a device; configure a Play signing keystore
      before publishing a release AAB.
- [ ] Configure Apple Developer signing on macOS to build and upload a signed
      iOS archive (the CI artifact is an unsigned simulator build).
- [ ] Publish the first release at `/admin/updates` with matching version
      numbers and verify the update prompt on an older install.

## Release gate

The app is ready to release only when:

- [ ] `npm run check` passes.
- [ ] `npm run check:supabase` passes against production.
- [ ] Migration 32 (`202612250001_app_releases.sql`) is applied.
- [ ] The instant-publishing decision is signed off.
- [ ] Email, backups/restore, monitoring, and env configuration are verified.
- [ ] The smoke test and deletion verification are complete.
- [ ] The desktop and mobile app build/signing checklist above is complete.
