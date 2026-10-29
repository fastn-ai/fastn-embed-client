/**
 * The connect flow, for every auth type a connector can use.
 *
 * Shared by both tabs, because "connect this app" means the same thing whether
 * you arrive from the catalog or from an integration that needs it.
 *
 * Two paths, decided by the connector rather than by us:
 *
 * - **OAuth** — no fields to fill in, so there is no dialog at all. `connect()`
 *   opens the provider's popup and resolves with the connection.
 * - **Everything else** — the auth method's contract says what to ask for, and
 *   `getCredentialFields` turns it into a field list. That is the same function
 *   the hosted hub uses, so an API-key connector asks for exactly what fastn
 *   would ask for.
 */

import { useState } from "react";
import { useFastnClient } from "@fastn-ai/embed/headless/react";
import { getCredentialFields } from "@fastn-ai/embed/headless/domain";
import type { Connector } from "@fastn-ai/embed/headless";
import { btn, dialog, input, muted, overlay } from "./styles";

/** Whether this connector needs a form before `connect()` can be called. */
export function credentialFieldsFor(connector: Connector): ReturnType<typeof getCredentialFields> {
  const method = connector.authMethods?.find((m) => m.isDefault) ?? connector.authMethods?.[0];
  return method ? getCredentialFields(method) : [];
}

export function ConnectDialog({
  connector,
  onClose,
  onConnected,
}: {
  connector: Connector;
  onClose: () => void;
  onConnected: () => void;
}): React.ReactElement {
  const client = useFastnClient();
  const fields = credentialFieldsFor(connector);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await client.connect(connector.id, { credentials: values });
      onConnected();
      onClose();
    } catch (err) {
      // A 422 here is the provider itself rejecting the credentials. Nothing was
      // saved, so this is a correctable input problem rather than a failure.
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div style={overlay} onClick={onClose}>
      <div style={dialog} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>Connect {connector.name}</h3>
        <p style={{ ...muted, margin: "0 0 16px" }}>
          These go straight to fastn and are stored encrypted. They never touch this app's server.
        </p>

        {fields.map((f) => (
          <label key={f.key} style={{ display: "block", marginBottom: 12 }}>
            <span style={{ display: "block", fontSize: 13, marginBottom: 4 }}>
              {f.label}
              {f.required && <span style={{ color: "#b3261e" }}> *</span>}
            </span>
            <input
              type={f.type === "password" ? "password" : "text"}
              value={values[f.key] ?? ""}
              placeholder={f.placeholder}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              style={input}
            />
          </label>
        ))}

        {error && (
          <div style={{ padding: 10, background: "#fff5f5", border: "1px solid #f5c2c7", borderRadius: 8, fontSize: 13 }}>
            {error}
          </div>
        )}

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 16 }}>
          <button onClick={onClose} style={btn("#fff", "#111")}>Cancel</button>
          <button
            disabled={busy || fields.some((f) => f.required && !values[f.key])}
            onClick={() => void submit()}
            style={btn("#111", "#fff")}
          >
            {busy ? "Connecting…" : "Connect"}
          </button>
        </div>
      </div>
    </div>
  );
}
