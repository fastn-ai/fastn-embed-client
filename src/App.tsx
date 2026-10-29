/**
 * A partner's integrations screen, built entirely from @fastn-ai/embed/headless.
 *
 * Every element here is plain HTML with inline styles on purpose: there is no
 * fastn CSS, no fastn component, no iframe. That is the point of the headless
 * client — swap these tags for your own design system and nothing about the
 * fastn wiring changes.
 */

import { useCallback, useState } from "react";
import { FastnProvider, useFastnCache, useFastnClient } from "@fastn-ai/embed/headless/react";
import { FastnConnectError, type Connector } from "@fastn-ai/embed/headless";
import { ConnectorList } from "./components/ConnectorList";
import { IntegrationList } from "./components/IntegrationList";
import { ConnectDialog, credentialFieldsFor } from "./components/ConnectDialog";
import { ActivityLog, ActivityRecorder, useActivityLog } from "./components/ActivityLog";
import { btn } from "./components/styles";

const FASTN_BASE_URL = import.meta.env.VITE_FASTN_BASE_URL ?? "http://localhost:3000";

/**
 * Open this configuration row straight away.
 *
 * A config can hold several rows, each independently saved. Your own app
 * usually knows which one a given screen is about, so it names it here rather
 * than making the customer choose — the same thing the v1 test app did by
 * passing a fixed `configurationId` into its form. Leave it undefined to show
 * the list and let them pick.
 */
const DEMO_ENTRY_ID: string | undefined = import.meta.env.VITE_FASTN_ENTRY_ID ?? "111";
const TOKEN_ENDPOINT = import.meta.env.VITE_TOKEN_ENDPOINT ?? "http://localhost:8787/api/fastn-token";

/**
 * Ask your own backend for a token.
 *
 * Called on mount, and again whenever the client cannot recover a session on its
 * own. Returning a fresh token from here is what turns an expired session into a
 * silent reconnect instead of a broken screen — so it should hit an endpoint
 * that is always available, not one behind a login redirect.
 */
async function getToken(): Promise<string> {
  const res = await fetch(TOKEN_ENDPOINT, { method: "POST" });
  if (!res.ok) throw new Error(`token endpoint returned ${res.status}`);
  const { token } = (await res.json()) as { token: string };
  return token;
}

export default function App(): React.ReactElement {
  const log = useActivityLog();

  return (
    <FastnProvider baseUrl={FASTN_BASE_URL} getToken={getToken}>
      <ActivityRecorder onEvent={log.record} />
      <Shell entries={log.entries} />
    </FastnProvider>
  );
}

/** Inside the provider, so it can use the hooks. */
function Shell({ entries }: { entries: ReturnType<typeof useActivityLog>["entries"] }): React.ReactElement {
  const client = useFastnClient();
  const { invalidate } = useFastnCache();
  const [tab, setTab] = useState<"apps" | "integrations">("apps");
  const [connecting, setConnecting] = useState<Connector | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    invalidate("connections");
    invalidate("installations");
  }, [invalidate]);

  /**
   * Start a connect, from either tab.
   *
   * OAuth is called straight through with no dialog, and that is not a
   * simplification: browsers only allow `window.open` while the user's gesture
   * is still on the stack, so putting a confirmation step in front of it would
   * get the popup blocked.
   */
  const startConnect = useCallback(
    (connector: Connector, widgetId?: string) => {
      if (credentialFieldsFor(connector).length > 0) {
        setConnecting(connector);
        return;
      }
      setConnectError(null);
      // Passing the widget id is what makes this connect authorize through the
      // OAuth app that widget was built against. Without it the SDK falls back
      // to the connector's default, and a connector carrying several apps with
      // different scopes can hand back a connection that cannot do the work.
      void client.connect(connector.id, widgetId ? { widgetId } : {}).then(
        () => refresh(),
        (err: unknown) => {
          refresh();
          // Show it. A swallowed rejection here is indistinguishable from a
          // dead button, and connect fails for ordinary reasons a user can act
          // on — a blocked popup, a cancelled consent screen.
          if (err instanceof FastnConnectError && err.reason === "cancelled") return;
          setConnectError(err instanceof Error ? err.message : String(err));
        },
      );
    },
    [client, refresh],
  );

  return (
    <main style={{ maxWidth: 880, margin: "0 auto", padding: 24, fontFamily: "system-ui, sans-serif" }}>
      <header style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>Integrations</h1>
        <p style={{ color: "#666", margin: "4px 0 0", fontSize: 14 }}>
          Everything below is rendered by this app. fastn supplies the data, the
          auth and the OAuth popup.
        </p>
      </header>

      {connectError && (
        <div
          style={{ marginBottom: 16, padding: 10, background: "#fff5f5", border: "1px solid #f5c2c7", borderRadius: 8, fontSize: 13 }}
        >
          <strong>Could not connect.</strong> {connectError}
          <button
            onClick={() => setConnectError(null)}
            style={{ ...btn("#fff", "#666"), marginLeft: 8, padding: "2px 8px", fontSize: 11 }}
          >
            Dismiss
          </button>
        </div>
      )}

      <nav style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {(["apps", "integrations"] as const).map((id) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            style={btn(tab === id ? "#111" : "#fff", tab === id ? "#fff" : "#111")}
          >
            {id === "apps" ? "Apps" : "Integrations"}
          </button>
        ))}
      </nav>

      {tab === "apps" ? (
        <ConnectorList onConnect={startConnect} />
      ) : (
        <IntegrationList onConnect={startConnect} initialEntryId={DEMO_ENTRY_ID} />
      )}

      {connecting && (
        <ConnectDialog
          connector={connecting}
          onClose={() => setConnecting(null)}
          onConnected={refresh}
        />
      )}

      <ActivityLog entries={entries} />
    </main>
  );
}
