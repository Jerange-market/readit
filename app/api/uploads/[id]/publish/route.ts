import { isPublishedUploadStatus } from "../../../../lib/publishing";
import {
  createServiceClient,
  createUserClient,
  getAccessToken,
  isMissingSchemaError,
  UUID_PATTERN,
} from "../../../../lib/serverSupabase";

type PublishUpload = {
  id: string;
  user_id: string;
  title: string;
  file_path: string;
  cover_path: string | null;
  cover_mime_type: string | null;
  status: string;
  scan_status: string;
  scan_engine: string | null;
  duplicate_of: string | null;
  rights_confirmed: boolean;
  rights_confirmed_at: string | null;
  terms_version: string | null;
  privacy_version: string | null;
  agreement_version: string;
  parsed_page_count: number;
  resulting_work_id: string | null;
};

const PUBLISH_COLUMNS = [
  "id", "user_id", "title", "file_path", "cover_path", "cover_mime_type",
  "status", "scan_status", "scan_engine", "duplicate_of", "rights_confirmed",
  "rights_confirmed_at", "terms_version", "privacy_version",
  "agreement_version", "parsed_page_count", "resulting_work_id",
].join(", ");

function publishFailure(
  reason_code: string,
  message: string,
  status = 422,
  options: {
    can_retry?: boolean;
    upload_status?: string | null;
    scan_status?: string | null;
  } = {},
) {
  return Response.json({
    error: true,
    reason_code,
    message,
    can_retry: options.can_retry ?? true,
    status: options.upload_status ?? null,
    scan_status: options.scan_status ?? null,
  }, { status });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
    return publishFailure("invalid_upload", "Choose a valid upload to publish.", 400);
  }

  const accessToken = getAccessToken(request);
  if (!accessToken) {
    return publishFailure("sign_in_required", "Sign in before publishing a book.", 401, { can_retry: false });
  }
  const userClient = createUserClient(accessToken);
  if (!userClient) {
    console.error("Upload publishing is missing Supabase environment configuration.");
    return publishFailure("not_configured", "Publishing is not configured.", 500, { can_retry: false });
  }
  const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return publishFailure("session_invalid", "Your session is invalid. Sign in again.", 401, { can_retry: false });
  }

  const { data, error } = await userClient
    .from("uploads")
    .select(PUBLISH_COLUMNS)
    .eq("id", id)
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (error) {
    if (isMissingSchemaError(error)) {
      return publishFailure(
        "migration_required",
        "Final review publishing is temporarily unavailable. Please try again later.",
        503,
      );
    }
    console.error("Could not load an upload for publishing:", error.message);
    return publishFailure("upload_lookup_failed", "Could not verify this upload.", 500);
  }
  if (!data) {
    return publishFailure("upload_not_found", "This upload could not be found.", 404, { can_retry: false });
  }
  const upload = data as unknown as PublishUpload;

  if (isPublishedUploadStatus(upload.status) && upload.resulting_work_id) {
    return Response.json({
      work_id: upload.resulting_work_id,
      public_url: `/works/${upload.resulting_work_id}`,
      status: "published",
      idempotent: true,
    });
  }

  const instantPublishingEnabled = process.env.INSTANT_PUBLISH_ENABLED !== "false";
  if (!instantPublishingEnabled) {
    const serviceClient = createServiceClient();
    if (serviceClient) {
      await serviceClient
        .from("uploads")
        .update({
          status: "pending",
          quarantine_reason: "Instant publishing is disabled. A moderator will review this upload.",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
    }
    return publishFailure(
      "manual_review_required",
      "Instant publishing is disabled. This upload needs moderator review.",
      409,
      { upload_status: "pending", scan_status: upload.scan_status },
    );
  }

  if (upload.status === "scanning" || upload.scan_status === "scanning") {
    return publishFailure(
      "scan_in_progress",
      "The file is still being scanned. This page will check again shortly.",
      202,
      { upload_status: upload.status, scan_status: upload.scan_status },
    );
  }
  if (upload.duplicate_of) {
    return publishFailure(
      "duplicate_review",
      "This file matches another upload and needs moderator review before publishing.",
      409,
      { upload_status: upload.status, scan_status: upload.scan_status },
    );
  }
  if (upload.status !== "ready") {
    return publishFailure(
      "not_ready",
      "This book is not ready to publish. Complete final review or resolve the review reason first.",
      422,
      { upload_status: upload.status, scan_status: upload.scan_status },
    );
  }
  if (upload.scan_status !== "clean") {
    return publishFailure(
      "scan_not_clean",
      "This book has not passed the required validation scan.",
      422,
      { upload_status: upload.status, scan_status: upload.scan_status },
    );
  }
  if (!upload.rights_confirmed_at || !upload.rights_confirmed) {
    return publishFailure("rights_required", "Confirm your rights before publishing.", 422, {
      upload_status: upload.status,
      scan_status: upload.scan_status,
    });
  }
  if (!upload.terms_version || !upload.privacy_version) {
    return publishFailure("terms_required", "Accept the Terms and Privacy Policy before publishing.", 422, {
      upload_status: upload.status,
      scan_status: upload.scan_status,
    });
  }
  if (upload.parsed_page_count < 1) {
    return publishFailure("content_missing", "No parsed book pages are available.", 422, {
      upload_status: upload.status,
      scan_status: upload.scan_status,
    });
  }

  const { error: fileCheckError } = await userClient.storage
    .from("book-uploads")
    .createSignedUrl(upload.file_path, 60);
  if (fileCheckError) {
    return publishFailure("file_missing", "The original uploaded file could not be found.", 422, {
      upload_status: upload.status,
      scan_status: upload.scan_status,
    });
  }

  let publicCoverUrl: string | null = null;
  const serviceClient = createServiceClient();
  if (upload.cover_path) {
    if (!serviceClient) {
      return publishFailure(
        "cover_publish_unavailable",
        "The cover publishing service is not configured. Contact ReadIt support.",
        503,
      );
    }
    const { data: coverFile, error: coverDownloadError } = await serviceClient.storage
      .from("book-covers-pending")
      .download(upload.cover_path);
    if (coverDownloadError || !coverFile) {
      return publishFailure("cover_missing", "The uploaded cover could not be found.", 422);
    }
    const publicCoverPath = `${upload.id}/cover`;
    const { error: coverUploadError } = await serviceClient.storage
      .from("book-covers")
      .upload(publicCoverPath, coverFile, {
        contentType: upload.cover_mime_type ?? coverFile.type ?? "application/octet-stream",
        upsert: true,
      });
    if (coverUploadError) {
      console.error("Could not publish an upload cover:", coverUploadError.message);
      return publishFailure("cover_publish_failed", "The cover could not be prepared for publishing.", 500);
    }
    publicCoverUrl = serviceClient.storage.from("book-covers").getPublicUrl(publicCoverPath).data.publicUrl;
  }

  const { data: workId, error: publishError } = await userClient.rpc("publish_my_reviewed_upload", {
    p_upload_id: id,
    p_cover_url: publicCoverUrl,
  });

  if (publishError) {
    console.error("Could not publish a reviewed upload:", publishError.message);
    const message = publishError.message.toLowerCase();
    const missingSetup = isMissingSchemaError(publishError);
    let reasonCode = "publish_failed";
    let friendlyMessage = "Could not publish this book. Please try again.";
    let status = 422;
    if (missingSetup) {
      reasonCode = "migration_required";
      friendlyMessage = "Final review publishing is temporarily unavailable. Please try again later.";
      status = 503;
    } else if (message.includes("too often")) {
      reasonCode = "rate_limited";
      friendlyMessage = "You have tried to publish too often. Please wait and try again.";
      status = 429;
    } else if (message.includes("scan_in_progress")) {
      reasonCode = "scan_in_progress";
      friendlyMessage = "The file is still being scanned. This page will check again shortly.";
      status = 202;
    } else if (message.includes("matches another upload")) {
      reasonCode = "duplicate_review";
      friendlyMessage = "This file matches another upload and needs moderator review.";
      status = 409;
    } else if (message.includes("rights")) {
      reasonCode = "rights_required";
      friendlyMessage = "Confirm your rights before publishing.";
    } else if (message.includes("terms") || message.includes("privacy")) {
      reasonCode = "terms_required";
      friendlyMessage = "Accept the current Terms and Privacy Policy before publishing.";
    } else if (message.includes("not ready")) {
      reasonCode = "not_ready";
      friendlyMessage = "This book is not ready to publish. Complete final review first.";
    } else if (message.includes("cover")) {
      reasonCode = "cover_required";
      friendlyMessage = "The book cover is missing or invalid.";
    }

    if (serviceClient) {
      await serviceClient.from("upload_events").insert({
        upload_id: id,
        actor_id: userData.user.id,
        event_type: "publish_blocked",
        metadata: { reason_code: reasonCode },
      });
    }
    return publishFailure(reasonCode, friendlyMessage, status, {
      can_retry: status !== 409,
      upload_status: upload.status,
      scan_status: upload.scan_status,
    });
  }

  return Response.json({
    work_id: workId,
    public_url: `/works/${workId}`,
    status: "published",
  });
}
