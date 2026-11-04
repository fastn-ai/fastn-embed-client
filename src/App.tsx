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
import { SettingsForm } from "./components/SettingsForm";
import { btn, muted } from "./components/styles";
import {
  clearSettings,
  type DemoSettings,
  EMPTY_SETTINGS,
  keyHint,
  loadSettings,
  pointProxyAt,
  saveSettings,
} from "./settings";
import { requestToken } from "./token";

/**
 * The browser only ever calls this page's own origin. The Worker forwards `/v1`
 * and `/api/v1` to the chosen fastn deployment server-side, so a viewer's key
 * works here without first registering this origin in its allowed origins.
 */
const BASE_URL = window.location.origin;

const page: React.CSSProperties = { maxWidth: 880, margin: "0 auto", padding: 24, fontFamily: "system-ui, sans-serif" };

/** Stored sessions are per deployment, tenant, user and key, so switching any of them never reuses a token. */
function sessionKeyFor(s: DemoSettings): string {
  return [s.fastnUrl, s.tenantId, s.userId, keyHint(s.apiKey)].join("|");
}

export default function App(): React.ReactElement {
  const [settings, setSettings] = useState<DemoSettings | null>(() => {
    const stored = loadSettings();
    if (stored) pointProxyAt(stored.fastnUrl);
    return stored;
  });
  const [editing, setEditing] = useState(false);

  if (!settings || editing) {
    return (
      <main style={page}>
        <header style={{ marginBottom: 24 }}>
          <h1 style={{ fontSize: 22, margin: 0 }}>Connect the demo to fastn</h1>
          <p style={{ color: "#666", margin: "4px 0 0", fontSize: 14 }}>
            Point it at a workspace with that workspace's API key, and at the
            tenant to act for. The key stays in this browser and is only used to
            mint a short-lived token for that tenant.
          </p>
        </header>
        <SettingsForm
          initial={settings ?? EMPTY_SETTINGS}
          onSave={(next) => {
            saveSettings(next);
            setSettings(next);
            setEditing(false);
          }}
          onCancel={settings ? () => setEditing(false) : undefined}
        />
      </main>
    );
  }

  return (
    <Session
      key={sessionKeyFor(settings)}
      settings={settings}
      onEdit={() => setEditing(true)}
      onSignOut={() => {
        clearSettings();
        setSettings(null);
      }}
    />
  );
}

interface SessionProps {
  settings: DemoSettings;
  onEdit: () => void;
  onSignOut: () => void;
}

function Session(props: SessionProps): React.ReactElement {
  const log = useActivityLog();

  /**
   * Called on mount, and again whenever the client cannot recover a session on
   * its own. Returning a fresh token from here is what turns an expired session
   * into a silent reconnect instead of a broken screen — so it should hit an
   * endpoint that is always available, not one behind a login redirect.
   */
  const getToken = useCallback(
    () => requestToken(props.settings).then((s) => s.token),
    [props.settings],
  );

  return (
    <FastnProvider baseUrl={BASE_URL} getToken={getToken} sessionKey={sessionKeyFor(props.settings)}>
      <ActivityRecorder onEvent={log.record} />
      <Shell entries={log.entries} {...props} />
    </FastnProvider>
  );
}

/** Inside the provider, so it can use the hooks. */
function Shell({
  entries,
  settings,
  onEdit,
  onSignOut,
}: SessionProps & { entries: ReturnType<typeof useActivityLog>["entries"] }): React.ReactElement {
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
    <main style={page}>
      <header style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>Integrations</h1>
        <p style={{ color: "#666", margin: "4px 0 0", fontSize: 14 }}>
          Everything below is rendered by this app. fastn supplies the data, the
          auth and the OAuth popup.
        </p>
      </header>

      <div
        style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, marginBottom: 20, padding: "8px 12px", border: "1px solid #e5e5e5", borderRadius: 8, fontSize: 13 }}
      >
        <span>
          Tenant <strong>{settings.tenantId}</strong>
        </span>
        {settings.userId && <span style={muted}>User {settings.userId}</span>}
        <span style={muted}>Key {keyHint(settings.apiKey)}</span>
        <span style={muted}>{new URL(settings.fastnUrl).host}</span>
        <span style={{ flex: 1 }} />
        <button onClick={onEdit} style={btn("#fff", "#111")}>
          Change
        </button>
        <button onClick={onSignOut} style={btn("#fff", "#666")}>
          Sign out
        </button>
      </div>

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
        <IntegrationList onConnect={startConnect} initialEntryId={settings.entryId || undefined} />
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
