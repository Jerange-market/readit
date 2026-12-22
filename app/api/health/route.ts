import { createClient } from "@supabase/supabase-js";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function GET() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    console.error("Health check is missing Supabase environment configuration.");
    return Response.json(
      { status: "unconfigured", database: "unknown" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await supabase
    .from("works")
    .select("id", { head: true })
    .limit(1);

  if (error) {
    console.error("Health check could not reach the database:", error.message);
    return Response.json(
      { status: "degraded", database: "unreachable" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  return Response.json(
    {
      status: "ok",
      database: "reachable",
      checkedAt: new Date().toISOString(),
    },
    { headers: NO_STORE_HEADERS },
  );
}
