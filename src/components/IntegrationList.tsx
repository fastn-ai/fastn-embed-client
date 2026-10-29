/**
 * The integrations a customer can turn on, and the way into managing one.
 *
 * The status text and the Connect/Manage decision come from
 * `@fastn-ai/embed/headless/domain` — the same code fastn's hosted hub runs. So this list
 * says "Connected" under exactly the conditions the hub would, including the
 * non-obvious ones: a setup can be active while one of its required apps is
 * still unconnected, and two equally plausible connections deliberately resolve
 * to nothing rather than the SDK guessing which account you meant.
 *
 * Reimplementing that from the API shapes is where a partner integration usually
 * goes subtly wrong.
 */

import { useState } from "react";
import { useWidgets, useInstallations, useConnections, useConnectors } from "@fastn-ai/embed/headless/react";
import {
  describeSetupStatus,
  resolveSetupConnection,
  buildHubDisplayItems,
  groupHubDisplayItems,
  getLogoUrl,
} from "@fastn-ai/embed/headless/domain";
import type { Connector, Widget } from "@fastn-ai/embed/headless";
import { SetupPanel } from "./SetupPanel";
import { btn, muted, row } from "./styles";

export function IntegrationList({
  onConnect,
  initialEntryId,
}: {
  onConnect: (connector: Connector, widgetId?: string) => void;
  /**
   * Open one configuration row as soon as the panel opens, instead of making
   * the customer pick from the list. Pass it when your own app already knows
   * which row this screen is about.
   */
  initialEntryId?: string;
}): React.ReactElement {
  const { data: widgets = [], isLoading } = useWidgets();
  const { data: connectors = [] } = useConnectors();
  const { data: installations = [] } = useInstallations();
  const { data: connections = [] } = useConnections();
  const [open, setOpen] = useState<{ widget: Widget; focus?: string; title: string } | null>(null);

  if (isLoading) return <p style={muted}>Loading integrations…</p>;
  if (widgets.length === 0) return <p style={muted}>Nothing published to this customer yet.</p>;

  // A multi-provider ("unified") integration becomes one card per provider —
  // asking someone to connect "CRM" is not meaningful; asking them to connect
  // HubSpot is. This is the hub's own grouping, not a guess.
  const groups = groupHubDisplayItems(buildHubDisplayItems(widgets, connectors));

  return (
    <>
      <div style={{ display: "grid", gap: 24 }}>
        {groups.map((group) => (
          <section key={group.key}>
            <h2 style={{ fontSize: 11, textTransform: "uppercase", color: "#888", letterSpacing: 0.5, margin: "0 0 8px" }}>
              {group.label}
            </h2>
            <div style={{ display: "grid", gap: 10 }}>
              {group.items.map((item) => {
                const widget = item.widget;
                const mine = installations.filter((i) => i.widgetId === widget.id);
                const deps = item.focusConnectorId
                  ? connectors.filter((c) => c.id === item.focusConnectorId)
                  : connectors.filter((c) => widget.connectorIds.includes(c.id));

                const pinned = mine.find((i) => i.status === "active")?.connections ?? {};
                const connectedCount = deps.filter((c) =>
                  resolveSetupConnection(
                    connections.filter((x) => x.connectorId === c.id),
                    pinned[c.slug],
                  ),
                ).length;

                const status = describeSetupStatus({
                  installationCount: mine.length,
                  hasActiveInstallation: mine.some((i) => i.status === "active"),
                  connectedCount,
                  totalCount: deps.length,
                  perProvider: !!item.focusConnectorId,
                  countSetups: true,
                });

                const logo = getLogoUrl(deps[0]?.icon, deps[0]?.domain);

                return (
                  <div key={item.key} style={row}>
                    {logo && <img src={logo} alt="" width={28} height={28} style={{ borderRadius: 6 }} />}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{item.displayName}</div>
                      <div style={{ fontSize: 12, color: status.isFullyConnected ? "#137333" : "#888" }}>
                        {status.label}
                      </div>
                    </div>
                    <button
                      onClick={() =>
                        setOpen({ widget, focus: item.focusConnectorId, title: item.displayName })
                      }
                      style={btn(status.ctaIsManage ? "#fff" : "#111", status.ctaIsManage ? "#111" : "#fff")}
                    >
                      {status.ctaIsManage ? "Manage" : "Connect"}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {open && (
        <SetupPanel
          widget={open.widget}
          focusConnectorId={open.focus}
          title={open.title}
          onClose={() => setOpen(null)}
          onConnect={onConnect}
          initialEntryId={initialEntryId}
        />
      )}
    </>
  );
}
