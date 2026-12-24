import {
  formatStructuredBookChapters,
  type FormattedBookPage,
} from "../../../../lib/bookFormatting";
import { bookTextSafetyError } from "../../../../lib/bookSafety";
import {
  UPLOAD_AGREEMENT_VERSION,
  PRIVACY_VERSION,
  TERMS_VERSION,
  isPublishingGenre,
  isPublishedUploadStatus,
} from "../../../../lib/publishing";
import {
  createServiceClient,
  createUserClient,
  getAccessToken,
  isMissingSchemaError,
  jsonError,
  readBoundedBody,
  UUID_PATTERN,
} from "../../../../lib/serverSupabase";
import {
  MAXIMUM_BOOK_PAGES,
  MAXIMUM_EXTRACTED_TEXT_BYTES,
} from "../../../../lib/uploadLimits";

const MAXIMUM_REVIEW_BODY_BYTES = 5_000_000;
const MAXIMUM_EDITABLE_CHAPTERS = 500;

type ReviewUpload = {
  id: string;
  user_id: string;
  title: string;
  subtitle: string | null;
  author_display: string | null;
  description: string | null;
  language: string;
  genre: string;
  file_path: string;
  file_format: string;
  original_file_name: string | null;
  mime_type: string | null;
  file_size_bytes: number | string | null;
  cover_path: string | null;
  cover_mime_type: string | null;
  status: string;
  scan_status: string;
  scan_engine: string | null;
  scan_reason: string | null;
  quarantine_reason: string | null;
  duplicate_of: string | null;
  parsed_page_count: number;
  parsed_chapter_count: number;
  parsed_pages: Array<{ chapter_title?: string | null; content?: string }> | null;
  parsed_metadata: {
    chapters?: Array<{ title?: string; page_count?: number }>;
    preview?: string;
    warnings?: string[];
  } | null;
  rights_confirmed: boolean;
  rights_confirmed_at: string | null;
  agreement_version: string;
  terms_version: string | null;
  privacy_version: string | null;
  ready_at: string | null;
  publish_requested_at: string | null;
  published_at: string | null;
  resulting_work_id: string | null;
  created_at: string;
  updated_at: string;
};

const REVIEW_COLUMNS = [
  "id", "user_id", "title", "subtitle", "author_display", "description",
  "language", "genre", "file_path", "file_format", "original_file_name",
  "mime_type", "file_size_bytes", "cover_path", "cover_mime_type", "status",
  "scan_status", "scan_engine", "scan_reason", "quarantine_reason",
  "duplicate_of", "parsed_page_count", "parsed_chapter_count",
  "parsed_pages", "parsed_metadata", "rights_confirmed", "rights_confirmed_at",
  "agreement_version", "terms_version", "privacy_version", "ready_at",
  "publish_requested_at", "published_at", "resulting_work_id",
  "created_at", "updated_at",
].join(", ");

function chapterSummary(pages: FormattedBookPage[]) {
  const chapters: Array<{ title: string; page_count: number }> = [];
  for (const page of pages) {
    const title = page.chapterTitle?.trim() || "Full text";
    const last = chapters[chapters.length - 1];
    if (last?.title === title) {
      last.page_count += 1;
    } else {
      chapters.push({ title, page_count: 1 });
    }
  }
  return chapters;
}

function groupEditableChapters(
  pages: Array<{ chapter_title?: string | null; content?: string }> | null | undefined,
  metadataChapters: Array<{ title?: string; page_count?: number }> | undefined,
) {
  const groups: Array<{ title: string; contents: string[]; pageCount: number }> = [];
  let previousTitle: string | null | undefined;
  let hasPage = false;

  for (const page of Array.isArray(pages) ? pages : []) {
    const rawTitle = typeof page.chapter_title === "string" && page.chapter_title.trim()
      ? page.chapter_title.trim()
      : "Full text";
    const content = typeof page.content === "string" ? page.content : "";
    const last = groups[groups.length - 1];
    if (hasPage && page.chapter_title === previousTitle && last) {
      last.contents.push(content);
      last.pageCount += 1;
      continue;
    }
    groups.push({ title: rawTitle, contents: [content], pageCount: 1 });
    previousTitle = page.chapter_title;
    hasPage = true;
  }

  if (groups.length > 0) {
    return groups.map((group) => ({
      title: group.title,
      content: group.contents.filter(Boolean).join("\n\n"),
      page_count: group.pageCount,
    }));
  }

  return (metadataChapters ?? []).map((chapter) => ({
    title: typeof chapter.title === "string" && chapter.title.trim() ? chapter.title.trim() : "Full text",
    content: "",
    page_count: Number(chapter.page_count ?? 0),
  }));
}

function publishBlockers(upload: ReviewUpload, instantPublishingEnabled: boolean) {
  if (isPublishedUploadStatus(upload.status) && upload.resulting_work_id) {
    return [];
  }

  const blockers: Array<{ code: string; message: string }> = [];
  if (upload.status === "scanning" || upload.scan_status === "scanning") {
    blockers.push({ code: "scan_in_progress", message: "The file is still being scanned." });
  }
  if (upload.scan_status !== "clean") {
    blockers.push({
      code: "scan_not_clean",
      message: upload.scan_reason || upload.quarantine_reason || "The file has not passed validation.",
    });
  }
  if (upload.duplicate_of) {
    blockers.push({
      code: "duplicate_review",
      message: "This file matches another upload and needs moderator review.",
    });
  }
  if (!upload.rights_confirmed_at || !upload.rights_confirmed) {
    blockers.push({
      code: "rights_required",
      message: "Confirm that you own this work or it is legally in the Public Domain.",
    });
  }
  if (upload.terms_version !== TERMS_VERSION || upload.privacy_version !== PRIVACY_VERSION) {
    blockers.push({
      code: "terms_required",
      message: "Accept the current Terms and Privacy Policy.",
    });
  }
  if (upload.agreement_version !== UPLOAD_AGREEMENT_VERSION) {
    blockers.push({
      code: "agreement_required",
      message: "The upload agreement is out of date.",
    });
  }
  if (upload.parsed_page_count < 1) {
    blockers.push({ code: "content_missing", message: "No parsed book pages are available." });
  }
  if (!upload.title.trim()) {
    blockers.push({ code: "title_required", message: "Add a book title." });
  }
  if (!upload.language.trim()) {
    blockers.push({ code: "language_required", message: "Choose a language." });
  }
  if (!isPublishingGenre(upload.genre)) {
    blockers.push({ code: "genre_invalid", message: "Choose a valid category." });
  }
  if (!instantPublishingEnabled) {
    blockers.push({
      code: "manual_review_required",
      message: "Instant publishing is disabled. A moderator must review this upload.",
    });
  }
  if (upload.status !== "ready") {
    blockers.push({
      code: "status_not_ready",
      message: upload.status === "pending" || upload.status === "quarantined"
        ? "A moderator must clear this upload before it can be published."
        : "This upload is not ready for final review yet.",
    });
  }
  return blockers;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return jsonError("Choose a valid upload to review.", 400);
  }
  const accessToken = getAccessToken(request);
  if (!accessToken) return jsonError("Sign in to review this upload.", 401);
  const userClient = createUserClient(accessToken);
  if (!userClient) {
    console.error("Upload review is missing Supabase environment configuration.");
    return jsonError("Upload review is not configured.", 500);
  }
  const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return jsonError("Your session is invalid. Sign in again.", 401);
  }

  const { data, error } = await userClient
    .from("uploads")
    .select(REVIEW_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) {
    if (isMissingSchemaError(error)) {
      return jsonError("Final review publishing is temporarily unavailable. Please try again later.", 503, {
        reason_code: "migration_required",
      });
    }
    console.error("Could not load an upload for review:", error.message);
    return jsonError("Could not load this upload.", 500);
  }
  if (!data) return jsonError("This upload could not be found.", 404);

  const upload = data as unknown as ReviewUpload;
  const isOwner = upload.user_id === userData.user.id;
  let isModerator = false;
  if (!isOwner) {
    const { data: moderatorResult } = await userClient.rpc("is_readit_moderator");
    isModerator = Boolean(moderatorResult);
    if (!isModerator) return jsonError("This upload could not be found.", 404);
  }

  let coverPreviewUrl: string | null = null;
  if (upload.cover_path) {
    const { data: signedCover } = await userClient.storage
      .from("book-covers-pending")
      .createSignedUrl(upload.cover_path, 300);
    coverPreviewUrl = signedCover?.signedUrl ?? null;
  }

  const instantPublishingEnabled = process.env.INSTANT_PUBLISH_ENABLED !== "false";
  const blockers = publishBlockers(upload, instantPublishingEnabled);
  const chapters = groupEditableChapters(upload.parsed_pages, upload.parsed_metadata?.chapters).map((chapter, index) => ({
    index,
    title: chapter.title,
    page_count: chapter.page_count,
    content: chapter.content,
  }));

  return Response.json({
    upload: {
      id: upload.id,
      user_id: upload.user_id,
      title: upload.title,
      subtitle: upload.subtitle,
      author_display: upload.author_display,
      description: upload.description,
      language: upload.language,
      genre: upload.genre,
      file_path: upload.file_path,
      file_format: upload.file_format,
      original_file_name: upload.original_file_name,
      mime_type: upload.mime_type,
      file_size_bytes: upload.file_size_bytes,
      cover_path: upload.cover_path,
      cover_mime_type: upload.cover_mime_type,
      cover_preview_url: coverPreviewUrl,
      status: upload.status,
      scan_status: upload.scan_status,
      scan_engine: upload.scan_engine,
      scan_reason: upload.scan_reason,
      quarantine_reason: upload.quarantine_reason,
      duplicate_of: isModerator ? upload.duplicate_of : upload.duplicate_of ? "another upload" : null,
      parsed_page_count: upload.parsed_page_count,
      parsed_chapter_count: upload.parsed_chapter_count,
      rights_confirmed: upload.rights_confirmed,
      rights_confirmed_at: upload.rights_confirmed_at,
      agreement_version: upload.agreement_version,
      terms_version: upload.terms_version,
      privacy_version: upload.privacy_version,
      ready_at: upload.ready_at,
      publish_requested_at: upload.publish_requested_at,
      published_at: upload.published_at,
      resulting_work_id: upload.resulting_work_id,
      created_at: upload.created_at,
      updated_at: upload.updated_at,
    },
    parsed: {
      chapters,
      preview: upload.parsed_metadata?.preview ?? "",
      warnings: upload.parsed_metadata?.warnings ?? [],
    },
    versions: {
      agreement: UPLOAD_AGREEMENT_VERSION,
      terms: TERMS_VERSION,
      privacy: PRIVACY_VERSION,
    },
    viewer: {
      is_owner: isOwner,
      is_moderator: isModerator,
      can_publish: isOwner,
    },
    instant_publish_enabled: instantPublishingEnabled,
    publish_eligible: blockers.length === 0,
    blockers,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return jsonError("Choose a valid upload to update.", 400);
  }
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAXIMUM_REVIEW_BODY_BYTES) return jsonError("The review update is too large.", 413);

  const accessToken = getAccessToken(request);
  if (!accessToken) return jsonError("Sign in to update this upload.", 401);
  const userClient = createUserClient(accessToken);
  if (!userClient) {
    console.error("Upload review is missing Supabase environment configuration.");
    return jsonError("Upload review is not configured.", 500);
  }
  const serviceClient = createServiceClient();
  if (!serviceClient) {
    console.error("Upload review updates require the server-only Supabase service role key.");
    return jsonError("Final review publishing is not configured on this server.", 503);
  }
  const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return jsonError("Your session is invalid. Sign in again.", 401);
  }

  const { data, error } = await userClient
    .from("uploads")
    .select(REVIEW_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("Could not load an upload for update:", error.message);
    return jsonError("Could not load this upload.", 500);
  }
  if (!data) return jsonError("This upload could not be found.", 404);
  const upload = data as unknown as ReviewUpload;
  const isOwner = upload.user_id === userData.user.id;
  let isModerator = false;
  if (!isOwner) {
    const { data: moderatorResult } = await userClient.rpc("is_readit_moderator");
    isModerator = Boolean(moderatorResult);
    if (!isModerator) return jsonError("This upload could not be found.", 404);
  }

  const bodyBytes = await readBoundedBody(request, MAXIMUM_REVIEW_BODY_BYTES);
  if (!bodyBytes) return jsonError("The review update is too large.", 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(new TextDecoder().decode(bodyBytes)) as Record<string, unknown>;
  } catch {
    return jsonError("The review update was not valid JSON.", 400);
  }

  const published = isPublishedUploadStatus(upload.status);
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  const workUpdate: Record<string, unknown> = {};

  const stringField = (
    key: string,
    column: string,
    maximum: number,
    options: { allowEmpty?: boolean; workColumn?: string } = {},
  ) => {
    if (!(key in body)) return null;
    const value = body[key];
    if (typeof value !== "string") return `${key} must be text.`;
    const trimmed = value.trim();
    if (!options.allowEmpty && !trimmed) return `${key} cannot be empty.`;
    if (trimmed.length > maximum) return `${key} is too long.`;
    update[column] = trimmed || null;
    if (options.workColumn) workUpdate[options.workColumn] = trimmed || null;
    return null;
  };

  const fieldErrors = [
    stringField("title", "title", 200, { workColumn: "title" }),
    stringField("subtitle", "subtitle", 200, { allowEmpty: true, workColumn: "subtitle" }),
    stringField("author_display", "author_display", 120, { allowEmpty: true, workColumn: "author_display" }),
    stringField("description", "description", 3000, { allowEmpty: true, workColumn: "description" }),
    stringField("language", "language", 20, { workColumn: "language" }),
  ].filter(Boolean);
  if (fieldErrors.length > 0) return jsonError(String(fieldErrors[0]), 400);

  if ("genre" in body) {
    if (typeof body.genre !== "string" || !isPublishingGenre(body.genre)) {
      return jsonError("Choose a valid book category.", 400);
    }
    update.genre = body.genre;
    workUpdate.section = body.genre;
  }

  if ("cover_path" in body || "cover_mime_type" in body) {
    if (published) return jsonError("The cover cannot be changed after publishing from this page.", 409);
    const coverPath = body.cover_path;
    const coverMime = body.cover_mime_type;
    if (coverPath === null && coverMime === null) {
      update.cover_path = null;
      update.cover_mime_type = null;
    } else if (
      typeof coverPath !== "string"
      || typeof coverMime !== "string"
      || !coverPath.startsWith(`${upload.user_id}/`)
      || !["image/jpeg", "image/png", "image/webp"].includes(coverMime)
    ) {
      return jsonError("Choose a valid JPG, PNG, or WebP cover owned by this account.", 400);
    } else {
      const { error: coverError } = await serviceClient.storage
        .from("book-covers-pending")
        .createSignedUrl(coverPath, 60);
      if (coverError) return jsonError("The uploaded cover could not be found.", 422);
      update.cover_path = coverPath;
      update.cover_mime_type = coverMime;
    }
  }

  if ("chapter_titles" in body) {
    if (published) return jsonError("Chapter titles cannot be changed after publishing from this page.", 409);
    const titles = body.chapter_titles;
    if (!Array.isArray(titles) || !titles.every((title) => typeof title === "string")) {
      return jsonError("Chapter titles must be a list of text values.", 400);
    }
    const cleanTitles = titles.map((title) => title.trim());
    if (cleanTitles.some((title) => !title || title.length > 120)) {
      return jsonError("Each chapter title must be between 1 and 120 characters.", 400);
    }
    const { data: pagesData, error: pagesError } = await serviceClient
      .from("uploads")
      .select("parsed_pages, parsed_metadata")
      .eq("id", id)
      .single();
    if (pagesData) {
      const pages = Array.isArray(pagesData.parsed_pages)
        ? pagesData.parsed_pages as Array<{ chapter_title?: string | null; content?: string }>
        : [];
      let chapterIndex = -1;
      let previousTitle: string | null | undefined;
      const renamedPages = pages.map((page) => {
        if (page.chapter_title !== previousTitle) {
          chapterIndex += 1;
          previousTitle = page.chapter_title;
        }
        return {
          ...page,
          chapter_title: cleanTitles[chapterIndex] ?? page.chapter_title ?? null,
        };
      });
      const metadata = (pagesData.parsed_metadata ?? {}) as Record<string, unknown>;
      const metadataChapters = Array.isArray(metadata.chapters)
        ? metadata.chapters as Array<Record<string, unknown>>
        : [];
      update.parsed_pages = renamedPages;
      update.parsed_metadata = {
        ...metadata,
        chapters: metadataChapters.map((chapter, index) => ({
          ...chapter,
          title: cleanTitles[index] ?? chapter.title ?? "Full text",
        })),
      };
    } else if (pagesError) {
      console.error("Could not load parsed pages for chapter rename:", pagesError.message);
      return jsonError("Could not rename chapters. Please try again.", 500);
    }
  }

  if ("chapters" in body) {
    if (published) return jsonError("Book text cannot be changed after publishing from this page.", 409);
    if (!isOwner) return jsonError("Only the uploader can edit this book's text.", 403);
    const rawChapters = body.chapters;
    if (!Array.isArray(rawChapters) || rawChapters.length < 1 || rawChapters.length > MAXIMUM_EDITABLE_CHAPTERS) {
      return jsonError(`Add between 1 and ${MAXIMUM_EDITABLE_CHAPTERS} chapters.`, 400);
    }

    const cleanChapters: Array<{ title: string; content: string }> = [];
    let textCharacters = 0;
    for (const [index, rawChapter] of rawChapters.entries()) {
      if (!rawChapter || typeof rawChapter !== "object" || Array.isArray(rawChapter)) {
        return jsonError(`Chapter ${index + 1} is not valid.`, 400);
      }
      const record = rawChapter as Record<string, unknown>;
      if (typeof record.title !== "string" || typeof record.content !== "string") {
        return jsonError(`Chapter ${index + 1} needs a title and text.`, 400);
      }
      const chapterTitle = record.title.trim();
      const chapterContent = record.content.replace(/\r\n?/gu, "\n").trim();
      if (!chapterTitle) return jsonError(`Chapter ${index + 1} needs a title.`, 400);
      if (chapterTitle.length > 120) {
        return jsonError(`Chapter ${index + 1} title must be 120 characters or fewer.`, 400);
      }
      if (!chapterContent) return jsonError(`Chapter ${index + 1} needs some text.`, 400);
      const safetyError = bookTextSafetyError(chapterTitle) || bookTextSafetyError(chapterContent);
      if (safetyError) return jsonError(safetyError, 422);
      textCharacters += chapterTitle.length + chapterContent.length;
      if (textCharacters > MAXIMUM_EXTRACTED_TEXT_BYTES) {
        return jsonError("This book is longer than the 1 MB text limit.", 413);
      }
      cleanChapters.push({ title: chapterTitle, content: chapterContent });
    }

    const formattedPages = formatStructuredBookChapters(cleanChapters);
    if (formattedPages.length === 0) return jsonError("Add some story text before saving.", 400);
    if (formattedPages.length > MAXIMUM_BOOK_PAGES) {
      return jsonError(`This book is longer than the ${MAXIMUM_BOOK_PAGES}-page limit.`, 413);
    }

    const summary = chapterSummary(formattedPages);
    const now = new Date().toISOString();
    const existingMetadata = (upload.parsed_metadata ?? {}) as Record<string, unknown>;
    update.parsed_pages = formattedPages.map((page) => ({
      chapter_title: page.chapterTitle,
      content: page.content,
    }));
    update.parsed_page_count = formattedPages.length;
    update.parsed_chapter_count = summary.length;
    update.parsed_metadata = {
      ...existingMetadata,
      chapters: summary,
      preview: formattedPages[0]?.content.slice(0, 2000) ?? "",
      edited_at: now,
      manually_edited: true,
    };
    update.updated_at = now;
  }

  if (body.rights_confirmed === true) {
    update.rights_confirmed_at = new Date().toISOString();
  }
  if (body.rights_confirmed === false) update.rights_confirmed_at = null;
  if (body.terms_accepted === true) update.terms_version = TERMS_VERSION;
  if (body.terms_accepted === false) update.terms_version = null;
  if (body.privacy_accepted === true) update.privacy_version = PRIVACY_VERSION;
  if (body.privacy_accepted === false) update.privacy_version = null;

  const sensitiveKeys = ["rights_confirmed", "terms_accepted", "privacy_accepted", "chapter_titles", "chapters"];
  const metadataOnly = Object.keys(update).every((key) => (
    key === "updated_at" || ["title", "subtitle", "author_display", "description", "language", "genre"].includes(key)
  )) && !sensitiveKeys.some((key) => key in body);

  if (published && !metadataOnly) {
    return jsonError("Only metadata can be edited after publishing from this page.", 409);
  }

  if (Object.keys(update).length === 1 && Object.keys(workUpdate).length === 0) {
    return jsonError("No supported review fields were provided.", 400);
  }

  const { error: updateError } = await serviceClient
    .from("uploads")
    .update(update)
    .eq("id", id);
  if (updateError) {
    console.error("Could not update upload review metadata:", updateError.message);
    return jsonError("Could not save these review details. Please try again.", 500);
  }

  if (published && upload.resulting_work_id && Object.keys(workUpdate).length > 0) {
    const { error: workUpdateError } = await serviceClient
      .from("works")
      .update(workUpdate)
      .eq("id", upload.resulting_work_id);
    if (workUpdateError) {
      console.error("Could not update published work metadata:", workUpdateError.message);
      return jsonError("The book metadata could not be updated. Please try again.", 500);
    }
  }

  await serviceClient.from("upload_events").insert({
    upload_id: id,
    actor_id: userData.user.id,
    event_type: "metadata_updated",
    metadata: {
      fields: Object.keys(update).filter((key) => key !== "updated_at"),
      text_edited: "chapters" in body,
      moderator_override: isModerator && !isOwner,
      published,
    },
  });

  return Response.json({ ok: true });
}
