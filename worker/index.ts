/**
 * The backend half of the demo, as one Cloudflare Worker. Static files are
 * served by Workers Static Assets; only `/api/*` and `/v1/*` reach this code.
 *
 * It does two things:
 *
 * 1. `POST /api/fastn-token` exchanges an API key for a short-lived embed token
 *    scoped to one tenant. A real backend reads the key from its environment
 *    and the tenant from the signed-in session — never from the request body,
 *    or any caller can mint for any customer. This demo takes both from the body
 *    on purpose, so one hosted copy can be pointed at any workspace; that is
 *    safe only because the key in the body is the caller's own.
 *
 * 2. Everything else under `/v1` and `/api/v1` is forwarded to the fastn
 *    deployment the page picked, with the browser's Origin removed. Same-origin
 *    calls need no CORS, and fastn sees a server-to-server call, so a key works
 *    here without registering this origin first. The OAuth popup also ends on
 *    this origin (`/api/v1/embed/oauth-done`), which is why the deployment is
 *    named by a cookie rather than a header.
 */

import { FastnServerError, mintEmbedToken } from "@fastn-ai/embed/server";
import { DEFAULT_FASTN_URL, FASTN_API_COOKIE, fastnOrigin } from "../src/fastn-url";

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/fastn-token") return mint(request);
    if (url.pathname.startsWith("/v1/") || url.pathname.startsWith("/api/v1/")) return proxy(request, url);
    return json(404, { error: "Not found" });
  },
};

interface MintBody {
  fastnUrl?: string;
  apiKey?: string;
  tenantId?: string;
  tenantName?: string;
  userId?: string;
}

async function mint(request: Request): Promise<Response> {
  if (request.method !== "POST") return json(405, { error: "Use POST." });

  const body = (await request.json().catch(() => ({}))) as MintBody;
  const baseUrl = fastnOrigin(body.fastnUrl ?? DEFAULT_FASTN_URL);
  const apiKey = body.apiKey?.trim();
  const customerId = body.tenantId?.trim();
  if (!baseUrl) return json(400, { error: "That fastn API URL is not one this demo forwards to." });
  if (!apiKey) return json(400, { error: "An API key is required." });
  if (!customerId) return json(400, { error: "A tenant ID is required." });

  try {
    const minted = await mintEmbedToken({
      apiKey,
      baseUrl,
      customerId,
      customerName: body.tenantName?.trim() || undefined,
      userId: body.userId?.trim() || undefined,
    });
    return json(200, { token: minted.token, endOrgId: minted.endOrgId, expiresIn: minted.expiresIn });
  } catch (err) {
    if (err instanceof FastnServerError) {
      const status = [400, 401, 403, 404].includes(err.status) ? err.status : 502;
      return json(status, { error: err.message, hint: err.hint });
    }
    return json(502, { error: `Could not reach ${baseUrl}.` });
  }
}

async function proxy(request: Request, url: URL): Promise<Response> {
  const target = fastnOrigin(readCookie(request, FASTN_API_COOKIE) ?? "") ?? DEFAULT_FASTN_URL;

  const headers = new Headers(request.headers);
  headers.delete("origin");
  headers.delete("cookie");
  headers.delete("host");

  const upstream = await fetch(new URL(url.pathname + url.search, target), {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    redirect: "manual",
  });

  const response = new Response(upstream.body, upstream);
  // A redirect back to fastn's own host would take the browser off this
  // origin, where the session and the OAuth return no longer line up.
  const location = response.headers.get("location");
  if (location?.startsWith(target)) {
    response.headers.set("location", url.origin + location.slice(target.length));
  }
  return response;
}

function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
