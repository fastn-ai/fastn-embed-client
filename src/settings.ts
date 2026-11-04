/**
 * The values this demo would normally take from its own config and session,
 * entered on the page instead so one hosted copy can be pointed at any
 * workspace and customer.
 *
 * That is a demo convenience, not a pattern to copy. A real app keeps the API
 * key in its server's environment and takes the customer from the signed-in
 * session; here the viewer types both, and the Worker mints with whatever it is
 * sent. The key is kept in this browser only (session storage unless the viewer
 * asks to remember it) and is never stored on the server.
 */

import { DEFAULT_FASTN_URL, FASTN_API_COOKIE } from "./fastn-url";

export interface DemoSettings {
  /** The fastn deployment the key belongs to. */
  fastnUrl: string;
  /** The workspace's API key. It decides which org this demo acts in. */
  apiKey: string;
  /** The customer (tenant) to act for: their fastn id or your own reference for them. */
  tenantId: string;
  /** Registers the tenant on first use when set. */
  tenantName: string;
  /** Stamped onto every connection made in this session. */
  userId: string;
  /** A configuration row to open straight away, instead of showing the list. */
  entryId: string;
  /** Keep the settings across browser restarts. */
  remember: boolean;
}

export const EMPTY_SETTINGS: DemoSettings = {
  fastnUrl: DEFAULT_FASTN_URL,
  apiKey: "",
  tenantId: "",
  tenantName: "",
  userId: "demo-user",
  entryId: "",
  remember: false,
};

const STORE_KEY = "fastn-demo-settings";

function store(kind: "local" | "session"): Storage | null {
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function loadSettings(): DemoSettings | null {
  for (const kind of ["session", "local"] as const) {
    try {
      const raw = store(kind)?.getItem(STORE_KEY);
      if (raw) return { ...EMPTY_SETTINGS, ...(JSON.parse(raw) as Partial<DemoSettings>) };
    } catch {
      // Unreadable or blocked storage just means "not configured yet".
    }
  }
  return null;
}

export function saveSettings(settings: DemoSettings): void {
  const keep = settings.remember ? "local" : "session";
  const drop = settings.remember ? "session" : "local";
  try {
    store(drop)?.removeItem(STORE_KEY);
    store(keep)?.setItem(STORE_KEY, JSON.stringify(settings));
  } catch {
    // The settings still apply to this page load; they just will not survive a reload.
  }
}

export function clearSettings(): void {
  for (const kind of ["session", "local"] as const) {
    try {
      store(kind)?.removeItem(STORE_KEY);
    } catch {
      // Nothing to clear.
    }
  }
  document.cookie = `${FASTN_API_COOKIE}=; Path=/; Max-Age=0`;
}

/**
 * Tell the Worker's proxy which deployment to forward to.
 *
 * A cookie rather than a header or a path prefix, because the OAuth popup ends
 * on a plain navigation to this origin (`/api/v1/embed/oauth-done`) that no
 * code here gets to add a header to, and it must reach the same deployment.
 */
export function pointProxyAt(fastnUrl: string): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${FASTN_API_COOKIE}=${encodeURIComponent(fastnUrl)}; Path=/; SameSite=Lax${secure}`;
}

/** A label for the key that is safe to show and to use in a storage key. */
export function keyHint(apiKey: string): string {
  return apiKey.length > 8 ? `…${apiKey.slice(-4)}` : "…";
}
