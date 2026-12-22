import { createClient } from "@supabase/supabase-js";
import { isPublishedUploadStatus } from "../../lib/publishing";
import { readBoundedBody, UUID_PATTERN } from "../../lib/serverSupabase";

export async function POST(request: Request) {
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

  let requestBody: { upload_id?: unknown; republish?: unknown };
  try {
    const body = await readBoundedBody(request, 4_000);
    if (!body) {
      return Response.json({ error: "The publishing request is too large." }, { status: 413 });
    }
    requestBody = JSON.parse(new TextDecoder().decode(body)) as { upload_id?: unknown; republish?: unknown };
  } catch {
    return Response.json({ error: "The publishing request was not valid JSON." }, { status: 400 });
  }
  const uploadId = requestBody.upload_id;
  if (typeof uploadId !== "string" || !UUID_PATTERN.test(uploadId)) {
    return Response.json({ error: "Choose a valid uploaded file." }, { status: 400 });
  }

  const { data: upload, error: uploadError } = await supabase
    .from("uploads")
    .select("id, status, resulting_work_id")
    .eq("id", uploadId)
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (uploadError) {
    console.error("Could not load an upload for the legacy publish endpoint:", uploadError.message);
    return Response.json({ error: "Could not verify the uploaded file." }, { status: 500 });
  }
  if (!upload) {
    return Response.json({ error: "This upload could not be found." }, { status: 404 });
  }

  if (isPublishedUploadStatus(upload.status) && upload.resulting_work_id) {
    if (requestBody.republish === true) {
      return Response.json({
        error: "Open the upload page to reformat this book.",
        republish_url: `/api/uploads/${upload.id}/republish`,
        review_url: `/uploads/${upload.id}/review`,
      }, { status: 409 });
    }
    return Response.json({ work_id: upload.resulting_work_id, idempotent: true });
  }

  return Response.json({
    error: "This upload now uses the final review and publish flow.",
    review_url: `/uploads/${upload.id}/review`,
  }, { status: 409 });
}
