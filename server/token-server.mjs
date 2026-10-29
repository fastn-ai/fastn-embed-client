/**
 * The backend half of a fastn integration. About forty lines, and it is the
 * half most people get wrong.
 *
 * The rule: your fastn API key (`fsk_…`) never reaches a browser. It is a
 * long-lived credential scoped to your whole organisation — anyone who reads it
 * out of your JS bundle can act as every one of your customers. Instead, your
 * server exchanges it for a short-lived, single-customer embed token (`emb_…`)
 * and hands *that* to the page.
 *
 * The only thing to be careful about here is which customer you mint for. This
 * demo reads it from an env var because it has no users. Yours must derive it
 * from the signed-in session — never from a request body, or any caller can
 * mint a token for any customer you have.
 */

import { createServer } from "node:http";

const PORT = Number(process.env.PORT ?? 8787);
const FASTN_BASE_URL = process.env.FASTN_BASE_URL ?? "http://localhost:3000";
const FASTN_API_KEY = process.env.FASTN_API_KEY;
const FASTN_CUSTOMER_ID = process.env.FASTN_CUSTOMER_ID;

if (!FASTN_API_KEY || !FASTN_CUSTOMER_ID) {
  console.error(
    "Missing config. Copy .env.example to .env and fill in FASTN_API_KEY and\n" +
      "FASTN_CUSTOMER_ID, then run again (npm run dev loads it for you).",
  );
  process.exit(1);
}

/** Mint a token scoped to one customer, and optionally one end user. */
async function mintToken(userId) {
  const res = await fetch(`${FASTN_BASE_URL}/api/v1/embed/token`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${FASTN_API_KEY}`,
    },
    body: JSON.stringify({
      endOrgId: FASTN_CUSTOMER_ID,
      // Stamped onto every connection this user creates, so you can tell whose
      // Slack account a connection belongs to.
      ...(userId ? { userId } : {}),
    }),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(body.error ?? `fastn returned ${res.status}`), {
      status: res.status,
    });
  }
  return body.data;
}

const server = createServer(async (req, res) => {
  // The browser calls this from a different port in dev.
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type");
  if (req.method === "OPTIONS") return res.writeHead(204).end();

  if (req.url !== "/api/fastn-token" || req.method !== "POST") {
    return res.writeHead(404, { "content-type": "application/json" })
      .end(JSON.stringify({ error: "Not found" }));
  }

  try {
    // Real app: `const userId = req.session.user.id`. Never req.body.
    const data = await mintToken(process.env.DEMO_USER_ID ?? "demo-user");
    res.writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ token: data.token, expiresIn: data.expiresIn }));
  } catch (err) {
    console.error("mint failed:", err.message);
    res.writeHead(err.status === 401 ? 401 : 502, { "content-type": "application/json" })
      .end(JSON.stringify({ error: err.message }));
  }
});

server.listen(PORT, () => {
  console.log(`token server on http://localhost:${PORT}`);
  console.log(`  minting for customer ${FASTN_CUSTOMER_ID} against ${FASTN_BASE_URL}`);
});
