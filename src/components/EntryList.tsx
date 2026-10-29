/**
 * The rows of one config, each independently editable.
 *
 * A config can declare a list — "one row per thing you are setting up" — and
 * each row has its own id. This is the same screen the v1 test app called a
 * subscriptions list, and each row is what v1 called a configuration.
 *
 * The point of rendering it as a list rather than a single form: rows are
 * addressed individually through `configs.entries.*`, so editing one never
 * rewrites the others. Save two rows at the same moment through the whole-config
 * PUT and one of the two writes disappears.
 */

import { useState } from "react";
import { useConfigEntriesWithMeta, useFastnClient, useFastnCache } from "@fastn-ai/embed/headless/react";
import type { ConfigEntry } from "@fastn-ai/embed/headless";
import { EntryForm } from "./EntryForm";
import { btn, muted, row } from "./styles";

export function EntryList({
  configId,
  entityId,
  /**
   * Show only this connector's rows. One config commonly serves several
   * connectors — each row names its own — so a screen about one connector asks
   * the server for that connector's rows rather than fetching all and sifting.
   */
  connectorId,
  /**
   * Which account a picker field browses when neither the row nor the filter
   * names one. A hint, never a filter — using it to filter would hide rows.
   */
  fallbackConnectorId,
  /**
   * Open this row straight away, the way the v1 test app hardcoded a
   * configurationId. Leave it unset to let the customer pick from the list.
   */
  initialEntryId,
}: {
  configId: string;
  entityId?: string;
  connectorId?: string;
  fallbackConnectorId?: string;
  initialEntryId?: string;
}): React.ReactElement {
  const client = useFastnClient();
  const { invalidate } = useFastnCache();
  // A panel focused on one connector fixes the filter; otherwise it is the
  // customer's to change, which is also the only way to see that the filter is
  // done by the server rather than here.
  const [pickedConnector, setPickedConnector] = useState<string>(connectorId ?? "");
  const active = connectorId ?? (pickedConnector || undefined);
  const { data, isLoading, error } = useConfigEntriesWithMeta(configId, {
    entityId,
    connectorId: active,
  });
  const entries = data?.entries ?? [];
  // enableMultiConfigs on the step, carried through migration onto the entity.
  // False means this widget has exactly one configuration: no list, no adding.
  const multiConfig = data?.multiConfig ?? false;
  // Unfiltered, purely to populate the picker with the connectors that
  // actually appear in this config.
  const { data: all } = useConfigEntriesWithMeta(configId, { entityId });
  const allEntries = all?.entries ?? [];
  const connectorOptions = connectorsIn(allEntries);
  const [editing, setEditing] = useState<string | null>(initialEntryId ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = (): void => invalidate(`configs:${configId}:entries`);

  const act = async (key: string, fn: () => Promise<unknown>): Promise<void> => {
    setBusy(key);
    setProblem(null);
    try {
      await fn();
      refresh();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  if (isLoading) return <p style={muted}>Loading rows…</p>;

  // A config with no list at all answers 400 — that is a shape fact, not a
  // failure, so say so plainly rather than showing a red error.
  if (error) {
    const noList = /no array-typed configuration/i.test(error.message);
    return (
      <p style={noList ? muted : { ...muted, color: "#b3261e" }}>
        {noList ? "This integration has no repeating rows to configure." : error.message}
      </p>
    );
  }

  // A single-config widget has one configuration. A rows list with an Add
  // button would offer something the API refuses and the runtime ignores, so
  // render the configuration itself — including the case where it has no id,
  // which is how widget templates ship their one blank row.
  if (!multiConfig) {
    return (
      <section style={{ marginTop: 16 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 8 }}>
          <h4 style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5, color: "#888", margin: 0 }}>
            Configuration
          </h4>
          <span style={{ ...muted, fontSize: 11 }}>single · {configId}</span>
        </div>
        <EntryForm
          configId={configId}
          entryId={entries[0]?.id || undefined}
          entityId={entityId}
          connectorId={connectorId ?? fallbackConnectorId}
          onSaved={refresh}
        />
      </section>
    );
  }

  return (
    <section style={{ marginTop: 16 }}>
      <div style={{ display: "flex", alignItems: "baseline", marginBottom: 8 }}>
        <h4 style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5, color: "#888", margin: 0 }}>
          Rows
        </h4>
        <span style={{ ...muted, fontSize: 11, marginLeft: 8 }}>
          {entries.length}
          {active ? ` of ${allEntries.length}` : ""} in {configId}
        </span>

        {!connectorId && connectorOptions.length > 0 && (
          <select
            value={pickedConnector}
            onChange={(e) => setPickedConnector(e.target.value)}
            style={{ marginLeft: 8, padding: "3px 6px", fontSize: 11, border: "1px solid #ddd", borderRadius: 6 }}
          >
            <option value="">All connectors</option>
            {connectorOptions.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        )}
        <button
          disabled={busy === "new" || !(active ?? fallbackConnectorId)}
          title={
            active ?? fallbackConnectorId
              ? undefined
              : "Pick a connector first — a row is keyed by (id, connectorId)."
          }
          onClick={() =>
            void act("new", async () => {
              // Pass the connector so the new row lands inside the filter
              // that created it, instead of being invisible here.
              const created = await client.configs.entries.create(configId, {
                values: {},
                ...(entityId ? { entityId } : {}),
                // Required on a multi-config entity: records are keyed by
                // (id, connectorId), so a row without a connector is stored
                // but unreachable. The server rejects it too.
                connectorId: (active ?? fallbackConnectorId)!,
              });
              setEditing(created.id);
            })
          }
          style={{ ...btn("#111", "#fff"), marginLeft: "auto", fontSize: 12 }}
        >
          {busy === "new" ? "Adding…" : "+ Add row"}
        </button>
      </div>

      {problem && (
        <div style={{ marginBottom: 10, padding: 8, background: "#fff5f5", border: "1px solid #f5c2c7", borderRadius: 6, fontSize: 12 }}>
          {problem}
        </div>
      )}

      {entries.length === 0 && (
        <p style={muted}>{active ? `No rows for ${active} yet.` : "No rows yet."}</p>
      )}

      <div style={{ display: "grid", gap: 8 }}>
        {entries.map((entry) => (
          <div key={entry.id || "(unnamed)"}>
            <div style={row}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13, fontFamily: "ui-monospace, monospace" }}>
                  {entry.id || <span style={muted}>(no id)</span>}
                </div>
                <div style={{ ...muted, fontSize: 12 }}>{summarise(entry)}</div>
              </div>
              {/* Every entries call addresses a row by id, so a row that has
                  none cannot be read, edited or deleted through this API. They
                  come from widget templates that ship a blank scaffold row. */}
              {entry.id ? (
                <>
                  <button
                    onClick={() => setEditing(editing === entry.id ? null : entry.id)}
                    style={btn("#fff", "#111")}
                  >
                    {editing === entry.id ? "Close" : "Configure"}
                  </button>
                  <button
                    disabled={busy === entry.id}
                    onClick={() =>
                      void act(entry.id, async () => {
                        await client.configs.entries.delete(configId, entry.id, entityId ? { entityId } : undefined);
                        if (editing === entry.id) setEditing(null);
                      })
                    }
                    style={btn("#fff", "#b3261e")}
                  >
                    {busy === entry.id ? "…" : "Delete"}
                  </button>
                </>
              ) : (
                <span style={{ ...muted, fontSize: 11, maxWidth: 260, textAlign: "right" }}>
                  Template placeholder — no id to address it by. Use “Add row”.
                </span>
              )}
            </div>

            {entry.id && editing === entry.id && (
              <EntryForm
                configId={configId}
                entryId={entry.id}
                entityId={entityId}
                connectorId={active ?? fallbackConnectorId}
                onSaved={refresh}
              />
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * The connectors these rows name, for the picker.
 *
 * A row written by v2 puts the v2 connector id in `connectorId`; a row migrated
 * from v1 keeps the v1 id there and carries the v2 identity in
 * `v2ConnectorId` / `v2ConnectorSlug`. The server matches any of them, so the
 * picker offers the friendliest one each row has.
 */
function connectorsIn(entries: ConfigEntry[]): Array<{ value: string; label: string }> {
  const seen = new Map<string, string>();
  for (const e of entries) {
    const value = String(e.v2ConnectorId ?? e.connectorId ?? "");
    if (!value) continue;
    const slug = e.v2ConnectorSlug;
    seen.set(value, typeof slug === "string" && slug ? slug : value);
  }
  return [...seen].map(([value, label]) => ({ value, label }));
}

/** What this row holds, without dumping raw JSON at the customer. */
function summarise(entry: ConfigEntry): string {
  const parts = Object.entries(entry)
    .filter(([key]) => key !== "id")
    .map(([key, value]) => {
      if (Array.isArray(value)) return `${key}: ${value.length}`;
      if (value === "" || value == null) return null;
      return `${key}: ${String(value)}`;
    })
    .filter(Boolean);
  return parts.length ? parts.join(" · ") : "empty";
}
