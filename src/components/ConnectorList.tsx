/**
 * The apps catalog, with connect and disconnect.
 *
 * The screen most partners want first, and about thirty lines of real logic. The
 * connect flow itself lives in ConnectDialog, because the Integrations tab needs
 * the same thing and a second copy would drift.
 */

import { useConnectors, useConnections, useFastnClient, useFastnCache } from "@fastn-ai/embed/headless/react";
import { getLogoUrl, resolveSetupConnection } from "@fastn-ai/embed/headless/domain";
import type { Connector } from "@fastn-ai/embed/headless";
import { useState } from "react";
import { btn, muted, row } from "./styles";

export function ConnectorList({
  onConnect,
}: {
  onConnect: (connector: Connector) => void;
}): React.ReactElement {
  const client = useFastnClient();
  const { invalidate } = useFastnCache();
  const { data: connectors = [], isLoading, error } = useConnectors();
  const { data: connections = [] } = useConnections();
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  if (isLoading) return <p style={muted}>Loading apps…</p>;
  if (error) return <Problem error={error} />;

  const visible = search
    ? connectors.filter((c) => c.name.toLowerCase().includes(search.toLowerCase()))
    : connectors;

  return (
    <>
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={`Search ${connectors.length} apps…`}
        style={{
          width: "100%",
          padding: 8,
          border: "1px solid #ddd",
          borderRadius: 6,
          fontSize: 14,
          marginBottom: 12,
          boxSizing: "border-box",
        }}
      />

      <div style={{ display: "grid", gap: 10 }}>
        {visible.map((c) => {
          // Only a live connection counts, and among several for the same app
          // the one the hub would use (the default first) — the same rule the
          // hosted hub's app rows apply. A revoked or broken connection shows
          // as "Not connected", so the button offers Connect, not Disconnect.
          const existing = resolveSetupConnection(connections.filter((x) => x.connectorId === c.id));
          const logo = getLogoUrl(c.icon, c.domain);
          return (
            <div key={c.id} style={row}>
              {logo && <img src={logo} alt="" width={28} height={28} style={{ borderRadius: 6 }} />}
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{c.name}</div>
                <div style={{ fontSize: 12, color: existing ? "#137333" : "#888" }}>
                  {existing ? existing.name || "Connected" : "Not connected"}
                </div>
              </div>
              {existing ? (
                <button
                  disabled={busy === c.id}
                  onClick={async () => {
                    if (
                      !confirm(
                        `Disconnect ${c.name}? Every integration that uses this account stops working until it is connected again.`,
                      )
                    ) {
                      return;
                    }
                    setBusy(c.id);
                    try {
                      await client.disconnect(existing.id);
                      invalidate("connections");
                      invalidate("installations");
                    } finally {
                      setBusy(null);
                    }
                  }}
                  style={btn("#fff", "#111")}
                >
                  {busy === c.id ? "…" : "Disconnect"}
                </button>
              ) : (
                // Called straight through, no await first: browsers only allow
                // window.open while the user's gesture is on the stack.
                <button onClick={() => onConnect(c)} style={btn("#111", "#fff")}>
                  Connect
                </button>
              )}
            </div>
          );
        })}
        {visible.length === 0 && <p style={muted}>No app matches “{search}”.</p>}
      </div>
    </>
  );
}

function Problem({ error }: { error: Error }): React.ReactElement {
  return (
    <div style={{ padding: 12, border: "1px solid #f5c2c7", background: "#fff5f5", borderRadius: 8, marginBottom: 12 }}>
      <strong style={{ fontSize: 13 }}>{error.name}</strong>
      <div style={{ fontSize: 13, color: "#666" }}>{error.message}</div>
      {/* The most common first-run failure, and the least self-explanatory. */}
      {error.message.includes("Failed to fetch") && (
        <div style={{ fontSize: 12, color: "#888", marginTop: 6 }}>
          This is usually CORS: register this page's origin on the API key that
          mints your tokens, or the browser blocks the call before it is sent.
        </div>
      )}
    </div>
  );
}
