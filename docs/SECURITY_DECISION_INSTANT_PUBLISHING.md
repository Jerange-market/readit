# Security decision: instant book publishing

Status: accepted for launch with controls; production-owner sign-off is tracked in
[`RELEASE_SIGNOFF_INSTANT_PUBLISH.md`](./RELEASE_SIGNOFF_INSTANT_PUBLISH.md).
Date: 2026-12-22

## Context

ReadIt now uses a lean author **Final Review & Publish** flow. An active account
uploads a TXT, PDF, or DOCX file as a private draft. The server validates and
parses it, stores the formatted pages, records a basic local scan result, and
moves it to `ready` or a review state. The author confirms metadata, cover,
chapters, preview, text-to-speech, rights, Terms, and Privacy before the publish
request.

The original binary stays in the private `book-uploads` bucket; the reader
receives only text extracted server-side, formatted, and HTML-escaped before
storage and rendering.

The risk is not that an uploaded file executes in a reader's browser. The risks
are:

- Malware or a parser exploit in the server-side extraction pipeline.
- Copyright infringement, illegal content, harassment, spam, or other policy
  violations becoming public after the author publishes but before a moderator
  can intervene.
- Storage and moderation abuse by automated accounts.
- A misleading verification badge being treated as identity proof.

## Decision

Use **Option B: controlled instant publishing** after the author's final review.
The server enforces validation, scan, rights, Terms, Privacy, duplicate, file,
and rate-limit gates. A clean publish is immediate. Post-publication reports,
takedowns, quarantine, blocking, and account moderation remain active.

Do not claim that the platform performs an external malware scan when it does
not. The launch engine is `basic-local-v1`; ClamAV/VirusTotal is a follow-up.

This decision is appropriate only if the production owner accepts residual risk
and provides moderation coverage. It is not a statement that the platform is
risk-free.

## Controls in the repository

- Active-account checks and owner checks in upload, validation, publish,
  republish, pin, and delete database functions.
- File-size limits, extension/MIME checks, and TXT/PDF/DOCX signature checks.
- Server-side SHA-256 verification and duplicate-file holds.
- PDF parsing with `isEvalSupported: false`; extracted text only is rendered.
- HTML escaping before page content is stored.
- Private original-file storage with owner/moderator-only read policies.
- Database-enforced per-account rate limits for uploads, validation, publish,
  republish, reports, reviews, likes, and follows.
- Structural content checks for control characters, bidirectional overrides,
  and invisible-character abuse.
- Author rights, Terms, and Privacy confirmations stored with versions.
- User reports, moderator review, account suspension, quarantine, and book
  withdrawal.
- Owner-only permanent deletion with a Yes/No confirmation.

## Residual risk

- No malware scanner is connected to the instant-publish path.
- No automated classifier can reliably detect illegal or abusive prose.
- A determined uploader can still publish original content that violates policy
  until a report is reviewed.
- Rate limits reduce abuse but do not prove a human is behind an account.
- The blue badge is a platform designation, not identity verification.

## Required before scale

1. Connect a malware scanner to uploaded binaries (for example ClamAV or a
   managed scanning service) and record results through the existing
   `record_upload_scan_result` service-role function.
2. Staff a moderation queue with response-time targets and a takedown process.
3. Add production error monitoring and alerts for parser/storage/database
   failures.
4. Keep legal terms, content policy, and the `/verification` page accurate.
5. Revisit this decision if abuse, legal requirements, or traffic increases.

## Sign-off

The recorded decision owner is David Jerry. The formal decision, rate limits,
rollback plan, and residual-risk acceptance are in
[`RELEASE_SIGNOFF_INSTANT_PUBLISH.md`](./RELEASE_SIGNOFF_INSTANT_PUBLISH.md).
