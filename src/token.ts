/**
 * Ask the Worker for a token.
 *
 * In a real app this POST carries nothing: the server already knows its key and
 * reads the customer off the session. This demo has neither, so it sends what
 * the viewer entered (see settings.ts).
 */

import type { DemoSettings } from "./settings";

export interface MintedSession {
  token: string;
  /** The tenant's fastn id, which may differ from the reference that was entered. */
  endOrgId: string;
}

export async function requestToken(settings: DemoSettings): Promise<MintedSession> {
  const res = await fetch("/api/fastn-token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      fastnUrl: settings.fastnUrl,
      apiKey: settings.apiKey,
      tenantId: settings.tenantId,
      tenantName: settings.tenantName,
      userId: settings.userId,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Partial<MintedSession> & { error?: string; hint?: string };
  if (!res.ok || !body.token) {
    const reason = body.error ?? `The token endpoint returned ${res.status}.`;
    // The SDK's errors usually carry their hint in the message already.
    throw new Error(body.hint && !reason.includes(body.hint) ? `${reason}\n\n${body.hint}` : reason);
  }
  return { token: body.token, endOrgId: body.endOrgId ?? "" };
}
