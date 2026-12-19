import { createClient } from "@supabase/supabase-js";
import type { ExternalAuthorResult, ExternalBook } from "./bookCatalogTypes";

export type SearchKind = "books" | "authors";

export type CachedSearchPayload = {
  books?: ExternalBook[];
  authors?: ExternalAuthorResult[];
};

function cacheKey(kind: SearchKind, query: string, limit: number) {
  return `${kind}:${limit}:${query.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

function getServiceClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return null;

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function readSearchCache(kind: SearchKind, query: string, limit: number) {
  const supabase = getServiceClient();
  if (!supabase) return null;

  try {
    const { data, error } = await supabase
      .from("book_search_cache")
      .select("payload, source")
      .eq("cache_key", cacheKey(kind, query, limit))
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();

    if (error || !data?.payload) return null;
    return {
      payload: data.payload as CachedSearchPayload,
      source: typeof data.source === "string" ? data.source : "cache",
    };
  } catch (error) {
    console.error("Could not read the book search cache:", error);
    return null;
  }
}

export async function writeSearchCache(
  kind: SearchKind,
  query: string,
  limit: number,
  payload: CachedSearchPayload,
  source: string,
) {
  const supabase = getServiceClient();
  if (!supabase) return;

  const lifetimeSeconds = kind === "books" ? 60 * 60 * 24 : 60 * 60 * 24 * 7;

  try {
    const { error } = await supabase.from("book_search_cache").upsert({
      cache_key: cacheKey(kind, query, limit),
      kind,
      query: query.trim(),
      payload,
      source,
      expires_at: new Date(Date.now() + lifetimeSeconds * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: "cache_key" });

    if (error) console.error("Could not write the book search cache:", error.message);
  } catch (error) {
    console.error("Could not write the book search cache:", error);
  }
}
