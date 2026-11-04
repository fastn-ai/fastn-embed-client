/**
 * Which fastn deployments this demo may talk to.
 *
 * Shared by the page and the Worker. The Worker forwards requests and API keys
 * to whatever deployment the viewer picked, so without this list a hosted copy
 * would be an open proxy that sends a pasted key anywhere it is told to.
 */

export const DEFAULT_FASTN_URL = "https://api.fastn.dev";

/** The page records its chosen deployment here; the Worker's proxy reads it. */
export const FASTN_API_COOKIE = "fastn_api";

const ALLOWED_HOST_SUFFIXES = [".fastn.dev", ".fastn-test.dev", ".fastn.ai"];
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** The deployment's origin, or null when the URL is not one we forward to. */
export function fastnOrigin(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (LOCAL_HOSTS.has(url.hostname)) return url.origin;
  if (url.protocol !== "https:") return null;
  const host = url.hostname;
  return ALLOWED_HOST_SUFFIXES.some((s) => host.endsWith(s) || host === s.slice(1)) ? url.origin : null;
}
