import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

async function readEnvFile(path) {
  if (!existsSync(path)) return {};
  const values = {};
  const content = await readFile(path, "utf8");
  for (const line of content.split(/\r?\n/u)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/u);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

const envFromFile = await readEnvFile(".env.local");
const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || envFromFile.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/u, "");
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || envFromFile.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Supabase readiness check needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  process.exit(1);
}

const headers = {
  apikey: supabaseKey,
  "Content-Type": "application/json",
};

async function tableColumnExists(table, column) {
  const response = await fetch(`${supabaseUrl}/rest/v1/${table}?select=${encodeURIComponent(column)}&limit=0`, {
    headers,
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error(`The configured Supabase key cannot read the ${table} table (HTTP ${response.status}).`);
  }
  return response.ok;
}

async function rpcExists(name, payload) {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  if (response.status === 401 && (await response.clone().text()).includes("Invalid API key")) {
    throw new Error("The configured Supabase anon key is invalid.");
  }
  // An existing function returns a permission, validation, or execution error
  // for an anonymous caller. PostgREST only returns 404 when it is absent.
  return response.status !== 404;
}

const sampleId = "00000000-0000-0000-0000-000000000000";
const checks = [
  ["migration 26 · uploads.scan_status", () => tableColumnExists("uploads", "scan_status")],
  ["migration 26 · instant publish function", () => rpcExists("publish_my_upload", {
    p_upload_id: sampleId,
    p_pages: [],
    p_cover_url: null,
  })],
  ["migration 28 · formatted publish function", () => rpcExists("publish_my_formatted_upload", {
    p_upload_id: sampleId,
    p_pages: [],
    p_cover_url: null,
  })],
  ["migration 28 · reformat function", () => rpcExists("republish_my_upload", {
    p_upload_id: sampleId,
    p_pages: [],
  })],
  ["migration 29 · works.pinned_at", () => tableColumnExists("works", "pinned_at")],
  ["migration 29 · pin function", () => rpcExists("set_my_uploaded_work_pinned", {
    p_work_id: sampleId,
    p_pinned: true,
  })],
  ["migration 29 · delete function", () => rpcExists("delete_my_uploaded_work", {
    p_work_id: sampleId,
  })],
  ["migration 30 · uploads.file_sha256", () => tableColumnExists("uploads", "file_sha256")],
  ["migration 30 · rate limit function", () => rpcExists("consume_rate_limit", {
    p_action: "readiness.check",
    p_limit: 1,
    p_window_seconds: 1,
  })],
  ["migration 31 · confirmed-account helper", () => rpcExists("is_confirmed_active_readit_user", {})],
  ["migration 31 · uploads.parsed_pages", () => tableColumnExists("uploads", "parsed_pages")],
  ["migration 31 · uploads.rights_confirmed_at", () => tableColumnExists("uploads", "rights_confirmed_at")],
  ["migration 31 · validation starter", () => rpcExists("begin_my_upload_validation", {
    p_upload_id: sampleId,
  })],
  ["migration 31 · reviewed publish", () => rpcExists("publish_my_reviewed_upload", {
    p_upload_id: sampleId,
    p_cover_url: null,
  })],
  ["migration 31 · reviewed republish", () => rpcExists("republish_my_reviewed_upload", {
    p_upload_id: sampleId,
  })],
  ["migration 31 · moderator override", () => rpcExists("admin_set_upload_status", {
    p_upload_id: sampleId,
    p_status: "pending",
    p_note: null,
  })],
  ["migration 32 · app_releases table", () => tableColumnExists("app_releases", "version")],
];

let missing = 0;
try {
  for (const [label, check] of checks) {
    const ready = await check();
    console.log(`${ready ? "OK  " : "MISS"} ${label}`);
    if (!ready) missing += 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

console.log(`\nChecked ${new URL(supabaseUrl).host}.`);
if (missing > 0) {
  console.log(`${missing} expected database item${missing === 1 ? " is" : "s are"} missing. Apply the pending migrations in Supabase SQL Editor.`);
  process.exitCode = 2;
} else {
  console.log("All checked migrations appear to be applied.");
}
console.log("Note: migration 27 changes function behavior and must be verified with an authenticated active account.");

const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || envFromFile.SUPABASE_SERVICE_ROLE_KEY;
if (!serviceRoleKey) {
  console.log("WARN SUPABASE_SERVICE_ROLE_KEY is not set; final-review validation writes and public-cover cleanup will be unavailable.");
}
