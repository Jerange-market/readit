const fs = require("node:fs");
const path = require("node:path");

const rawAppUrl = (process.env.READIT_APP_URL || "").trim();
if (!rawAppUrl) {
  console.error("READIT_APP_URL is required to package ReadIt desktop. Set it to the deployed ReadIt site URL.");
  process.exit(1);
}

let appUrl;
try {
  const parsed = new URL(rawAppUrl);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Unsupported protocol");
  appUrl = parsed.toString();
} catch {
  console.error("READIT_APP_URL must be a valid http:// or https:// URL.");
  process.exit(1);
}

const rawUpdateUrl = (process.env.READIT_UPDATE_URL || "https://github.com/Jerange-market/readit/releases/latest").trim();
let updateUrl = "https://github.com/Jerange-market/readit/releases/latest";
try {
  const parsed = new URL(rawUpdateUrl);
  if (parsed.protocol === "https:" || parsed.protocol === "http:") updateUrl = parsed.toString();
} catch {
  console.error("READIT_UPDATE_URL must be a valid http:// or https:// URL.");
  process.exit(1);
}

const target = path.join(__dirname, "..", "app-config.json");
fs.writeFileSync(target, `${JSON.stringify({ appUrl, updateUrl }, null, 2)}\n`, "utf8");
console.log(`Wrote ${target} with appUrl=${appUrl}`);
