/**
 * Starts the token server and Vite together.
 *
 * A launcher rather than `server & vite` in an npm script, because that shell
 * form fails badly in exactly the case that happens most: with no .env, Node
 * exits instantly, `&` discards the error, Vite starts anyway, and you get a
 * page that loads and silently does nothing. Every request 401s with no clue
 * why.
 *
 * Here, either process dying takes the other down and prints the reason.
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const envFile = join(root, ".env");

if (!existsSync(envFile)) {
  console.error(`
  This demo needs an .env before it can start.

      cp .env.example .env

  Then fill in two values:

      FASTN_API_KEY       a live key from Settings -> API Keys
      FASTN_CUSTOMER_ID   the customer to act for; the Widget Builder's
                          Embed panel shows the id of whichever you select

  One more thing, or every request will fail CORS with a bare
  "Failed to fetch": add http://localhost:5180 to that key's allowedOrigins.
`);
  process.exit(1);
}

const children = [];
let shuttingDown = false;

function stopAll(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exit(code);
}

function start(name, command, args) {
  const child = spawn(command, args, { cwd: root, stdio: "inherit", shell: false });
  children.push(child);
  child.on("exit", (code, signal) => {
    if (shuttingDown) return;
    // One half is useless without the other, so take the whole thing down and
    // say which half went. Silence here is what made this hard to debug.
    console.error(`\n  ${name} exited (${signal ?? `code ${code}`}). Stopping.\n`);
    stopAll(code ?? 1);
  });
  child.on("error", (err) => {
    console.error(`\n  could not start ${name}: ${err.message}\n`);
    stopAll(1);
  });
  return child;
}

process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));

start("token server", process.execPath, ["--env-file=.env", "server/token-server.mjs"]);
start("vite", "npx", ["vite"]);
