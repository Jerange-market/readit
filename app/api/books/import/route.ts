import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ExternalBook } from "../../../lib/bookCatalogTypes";
import { isExternalBookSource } from "../../../lib/bookCatalogTypes";
import { fetchExternalBook } from "../../../lib/bookSources";

const maximumBodySize = 2_000;

async function readBoundedBody(request: Request, maximumBytes: number) {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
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

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

const COVER_HOST_ALLOWLIST = new Set([
  "covers.openlibrary.org",
  "books.google.com",
  "books.googleusercontent.com",
  "books.google.co",
  "lh3.googleusercontent.com",
]);
const COVER_MIME_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_COVER_BYTES = 3 * 1024 * 1024;

async function downloadCover(coverUrl: string) {
  let parsed: URL;
  try {
    parsed = new URL(coverUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (!COVER_HOST_ALLOWLIST.has(parsed.hostname.toLowerCase())) return null;

  try {
    const response = await fetch(parsed.toString(), {
      headers: { Accept: "image/jpeg,image/png,image/webp,*/*;q=0.5" },
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;

    const rawContentType = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const contentType = rawContentType === "image/jpg" ? "image/jpeg" : rawContentType;
    if (!COVER_MIME_TYPES[rawContentType] && !COVER_MIME_TYPES[contentType]) return null;

    const declaredLength = Number(response.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_COVER_BYTES) {
      await response.body?.cancel();
      return null;
    }

    const reader = response.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_COVER_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { bytes, contentType: COVER_MIME_TYPES[rawContentType] ? rawContentType : contentType };
  } catch (error) {
    console.error("Could not download external book cover:", error);
    return null;
  }
}

async function copyExternalCover(
  supabase: SupabaseClient,
  workId: string,
  book: ExternalBook,
  supabaseUrl: string,
) {
  if (!book.cover_url) return false;

  const { data: currentWork, error: currentError } = await supabase
    .from("works")
    .select("cover_url, external_source")
    .eq("id", workId)
    .maybeSingle();
  if (currentError) {
    console.error("Could not inspect imported book cover:", currentError.message);
    return false;
  }
  const currentCover = (currentWork as { cover_url?: string | null } | null)?.cover_url ?? null;
  if (currentCover?.includes("/storage/v1/object/public/book-covers/")) return true;

  const cover = await downloadCover(book.cover_url);
  if (!cover) return false;

  const objectPath = `catalog/${workId}/cover`;
  const { error: uploadError } = await supabase.storage
    .from("book-covers")
    .upload(objectPath, cover.bytes, {
      contentType: cover.contentType,
      upsert: true,
      cacheControl: "31536000",
    });
  if (uploadError) {
    console.error("Could not store external book cover:", uploadError.message);
    return false;
  }

  const { data: publicUrlData } = supabase.storage
    .from("book-covers")
    .getPublicUrl(objectPath, { download: false });
  const publicUrl = publicUrlData.publicUrl
    || `${supabaseUrl}/storage/v1/object/public/book-covers/${objectPath}`;

  const { error: coverUpdateError } = await supabase.rpc("set_external_book_cover", {
    p_work_id: workId,
    p_cover_url: publicUrl,
    p_cover_source: book.cover_source ?? (book.source === "openlibrary" ? "Open Library" : "Google Books"),
    p_cover_attribution: book.cover_attribution ?? book.external_url,
  });
  if (coverUpdateError) {
    console.error("Could not attach the stored cover to the catalog record:", coverUpdateError.message);
    return false;
  }
  return true;
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > maximumBodySize) {
    return jsonResponse({ error: "The import request is too large." }, 413);
  }

  const accessToken = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!accessToken) {
    return jsonResponse({ error: "Sign in before adding books to ReadIt." }, 401);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error("Book import is missing Supabase environment configuration.");
    return jsonResponse({ error: "Book imports are not configured." }, 500);
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });

  const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return jsonResponse({ error: "Your session is invalid. Sign in again." }, 401);
  }

  const { data: active, error: accountStatusError } = await supabase.rpc("is_active_readit_user");
  if (accountStatusError) {
    console.error("Could not check book-import access:", accountStatusError.message);
    return jsonResponse({ error: "Could not check your account status. Try again later." }, 500);
  }
  if (!active) {
    return jsonResponse({ error: "Your account must be active to add books to ReadIt." }, 403);
  }

  let requestBody: { source?: unknown; external_id?: unknown };
  try {
    const body = await readBoundedBody(request, maximumBodySize);
    if (!body) {
      return jsonResponse({ error: "The import request is too large." }, 413);
    }
    requestBody = JSON.parse(new TextDecoder().decode(body)) as { source?: unknown; external_id?: unknown };
  } catch {
    return jsonResponse({ error: "The import request did not contain valid book data." }, 400);
  }

  const source = requestBody.source;
  const externalId = requestBody.external_id;
  if (!isExternalBookSource(source)
    || typeof externalId !== "string"
    || !/^[A-Za-z0-9_-]{1,120}$/.test(externalId)) {
    return jsonResponse({ error: "Choose a valid external book to add." }, 400);
  }

  let book: ExternalBook;
  try {
    book = await fetchExternalBook(source, externalId);
  } catch (error) {
    console.error("Could not load an external book for import:", error);
    return jsonResponse({ error: "The external book source is temporarily unavailable. Try again." }, 502);
  }

  const { data: workId, error: importError } = await supabase.rpc("import_external_book", {
    p_book: book,
  });

  if (importError) {
    console.error("Could not import an external book:", importError.message);
    const normalized = importError.message.toLowerCase();
    if (normalized.includes("verify your email")
      || normalized.includes("not verified")
      || normalized.includes("active")) {
      return jsonResponse({ error: "Your account must be active to add books to ReadIt." }, 403);
    }
    if (importError.code === "PGRST202"
      || importError.code === "42883"
      || normalized.includes("could not find the function")
      || normalized.includes("does not exist")) {
      return jsonResponse({
        error: "Book imports are not configured yet. Apply the external book catalog migration, then try again.",
      }, 503);
    }
    return jsonResponse({ error: "This book could not be added to ReadIt. Try again." }, 500);
  }

  if (!workId) {
    return jsonResponse({ error: "This book could not be added to ReadIt. Try again." }, 500);
  }

  const coverCopied = await copyExternalCover(supabase, workId as string, book, supabaseUrl);

  return jsonResponse({ work_id: workId, already_in_readit: false, cover_copied: coverCopied });
}
