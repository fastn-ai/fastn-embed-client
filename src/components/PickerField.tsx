/**
 * A field whose value the customer picks from the provider's own file browser.
 *
 * Some config fields are not a list fastn can enumerate — "which of your Google
 * Sheets?" is answered by Google's picker, running against the customer's own
 * Drive with their own token. The field declares this with
 * `optionsSource.mode: "picker"` and a `customSelector`.
 *
 * The SDK does the hard part: it fetches the connection's access token and the
 * OAuth app's developer key, loads the provider script, and normalises whatever
 * comes back to `{value, label, metadata}`. This component only has to find the
 * right connection and render the result.
 */

import { useEffect, useState } from "react";
import { useConnections, useFastnClient } from "@fastn-ai/embed/headless/react";
import { openPickerForConnection, type CustomSelector, type PickedFile } from "@fastn-ai/embed/headless/pickers";
import { resolveSetupConnection } from "@fastn-ai/embed/headless/domain";
import { btn, muted } from "./styles";

/** What a picked file looks like once stored on the row. */
interface StoredFile {
  value: string;
  label: string;
}

export function PickerField({
  label,
  selector,
  connectorId,
  fileTypes,
  value,
  onChange,
}: {
  label: string;
  selector: CustomSelector;
  /** Whose files to browse. The row's connector, not the widget's. */
  connectorId?: string;
  fileTypes?: string[];
  value: StoredFile[];
  onChange: (next: StoredFile[]) => void;
}): React.ReactElement {
  const client = useFastnClient();
  const { data: connections = [] } = useConnections();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keyProblem, setKeyProblem] = useState<"malformed" | null>(null);

  // Same adoption rule the hub uses, so "which account" agrees across surfaces.
  const connection = connectorId
    ? resolveSetupConnection(connections.filter((c) => c.connectorId === connectorId))
    : undefined;

  // Google renders failures *inside its own iframe*, so nothing throws and the
  // customer just sees a grey 403. The one case worth pre-empting is an
  // override that is not a real key: the SDK ships v1's working developer key
  // as the default, and a junk `developerKey` on the auth method replaces it,
  // turning a working picker into a broken one. A missing override is normal
  // and needs no warning.
  useEffect(() => {
    let cancelled = false;
    if (!connection || selector !== "GOOGLE_FILES_PICKER") {
      setKeyProblem(null);
      return;
    }
    (async () => {
      try {
        const conn = await client.connections.get(connection.id);
        if (!conn.authMethodId) return;
        const method = await client.authProviders.method(conn.authMethodId);
        const cfg = method.authConfig ?? {};
        const found = ["developerKey", "googlePickerApiKey", "apiKey"]
          .map((k) => cfg[k])
          .find((v): v is string => typeof v === "string" && v.length > 0);
        // A real Google API key is "AIza" followed by 35 characters. Checking
        // the shape catches the common failure of pasting a placeholder, which
        // otherwise looks configured and 403s exactly like no key at all.
        // Absent is fine — openGooglePicker falls back to its own key.
        const looksReal = !found || (found.startsWith("AIza") && found.length === 39);
        if (!cancelled) setKeyProblem(looksReal ? null : "malformed");
      } catch {
        /* a failed probe should not block the picker */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, connection, selector]);

  const open = async (): Promise<void> => {
    if (!connection) return;
    setBusy(true);
    setError(null);
    try {
      const picked: PickedFile[] = await openPickerForConnection({
        client,
        selector,
        connectionId: connection.id,
        fileTypes,
        multi: true,
      });
      // Cancelling returns nothing; treat it as "changed my mind", not "clear".
      if (picked.length === 0) return;
      const merged = [...value];
      for (const f of picked) {
        if (!merged.some((v) => v.value === f.value)) merged.push({ value: f.value, label: f.label });
      }
      onChange(merged);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 4 }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>{label}</span>
        <span style={{ ...muted, fontSize: 11 }}>
          {value.length > 0 ? `${value.length} selected` : "none selected"} · {selector.replace(/_/g, " ").toLowerCase()}
        </span>
      </div>

      {value.length > 0 && (
        <div style={{ display: "grid", gap: 4, marginBottom: 6 }}>
          {value.map((f) => (
            <div
              key={f.value}
              style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 8px", border: "1px solid #eee", borderRadius: 6, fontSize: 13 }}
            >
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>
                {f.label || f.value}
              </span>
              <span style={{ ...muted, fontSize: 11, fontFamily: "ui-monospace, monospace" }}>{f.value}</span>
              <button
                onClick={() => onChange(value.filter((v) => v.value !== f.value))}
                style={{ ...btn("#fff", "#b3261e"), padding: "2px 8px", fontSize: 11 }}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      {/* The picker authenticates as the connection, so there is nothing to
          open until the customer has connected that app. */}
      {!connection ? (
        <p style={{ ...muted, fontSize: 12, margin: 0 }}>
          Connect this app first — the picker browses the customer's own files, so
          it needs their connection.
        </p>
      ) : (
        <button disabled={busy} onClick={() => void open()} style={btn("#fff", "#111")}>
          {busy ? "Opening…" : value.length > 0 ? "Choose more…" : "Choose files…"}
        </button>
      )}

      {keyProblem && connection && (
        <div style={{ ...muted, fontSize: 11, marginTop: 6 }}>
          This connector's <code>developerKey</code> does not look like a Google
          API key (<code>AIza…</code>, 39 characters). It overrides the working
          key the SDK ships, so Google will answer 403 inside the picker rather
          than raising an error. Clear it to fall back to the default, or set a
          real key from a project with the Picker API enabled.
        </div>
      )}

      {error && (
        <div style={{ marginTop: 6, fontSize: 12, color: "#b3261e" }}>
          {error}
          {/* The most common and least self-explanatory picker failure. */}
          {/developer key|apiKey/i.test(error) && (
            <div style={{ ...muted, fontSize: 11 }}>
              The provider app has no developer key configured, so the picker
              cannot render. Set it on the connector's auth method.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
