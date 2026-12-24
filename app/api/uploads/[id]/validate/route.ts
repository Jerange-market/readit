import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FormattedBookPage } from "../../../../lib/bookFormatting";
import { bookTextSafetyError } from "../../../../lib/bookSafety";
import { BookFileParseError, parseBookFile } from "../../../../lib/parseBookFile";
import { expectedMimeType } from "../../../../lib/publishing";
import {
  createServiceClient,
  createUserClient,
  getAccessToken,
  isMissingSchemaError,
  jsonError,
  UUID_PATTERN,
} from "../../../../lib/serverSupabase";
import { MAXIMUM_BOOK_FILE_BYTES, MAXIMUM_BOOK_FILE_SIZE_LABEL } from "../../../../lib/uploadLimits";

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

function extensionForFormat(fileFormat: string) {
  return fileFormat === "txt" ? ".txt" : fileFormat === "pdf" ? ".pdf" : ".docx";
}

const VALIDATION_INTERRUPTED_REASON = "We couldn't finish checking this upload. Please try again.";

async function markUploadForRetry(
  serviceClient: SupabaseClient,
  uploadId: string,
  userId: string,
  reason: string,
) {
  const now = new Date().toISOString();
  const { error } = await serviceClient
    .from("uploads")
    .update({
      status: "draft",
      scan_status: "failed",
      scan_engine: "basic-local-v1",
      scan_completed_at: now,
      scan_reason: reason,
      quarantine_reason: null,
      duplicate_of: null,
      ready_at: null,
      updated_at: now,
    })
    .eq("id", uploadId)
    .eq("user_id", userId);
  if (error) {
    console.error("Could not reset an upload after a validation failure:", error.message);
  }
}

async function findDuplicateUpload(
  serviceClient: SupabaseClient,
  fileSha256: string,
  uploadId: string,
) {
  let lastError: { message?: string; code?: string } | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { data, error } = await serviceClient
      .from("uploads")
      .select("id")
      .eq("file_sha256", fileSha256)
      .neq("id", uploadId)
      .in("status", ["pending", "ready", "published", "approved", "scanning"])
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!error) return { duplicate: data, error: null };
    lastError = error;
    if (attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  return { duplicate: null, error: lastError };
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return jsonError("Choose a valid upload to validate.", 400);
  }

  const accessToken = getAccessToken(request);
  if (!accessToken) {
    return jsonError("Sign in before validating a book.", 401);
  }
  const userClient = createUserClient(accessToken);
  if (!userClient) {
    console.error("Upload validation is missing Supabase environment configuration.");
    return jsonError("Upload validation is not configured.", 500);
  }
  const serviceClient = createServiceClient();
  if (!serviceClient) {
    console.error("Upload validation requires the server-only Supabase service role key.");
    return jsonError("Final review publishing is not configured on this server.", 503);
  }

  const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return jsonError("Your session is invalid. Sign in again.", 401);
  }
  const userId = userData.user.id;

  const { data: upload, error: uploadError } = await userClient
    .from("uploads")
    .select("id, user_id, file_path, file_format, mime_type, file_size_bytes, file_sha256, status, resulting_work_id")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (uploadError) {
    console.error("Could not load an upload for validation:", uploadError.message);
    return jsonError("Could not verify this upload.", 500);
  }
  if (!upload) {
    return jsonError("This upload could not be found.", 404);
  }

  const { data: beginStatus, error: beginError } = await userClient.rpc("begin_my_upload_validation", {
    p_upload_id: id,
  });
  if (beginError) {
    if (isMissingSchemaError(beginError)) {
      return jsonError("Final review publishing is temporarily unavailable. Please try again later.", 503, {
        reason_code: "migration_required",
      });
    }
    const message = beginError.message.toLowerCase();
    if (message.includes("too often")) {
      return jsonError("You have validated too many uploads recently. Please wait and try again.", 429, {
        reason_code: "rate_limited",
      });
    }
    console.error("Could not begin upload validation:", beginError.message);
    return jsonError(
      message.includes("active account") || message.includes("could not be found")
        ? beginError.message
        : "Could not start validating this upload.",
      message.includes("active account") ? 403 : 422,
      { reason_code: "validation_not_started" },
    );
  }
  if (beginStatus === "published") {
    return Response.json({
      upload_id: id,
      status: "published",
      work_id: upload.resulting_work_id,
      review_url: `/uploads/${id}/review`,
    }, { status: 409 });
  }
  if (beginStatus === "scanning") {
    return Response.json({
      upload_id: id,
      status: "scanning",
      scan_status: "scanning",
      reason_code: "scan_in_progress",
      retry_after_ms: 2000,
    }, { status: 202 });
  }

  let file: Blob | null = null;
  let fileError: { message?: string } | null = null;
  try {
    const downloaded = await userClient.storage
      .from("book-uploads")
      .download(upload.file_path);
    file = downloaded.data;
    fileError = downloaded.error;
  } catch (error) {
    console.error("Could not download an upload for validation:", error instanceof Error ? error.message : error);
    await markUploadForRetry(serviceClient, id, userId, VALIDATION_INTERRUPTED_REASON);
    return jsonError(VALIDATION_INTERRUPTED_REASON, 503, {
      reason_code: "file_download_failed",
      retryable: true,
    });
  }
  if (fileError || !file) {
    const reason = "The uploaded file could not be retrieved. Upload it again or contact support.";
    await serviceClient
      .from("uploads")
      .update({
        status: "quarantined",
        scan_status: "failed",
        scan_engine: "basic-local-v1",
        scan_completed_at: new Date().toISOString(),
        scan_reason: fileError?.message ?? "Missing file",
        quarantine_reason: reason,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", userId);
    return jsonError(reason, 422, { reason_code: "file_missing" });
  }
  if (file.size === 0 || file.size > MAXIMUM_BOOK_FILE_BYTES) {
    const reason = `The file must be between 1 byte and ${MAXIMUM_BOOK_FILE_SIZE_LABEL}.`;
    await serviceClient
      .from("uploads")
      .update({
        status: "quarantined",
        scan_status: "failed",
        scan_engine: "basic-local-v1",
        scan_completed_at: new Date().toISOString(),
        scan_reason: reason,
        quarantine_reason: reason,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", userId);
    return jsonError(reason, 413, { reason_code: "file_size_invalid" });
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch (error) {
    console.error("Could not read an upload for validation:", error instanceof Error ? error.message : error);
    await markUploadForRetry(serviceClient, id, userId, VALIDATION_INTERRUPTED_REASON);
    return jsonError(VALIDATION_INTERRUPTED_REASON, 503, {
      reason_code: "file_read_failed",
      retryable: true,
    });
  }
  const serverSha256 = createHash("sha256").update(bytes).digest("hex");
  const expectedMime = expectedMimeType(upload.file_format);
  const recordedExtension = extensionForFormat(upload.file_format);
  const pathHasExpectedExtension = upload.file_path
    .toLowerCase()
    .endsWith(recordedExtension);
  const mimeMismatch = !expectedMime || upload.mime_type !== expectedMime;
  const hashMismatch = Boolean(upload.file_sha256) && upload.file_sha256 !== serverSha256;
  const sizeMismatch = upload.file_size_bytes !== null && Number(upload.file_size_bytes) !== file.size;
  const docxMacroDetected = upload.file_format === "docx"
    && Buffer.from(bytes).toString("latin1").toLowerCase().includes("vbaproject.bin");

  if (mimeMismatch || !pathHasExpectedExtension || hashMismatch || sizeMismatch || docxMacroDetected) {
    const reason = docxMacroDetected
      ? "Macro-enabled Office files are not allowed. Save the book as a plain .docx file and try again."
      : !pathHasExpectedExtension || mimeMismatch
        ? "The file extension or MIME type does not match the supported book format."
        : "The uploaded file did not match its recorded size or fingerprint.";
    await serviceClient
      .from("uploads")
      .update({
        status: "quarantined",
        scan_status: "failed",
        scan_engine: "basic-local-v1",
        scan_completed_at: new Date().toISOString(),
        scan_reason: reason,
        quarantine_reason: reason,
        file_sha256: serverSha256,
        file_size_bytes: file.size,
        mime_type: expectedMime,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", userId);
    return jsonError(reason, 422, { reason_code: "file_metadata_mismatch" });
  }

  let formattedPages: FormattedBookPage[];
  let warnings: string[] = [];
  try {
    const parsed = await parseBookFile(bytes, upload.file_format);
    formattedPages = parsed.formattedPages;
    warnings = parsed.warnings;
  } catch (error) {
    const reason = error instanceof BookFileParseError
      ? error.message
      : "The file could not be read as a supported book.";
    const code = error instanceof BookFileParseError ? error.code : "BOOK_PARSE_FAILED";
    await serviceClient
      .from("uploads")
      .update({
        status: "quarantined",
        scan_status: "failed",
        scan_engine: "basic-local-v1",
        scan_completed_at: new Date().toISOString(),
        scan_reason: `${code}: ${reason}`.slice(0, 1000),
        quarantine_reason: reason,
        parsed_page_count: 0,
        parsed_chapter_count: 0,
        parsed_pages: [],
        parsed_metadata: { error_code: code, error: reason },
        file_sha256: serverSha256,
        file_size_bytes: file.size,
        mime_type: expectedMime,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", userId);
    return jsonError(reason, 422, { reason_code: "parse_failed", code });
  }

  if (formattedPages.length === 0) {
    const reason = "No readable text was found in the file.";
    await serviceClient
      .from("uploads")
      .update({
        status: "quarantined",
        scan_status: "failed",
        scan_engine: "basic-local-v1",
        scan_completed_at: new Date().toISOString(),
        scan_reason: reason,
        quarantine_reason: reason,
        parsed_page_count: 0,
        parsed_chapter_count: 0,
        parsed_pages: [],
        parsed_metadata: { error_code: "EMPTY_TEXT", error: reason },
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", userId);
    return jsonError(reason, 422, { reason_code: "empty_text" });
  }

  const safetyError = formattedPages
    .map((page) => bookTextSafetyError(page.content))
    .find((reason) => reason !== null);
  if (safetyError) {
    await serviceClient
      .from("uploads")
      .update({
        status: "quarantined",
        scan_status: "failed",
        scan_engine: "basic-local-v1",
        scan_completed_at: new Date().toISOString(),
        scan_reason: safetyError,
        quarantine_reason: safetyError,
        parsed_page_count: formattedPages.length,
        parsed_chapter_count: chapterSummary(formattedPages).length,
        parsed_pages: formattedPages.map((page) => ({
          chapter_title: page.chapterTitle,
          content: page.content,
        })),
        parsed_metadata: { error_code: "CONTENT_SAFETY", error: safetyError },
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", userId);
    return jsonError(safetyError, 422, { reason_code: "content_safety_failed" });
  }

  const chapters = chapterSummary(formattedPages);
  const parsedMetadata = {
    chapters,
    preview: formattedPages[0]?.content.slice(0, 2000) ?? "",
    warnings,
    file_format: upload.file_format,
    mime_type: expectedMime,
    file_size_bytes: file.size,
    parsed_at: new Date().toISOString(),
  };

  const { duplicate, error: duplicateError } = await findDuplicateUpload(serviceClient, serverSha256, id);
  if (duplicateError) {
    console.error("Could not check for a duplicate upload:", duplicateError.message ?? "Unknown error");
    await markUploadForRetry(serviceClient, id, userId, VALIDATION_INTERRUPTED_REASON);
    return jsonError(VALIDATION_INTERRUPTED_REASON, 503, {
      reason_code: "duplicate_check_failed",
      retryable: true,
    });
  }

  const now = new Date().toISOString();
  const isDuplicate = Boolean(duplicate?.id);
  const nextStatus = isDuplicate ? "pending" : "ready";
  const reason = isDuplicate
    ? "Duplicate file detected. A moderator will review it before it can be published."
    : null;

  const { error: updateError } = await serviceClient
    .from("uploads")
    .update({
      status: nextStatus,
      scan_status: "clean",
      scan_engine: "basic-local-v1",
      scan_completed_at: now,
      scan_reason: null,
      quarantine_reason: reason,
      duplicate_of: duplicate?.id ?? null,
      parsed_page_count: formattedPages.length,
      parsed_chapter_count: chapters.length,
      parsed_metadata: parsedMetadata,
      parsed_pages: formattedPages.map((page) => ({
        chapter_title: page.chapterTitle,
        content: page.content,
      })),
      file_sha256: serverSha256,
      file_size_bytes: file.size,
      mime_type: expectedMime,
      ready_at: isDuplicate ? null : now,
      updated_at: now,
    })
    .eq("id", id)
    .eq("user_id", userId);
  if (updateError) {
    console.error("Could not record upload validation:", updateError.message);
    await markUploadForRetry(serviceClient, id, userId, VALIDATION_INTERRUPTED_REASON);
    return jsonError(VALIDATION_INTERRUPTED_REASON, 503, {
      reason_code: "validation_save_failed",
      retryable: true,
    });
  }

  return Response.json({
    upload_id: id,
    status: nextStatus,
    scan_status: "clean",
    reason,
    page_count: formattedPages.length,
    chapter_count: chapters.length,
    review_url: `/uploads/${id}/review`,
  });
}
