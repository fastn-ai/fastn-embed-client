/**
 * Set the Google Picker developer key on a connector's auth method.
 *
 * The picker is the one config field fastn cannot answer itself: Google's file
 * browser runs in the customer's Drive, and Google will only render it for a
 * developer key belonging to a project with the Picker API enabled and this
 * origin allowed. Without one the SDK falls back to a built-in key restricted
 * to fastn's own origins, and Google answers 403 *inside the picker iframe* —
 * nothing throws, and the customer sees a grey box.
 *
 *   node --env-file=.env seed/set-picker-key.mjs <authMethodId> <developerKey>
 *   node --env-file=.env seed/set-picker-key.mjs <authMethodId> <key> --dry-run
 *   node --env-file=.env seed/set-picker-key.mjs <authMethodId> <key> --add-scope=<url>
 *
 * The key is only half of it. The picker browses DRIVE, so the connection's
 * token needs a Drive scope; a Google Sheets connector that requests only
 * .../auth/spreadsheets gets the same 403 no matter how good the key is.
 * --add-scope appends one (drive.file is the least-privilege fit: it grants
 * access only to the files the user actually picks). Existing connections do
 * not gain a scope retroactively — they must reconnect and re-consent.
 *
 * Why a script rather than one curl: PUT /api/v1/auth-methods/:id REPLACES
 * auth_config wholesale. Sending { authConfig: { developerKey } } would drop
 * authorizationUrl, tokenUrl, scopes and grantType, and OAuth for that
 * connector would stop working. This reads the current config and merges.
 */

const BASE = process.env.FASTN_BASE_URL ?? "http://localhost:3000";
const KEY = process.env.FASTN_API_KEY;
// Split flags out before taking positionals. Destructuring the raw argv made
// `--dry-run` the second positional, so a dry run wrote the literal string
// "--dry-run" as the developer key and reported success.
const argv = process.argv.slice(2);
const dryRun = argv.includes("--dry-run");
const [authMethodId, developerKey] = argv.filter((a) => !a.startsWith("--"));
const addScope = argv.find((a) => a.startsWith("--add-scope="))?.slice("--add-scope=".length);

if (!KEY) {
  console.error("FASTN_API_KEY is not set. Run via: node --env-file=.env seed/set-picker-key.mjs …");
  process.exit(1);
}
if (!authMethodId || (!developerKey && !addScope && !dryRun)) {
  console.error("Usage: node --env-file=.env seed/set-picker-key.mjs <authMethodId> <developerKey> [--dry-run]");
  process.exit(1);
}

async function api(path, init = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json", ...init.headers },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path} -> ${res.status} ${JSON.stringify(body)}`);
  return body.data ?? body;
}

const method = await api(`/api/v1/auth-methods/${authMethodId}`);
const current = method.authConfig ?? {};
console.log(`auth method ${authMethodId} (${method.type})`);
console.log(`  existing authConfig keys: ${Object.keys(current).sort().join(", ") || "(none)"}`);

const merged = { ...current, ...(developerKey ? { developerKey } : {}) };

if (addScope) {
  // scopes is a list on some connectors and a space-separated string on others.
  const raw = current.scopes;
  const list = Array.isArray(raw) ? [...raw] : typeof raw === "string" ? raw.split(/\s+/).filter(Boolean) : [];
  if (!list.includes(addScope)) list.push(addScope);
  merged.scopes = Array.isArray(raw) || raw === undefined ? list : list.join(" ");
  console.log(`  scopes -> ${list.join(", ")}`);
}
console.log(`  merged authConfig keys  : ${Object.keys(merged).sort().join(", ")}`);

// The OAuth fields are what a careless replace would destroy, so name them.
for (const k of ["authorizationUrl", "tokenUrl", "scopes", "grantType"]) {
  if (k in current) console.log(`  preserved ${k}`);
}

if (dryRun) {
  console.log("\n--dry-run: nothing written.");
  process.exit(0);
}

await api(`/api/v1/auth-methods/${authMethodId}`, {
  method: "PUT",
  body: JSON.stringify({ authConfig: merged }),
});

const after = await api(`/api/v1/auth-methods/${authMethodId}`);
const cfg = after.authConfig ?? {};
if (developerKey) {
  console.log(`\ndeveloperKey ${typeof cfg.developerKey === "string" ? "set" : "NOT set"}.`);
}
if (addScope) {
  const now = Array.isArray(cfg.scopes) ? cfg.scopes : String(cfg.scopes ?? "").split(/\s+/);
  console.log(`scope ${now.includes(addScope) ? "added" : "NOT added"}: ${addScope}`);
  console.log("Existing connections keep their old scopes — disconnect and reconnect to re-consent.");
}
