This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## ReadIt database features

The search, profiles, follows/blocks, reviews/likes, and reading-progress features
use Supabase. Apply the migrations in order in the Supabase SQL Editor:

1. [`202612090001_social_features.sql`](./supabase/migrations/202612090001_social_features.sql)
2. [`202612090002_profile_picture_storage.sql`](./supabase/migrations/202612090002_profile_picture_storage.sql)
3. [`202612090003_profile_edit_and_book_covers.sql`](./supabase/migrations/202612090003_profile_edit_and_book_covers.sql)
4. [`202612090004_reading_movies_uploads.sql`](./supabase/migrations/202612090004_reading_movies_uploads.sql)
5. [`202612090005_book_cover_uploads.sql`](./supabase/migrations/202612090005_book_cover_uploads.sql)

The first migration expects the existing `public.works` catalog table and a
Supabase Auth project. The second creates a public profile-picture bucket with
authenticated, per-user upload and replacement policies. Profile images should
not contain private information.
The third migration adds the book cover URL field and allows users to update
their own usernames.
The fourth migration validates that saved reading progress points to a page in
the selected book, enables moderator-managed movie/book links, and creates a
private plain-text upload and approval workflow. Uploads are limited to `.txt`
files up to 1 MB; a moderator must review and approve a submission before it is
published.
The fifth migration adds optional, private cover-image submissions. Covers
become public only when their book is approved; JPG, PNG, and WebP files up to
3 MB are supported.

After running migrations 004 and 005, assign your own trusted account the moderator
role from the Supabase SQL Editor (replace the username with your exact
`profiles.username`):

```sql
update public.profiles
set role = 'admin'
where username = 'your-username';
```

The user upload page is `/upload`; moderators use `/admin/uploads` and
`/admin/movies`. Basic privacy, terms, and upload-agreement pages are available
at `/privacy`, `/terms`, and `/upload-agreement`. These are initial product
notices, not legal advice; have them reviewed and completed before a public
launch. The upload workflow currently accepts plain text only and does not
include automated rights verification or malware scanning.

The migration adds Row Level Security policies and keeps profile email addresses
out of client-readable columns. Sign-in currently uses email, not username.
In development, the search catalog also displays clearly labeled sample books
to help test its filters and book-card layout. These samples are not saved to
Supabase and are not shown in production.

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
