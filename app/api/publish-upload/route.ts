import { createClient } from "@supabase/supabase-js";
import { BookFileParseError, parseBookFile } from "../../lib/parseBookFile";
import { MAXIMUM_BOOK_FILE_BYTES, MAXIMUM_BOOK_FILE_SIZE_LABEL } from "../../lib/uploadLimits";

async function readBoundedBody(request: Request, maximumBytes: number) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > maximumBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 4_000) {
    return Response.json({ error: "The publishing request is too large." }, { status: 413 });
  }

  const accessToken = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!accessToken) {
    return Response.json({ error: "Sign in before publishing a book." }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error("Upload publisher is missing Supabase environment configuration.");
    return Response.json({ error: "Upload publishing is not configured." }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return Response.json({ error: "Your session is invalid. Sign in again." }, { status: 401 });
  }

  let requestBody: { upload_id?: unknown };
  try {
    const body = await readBoundedBody(request, 4_000);
    if (!body) {
      return Response.json({ error: "The publishing request is too large." }, { status: 413 });
    }
    requestBody = JSON.parse(new TextDecoder().decode(body)) as { upload_id?: unknown };
  } catch {
    return Response.json({ error: "The publishing request did not contain a valid upload ID." }, { status: 400 });
  }

  const uploadId = requestBody.upload_id;
  if (typeof uploadId !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uploadId)) {
    return Response.json({ error: "Choose a valid uploaded file to publish." }, { status: 400 });
  }

  const { data: upload, error: uploadError } = await supabase
    .from("uploads")
    .select("id, title, file_path, file_format, cover_path, cover_mime_type, status, resulting_work_id")
    .eq("id", uploadId)
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (uploadError) {
    console.error("Could not load upload for publishing:", uploadError.message);
    return Response.json({ error: "Could not verify the uploaded file." }, { status: 500 });
  }
  if (!upload) {
    return Response.json({ error: "This upload could not be found." }, { status: 404 });
  }
  if (upload.status === "approved" && upload.resulting_work_id) {
    return Response.json({ work_id: upload.resulting_work_id });
  }
  if (upload.status !== "pending") {
    return Response.json({ error: "This upload is not available to publish." }, { status: 409 });
  }

  const { data: file, error: fileError } = await supabase.storage
    .from("book-uploads")
    .download(upload.file_path);
  if (fileError) {
    console.error("Could not download an upload for publishing:", fileError.message);
    return Response.json({ error: "Could not retrieve the uploaded file." }, { status: 500 });
  }
  if (file.size === 0 || file.size > MAXIMUM_BOOK_FILE_BYTES) {
    return Response.json({ error: `The file must be between 1 byte and ${MAXIMUM_BOOK_FILE_SIZE_LABEL}.` }, { status: 413 });
  }

  let pages: string[];
  try {
    const parsed = await parseBookFile(new Uint8Array(await file.arrayBuffer()), upload.file_format);
    pages = parsed.pages;
  } catch (error) {
    if (error instanceof BookFileParseError) {
      if (error.cause) console.error("Could not parse an upload for publishing:", error.cause);
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("Could not parse an upload for publishing:", error);
    return Response.json({ error: "The file could not be read. Check the file format and try again." }, { status: 422 });
  }

  let publicCoverUrl: string | null = null;
  if (upload.cover_path) {
    const { data: coverFile, error: coverDownloadError } = await supabase.storage
      .from("book-covers-pending")
      .download(upload.cover_path);
    if (coverDownloadError) {
      console.error("Could not download an upload cover for publishing:", coverDownloadError.message);
      return Response.json({ error: "Could not retrieve the uploaded cover." }, { status: 500 });
    }

    const publicCoverPath = `${upload.id}/cover`;
    const { error: coverUploadError } = await supabase.storage
      .from("book-covers")
      .upload(publicCoverPath, coverFile, {
        contentType: upload.cover_mime_type ?? coverFile.type ?? "application/octet-stream",
        upsert: true,
      });
    if (coverUploadError) {
      console.error("Could not publish an upload cover:", coverUploadError.message);
      return Response.json({ error: "Could not publish the uploaded cover." }, { status: 500 });
    }
    publicCoverUrl = supabase.storage.from("book-covers").getPublicUrl(publicCoverPath).data.publicUrl;
  }

  const { data: workId, error: publishError } = await supabase.rpc("publish_my_upload", {
    p_upload_id: upload.id,
    p_pages: pages,
    p_cover_url: publicCoverUrl,
  });
  if (publishError) {
    console.error("Could not publish an upload:", publishError.message);
    const publishMessage = publishError.message.toLowerCase();
    const missingPublishingSetup = publishError.code === "PGRST202"
      || publishError.code === "42883"
      || publishMessage.includes("publish_my_upload")
      || publishMessage.includes("schema cache");
    return Response.json({
      error: missingPublishingSetup
        ? "Instant publishing is not set up in the database yet. Apply the latest Supabase migration."
        : publishError.message,
    }, { status: missingPublishingSetup ? 503 : 422 });
  }

  return Response.json({ work_id: workId });
}
