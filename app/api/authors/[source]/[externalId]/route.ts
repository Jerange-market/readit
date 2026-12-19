import { createClient } from "@supabase/supabase-js";
import { isExternalBookSource } from "../../../../lib/bookCatalogTypes";
import { fetchExternalAuthorDetails } from "../../../../lib/bookSources";

export async function GET(
  _request: Request,
  context: { params: Promise<{ source: string; externalId: string }> },
) {
  const { source, externalId } = await context.params;
  if (!isExternalBookSource(source)) {
    return Response.json({ error: "Unsupported author source." }, { status: 400 });
  }
  if (!externalId || externalId.length > 300) {
    return Response.json({ error: "Invalid author identifier." }, { status: 400 });
  }

  try {
    const detail = await fetchExternalAuthorDetails(source, externalId);
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (supabaseUrl && supabaseKey && detail.works.length > 0) {
      const supabase = createClient(supabaseUrl, supabaseKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const filters = detail.works
        .filter((work) => work.external_id && /^[A-Za-z0-9_-]{1,120}$/.test(work.external_id))
        .map((work) => `and(external_source.eq.${work.source},external_id.eq.${work.external_id})`);
      if (filters.length > 0) {
        const { data } = await supabase
          .from("works")
          .select("id, external_source, external_id")
          .eq("status", "published")
          .eq("visibility", "published")
          .or(filters.join(","));
        const matches = new Map(
          ((data ?? []) as { id: string; external_source: string | null; external_id: string | null }[])
            .filter((row) => row.external_source && row.external_id)
            .map((row) => [`${row.external_source}:${row.external_id}`, row.id]),
        );
        detail.works = detail.works.map((work) => {
          const workId = work.external_id
            ? matches.get(`${work.source}:${work.external_id}`)
            : undefined;
          return workId ? { ...work, in_readit: true, work_id: workId } : work;
        });
      }
    }

    return Response.json({ author: detail }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("External author lookup failed:", error);
    return Response.json(
      { error: "The author catalog is temporarily unavailable. Please try again." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
