/**
 * Everything you can do to one integration, in one panel.
 *
 * This is the screen the catalog links into, and it is where the SDK stops
 * being a list of reads: create a setup, connect the apps it needs, switch which
 * account a slot uses, edit the configuration, delete it again.
 *
 * The shape mirrors what fastn's own hub does, because the rules deciding what
 * "connected" means come from the same `@fastn-ai/embed/headless/domain` functions.
 */

import { useState } from "react";
import {
  useConnections,
  useConnectors,
  useInstallations,
  useFastnClient,
  useFastnCache,
} from "@fastn-ai/embed/headless/react";
import { resolveSetupConnection, describeSetupStatus, getLogoUrl } from "@fastn-ai/embed/headless/domain";
import type { Connection, Connector, Installation, Widget } from "@fastn-ai/embed/headless";
import { ConfigForm } from "./ConfigForm";
import { btn, overlay, panel, muted, row } from "./styles";

export function SetupPanel({
  widget,
  focusConnectorId,
  title,
  onClose,
  onConnect,
  initialEntryId,
}: {
  widget: Widget;
  focusConnectorId?: string;
  title: string;
  onClose: () => void;
  /**
   * Delegated up, because connecting may need a credential form.
   *
   * The widget id travels with it: a widget can name the OAuth app its end
   * users authorize through, and that choice only applies if the connect knows
   * which setup it came from.
   */
  onConnect: (connector: Connector, widgetId?: string) => void;
  /**
   * Open one configuration row straight away, the way the v1 test app passed a
   * fixed `configurationId` into its form. Unset means "let them pick".
   */
  initialEntryId?: string;
}): React.ReactElement {
  const client = useFastnClient();
  const { invalidate } = useFastnCache();
  const { data: connectors = [] } = useConnectors();
  const { data: connections = [] } = useConnections();
  const { data: installations = [] } = useInstallations();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [configFor, setConfigFor] = useState<Installation | null>(null);

  const deps = focusConnectorId
    ? connectors.filter((c) => c.id === focusConnectorId)
    : connectors.filter((c) => widget.connectorIds.includes(c.id));
  const mine = installations.filter((i) => i.widgetId === widget.id);

  const refresh = (): void => {
    invalidate("installations");
    invalidate("connections");
    invalidate("configs");
  };

  const guard = async (key: string, fn: () => Promise<unknown>): Promise<void> => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const createSetup = (): Promise<void> =>
    guard("create", async () => {
      // Pin whatever each required app already resolves to, so a setup created
      // after connecting is immediately usable rather than half-configured.
      const pins: Record<string, string> = {};
      for (const c of deps) {
        const resolved = resolveSetupConnection(connections.filter((x) => x.connectorId === c.id));
        if (resolved) pins[c.slug] = resolved.id;
      }
      await client.installations.create({
        targetType: "widget",
        targetId: widget.id,
        widgetId: widget.id,
        label: `${title} setup`,
        connections: pins,
        status: "active",
      });
    });

  return (
    <div style={overlay} onClick={onClose}>
      <div style={panel} onClick={(e) => e.stopPropagation()}>
        <header style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <div style={{ flex: 1 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>{title}</h2>
            <p style={{ ...muted, margin: "2px 0 0" }}>
              {mine.length === 0 ? "No setups yet" : `${mine.length} setup${mine.length > 1 ? "s" : ""}`}
            </p>
          </div>
          <button onClick={onClose} style={btn("#fff", "#111")}>Close</button>
        </header>

        {error && (
          <div style={{ padding: 10, background: "#fff5f5", border: "1px solid #f5c2c7", borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
            {error}
          </div>
        )}

        <Section label="Apps this integration needs">
          {deps.length === 0 && <p style={muted}>None — this integration has no connectors attached.</p>}
          {deps.map((c) => {
            const options = connections.filter((x) => x.connectorId === c.id);
            // The pin from an active setup, if there is one. Same resolution the
            // hub uses, so this agrees with what fastn would show.
            const pinned = mine.find((i) => i.status === "active")?.connections?.[c.slug];
            const resolved = resolveSetupConnection(options, pinned);
            const logo = getLogoUrl(c.icon, c.domain);
            return (
              <div key={c.id} style={row}>
                {logo && <img src={logo} alt="" width={22} height={22} style={{ borderRadius: 4 }} />}
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{c.name}</div>
                  <div style={{ ...muted, fontSize: 12 }}>
                    {resolved
                      ? resolved.name || "Connected"
                      : options.length > 1
                        ? `${options.length} accounts — pick one below`
                        : "Not connected"}
                  </div>
                </div>

                {options.length > 1 && (
                  <select
                    value={pinned ?? resolved?.id ?? ""}
                    onChange={(e) =>
                      void guard(`pin-${c.id}`, async () => {
                        const active = mine.find((i) => i.status === "active");
                        if (!active) return;
                        await client.installations.update(active.id, {
                          connections: { ...active.connections, [c.slug]: e.target.value },
                        });
                      })
                    }
                    style={{ padding: 6, borderRadius: 6, border: "1px solid #ddd", fontSize: 12 }}
                  >
                    <option value="">Choose an account…</option>
                    {options.map((o) => (
                      <option key={o.id} value={o.id}>{o.name || o.id.slice(0, 12)}</option>
                    ))}
                  </select>
                )}

                {resolved ? (
                  <button
                    disabled={busy === `disc-${c.id}`}
                    onClick={() => void guard(`disc-${c.id}`, () => client.disconnect(resolved.id))}
                    style={btn("#fff", "#111")}
                  >
                    Disconnect
                  </button>
                ) : (
                  <button onClick={() => onConnect(c, widget.id)} style={btn("#111", "#fff")}>Connect</button>
                )}
              </div>
            );
          })}
        </Section>

        <Section label="Setups">
          {mine.length === 0 && (
            <p style={muted}>
              A setup is one activation of this integration for this customer. Create one to configure and run it.
            </p>
          )}
          {mine.map((inst) => {
            const connectedCount = deps.filter((c) =>
              resolveSetupConnection(connections.filter((x) => x.connectorId === c.id), inst.connections?.[c.slug]),
            ).length;
            const status = describeSetupStatus({
              installationCount: 1,
              hasActiveInstallation: inst.status === "active",
              connectedCount,
              totalCount: deps.length,
            });
            return (
              <div key={inst.id} style={row}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{inst.label}</div>
                  <div style={{ ...muted, fontSize: 12 }}>
                    {inst.status} · {status.label}
                  </div>
                </div>
                <button onClick={() => setConfigFor(inst)} style={btn("#fff", "#111")}>
                  Configure
                </button>
                <button
                  disabled={busy === `del-${inst.id}`}
                  onClick={() => {
                    if (!confirm(`Delete "${inst.label}"? This cannot be undone.`)) return;
                    void guard(`del-${inst.id}`, () => client.installations.delete(inst.id));
                  }}
                  style={btn("#fff", "#b3261e")}
                >
                  Delete
                </button>
              </div>
            );
          })}
          <button
            disabled={busy === "create"}
            onClick={() => void createSetup()}
            style={{ ...btn("#111", "#fff"), marginTop: 8 }}
          >
            {busy === "create" ? "Creating…" : "+ New setup"}
          </button>
        </Section>

        {configFor && (
          <ConfigForm
            installation={configFor}
            widgetId={widget.id}
            connectorId={focusConnectorId}
            initialEntryId={initialEntryId}
            onClose={() => setConfigFor(null)}
            onSaved={refresh}
          />
        )}
      </div>
    </div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }): React.ReactElement {
  return (
    <section style={{ marginBottom: 24 }}>
      <h3 style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5, color: "#888", margin: "0 0 8px" }}>
        {label}
      </h3>
      <div style={{ display: "grid", gap: 8 }}>{children}</div>
    </section>
  );
}

export type { Connection };
