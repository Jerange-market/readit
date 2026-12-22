import { createClient } from "@supabase/supabase-js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PUBLIC_COVER_MARKER = "/storage/v1/object/public/book-covers/";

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

function getPublicCoverPath(coverUrl: string | null) {
  if (!coverUrl) return null;
  const markerIndex = coverUrl.indexOf(PUBLIC_COVER_MARKER);
  if (markerIndex < 0) return null;
  const rawPath = coverUrl
    .slice(markerIndex + PUBLIC_COVER_MARKER.length)
    .split(/[?#]/u)[0];
  let path: string;
  try {
    path = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  const parts = path.split("/");
  if (parts.length !== 2 || parts[1] !== "cover" || !UUID_PATTERN.test(parts[0])) {
    return null;
  }
  return path;
}

function getCleanupPath(value: unknown, userId: string) {
  if (typeof value !== "string" || !value.startsWith(`${userId}/`)) return null;
  return value;
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 4_000) {
    return Response.json({ error: "The delete request is too large." }, { status: 413 });
  }

  const accessToken = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!accessToken) {
    return Response.json({ error: "Sign in before deleting a book." }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error("Book deletion is missing Supabase environment configuration.");
    return Response.json({ error: "Book deletion is not configured." }, { status: 500 });
  }

  const userClient = createClient(supabaseUrl, supabaseKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return Response.json({ error: "Your session is invalid. Sign in again." }, { status: 401 });
  }
  const userId = userData.user.id;

  let requestBody: { work_id?: unknown };
  try {
    const body = await readBoundedBody(request, 4_000);
    if (!body) {
      return Response.json({ error: "The delete request is too large." }, { status: 413 });
    }
    requestBody = JSON.parse(new TextDecoder().decode(body)) as { work_id?: unknown };
  } catch {
    return Response.json({ error: "The delete request did not contain a valid book ID." }, { status: 400 });
  }

  const workId = requestBody.work_id;
  if (typeof workId !== "string" || !UUID_PATTERN.test(workId)) {
    return Response.json({ error: "Choose a valid book to delete." }, { status: 400 });
  }

  const { data: work, error: workError } = await userClient
    .from("works")
    .select("id, cover_url")
    .eq("id", workId)
    .eq("uploaded_by", userId)
    .maybeSingle();
  if (workError) {
    console.error("Could not load a book for deletion:", workError.message);
    return Response.json({ error: "Could not verify this book." }, { status: 500 });
  }
  if (!work) {
    return Response.json({ error: "This book could not be found, or it is not yours to delete." }, { status: 404 });
  }

  const { data: cleanupData, error: deleteError } = await userClient.rpc("delete_my_uploaded_work", {
    p_work_id: workId,
  });
  if (deleteError) {
    console.error("Could not delete an uploaded book:", deleteError.message);
    const message = deleteError.message.toLowerCase();
    const missingSetup = deleteError.code === "PGRST202"
      || deleteError.code === "42883"
      || message.includes("delete_my_uploaded_work")
      || message.includes("schema cache");
    const friendlyMessage = missingSetup
      ? "Book deletion is temporarily unavailable. Please try again later."
      : message.includes("could not be found") || message.includes("permission to delete")
        ? deleteError.message
        : "Could not delete this book. Please try again.";
    return Response.json({ error: friendlyMessage }, { status: missingSetup ? 503 : 422 });
  }

  const cleanup = (cleanupData && typeof cleanupData === "object" ? cleanupData : {}) as {
    file_path?: unknown;
    cover_path?: unknown;
  };
  const privateFilePath = getCleanupPath(cleanup.file_path, userId);
  const privateCoverPath = getCleanupPath(cleanup.cover_path, userId);
  const publicCoverPath = getPublicCoverPath(work.cover_url);
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const cleanupClient = serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : userClient;

  const removals: Array<Promise<{ error: { message: string } | null }>> = [];
  if (privateFilePath) {
    removals.push(cleanupClient.storage.from("book-uploads").remove([privateFilePath]));
  }
  if (privateCoverPath) {
    removals.push(cleanupClient.storage.from("book-covers-pending").remove([privateCoverPath]));
  }
  // The public cover policy only permits moderator deletion. A server-only
  // service role lets the API remove it after the work row is gone.
  if (publicCoverPath && serviceRoleKey) {
    removals.push(cleanupClient.storage.from("book-covers").remove([publicCoverPath]));
  }

  const cleanupResults = await Promise.allSettled(removals);
  for (const result of cleanupResults) {
    if (result.status === "rejected") {
      console.error("Deleted book storage cleanup failed:", result.reason);
    } else if (result.value.error) {
      console.error("Deleted book storage cleanup failed:", result.value.error.message);
    }
  }

  return Response.json({ ok: true });
}
