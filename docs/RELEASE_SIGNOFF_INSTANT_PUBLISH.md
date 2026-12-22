# Release sign-off: controlled instant publishing

Date: 2026-12-22
Owner: David Jerry
Project: `lqoecgovdumvanulpfck` (ReadIt)
Migration: `supabase/migrations/202612220005_final_review_publishing.sql`

## Decision

**Option B — Controlled Instant Publishing with Automated Controls**, combined
with a lean author **Final Review & Publish** workflow.

An upload is a private draft. The server validates and parses it, runs the
basic local scan, and stores the formatted pages. The author reviews metadata,
cover, chapters, preview, text-to-speech, rights, Terms, and Privacy. Only then
can the author publish. A successful publish is immediate after the fast gate.

## Publish gate

The publish API and `public.publish_my_reviewed_upload` enforce:

- Authenticated, active account and upload ownership.
- Status `ready` (or idempotent already-published return).
- `scan_status = clean` with an accepted scan engine.
- Rights confirmed with `rights_confirmed_at`.
- Current Terms and Privacy versions accepted.
- Current upload agreement version.
- No unresolved duplicate-file hold.
- Server-stored parsed pages exist and are within limits.
- Cover, when present, was copied by the server to the public cover bucket.
- Database rate limit for publish attempts.

The request never accepts pages, page counts, status, scan result, rights
timestamps, or terms versions from the browser.

## Malware scanner status

Launch uses **basic local validation engine v1** (`basic-local-v1`):

- Extension/MIME allowlist.
- TXT UTF-8 and binary/NUL checks.
- PDF `%PDF-` and DOCX/ZIP magic-byte checks.
- File size and empty-file checks.
- Server-side SHA-256 verification.
- Existing PDF/DOCX/TXT parser limits.
- Structural content checks before pages become readable.

External ClamAV or VirusTotal scanning is a follow-up. `scan_status`,
`scan_engine`, `scan_reason`, and the existing service-role scan-result function
remain available for that integration without a schema change.

## Human review

Human pre-publication review is **not** performed for clean uploads that the
author publishes. Reports, takedowns, admin quarantine, blocking, and account
moderation remain post-publication controls. Moderators can still review
duplicates, quarantine states, and legacy pending uploads.

## Rate limits

- Upload insert: **5 per 24 hours per account**.
- Upload validation: **20 per hour per account**.
- Publish attempt: **20 per hour per account**.
- Republish parse: **10 per hour per account**.
- Republish finalize: **10 per hour per account**.
- Reports: 20 per 24 hours.
- Reviews: 30 per 24 hours.
- Likes: 300 per 24 hours.
- Follows: 200 per 24 hours.

Limits are enforced in the database through the private
`rate_limit_events` ledger and `consume_rate_limit`.

## Residual risks accepted for launch

- No external malware scanner is connected to the instant path.
- The local parser is an attack surface and must be patched promptly.
- Automated checks cannot reliably detect illegal, hateful, or infringing prose.
- Moderation is reactive after publication.
- Rate limits reduce spam but do not prove a human is behind an account.
- The blue verification badge is a platform designation, not identity proof.

The production owner accepts these risks for launch and must staff moderation
and add an external scanner before scale.

## Rollback plan

1. Set server environment `INSTANT_PUBLISH_ENABLED=false` and redeploy. New
   publish requests are moved to `pending` moderator review.
2. For a hard database-side stop, also revoke execute on
   `public.publish_my_reviewed_upload(uuid, text)` or update the deployment to
   the previous app version.
3. Moderators can quarantine, block, or reject an upload with
   `public.admin_set_upload_status`.
4. A published work can be withdrawn or removed through the existing
   moderation/report controls.
5. Do not delete uploaded files or works during rollback; preserve them for
   investigation.

## Application status

- Migration application: **pending production application** in Supabase SQL Editor.
- Code: implemented in this repository.
- Authenticated production smoke test: pending.
- Basic build/type/lint checks: completed.

Sign-off recorded for the implementation directive:

David Jerry — 2026-12-22
