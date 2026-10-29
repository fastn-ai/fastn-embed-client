/**
 * Editing one setup's configuration.
 *
 * One screen, because a config is one thing to the customer even though it is
 * three shapes underneath:
 *
 * - `widget.unifiedRefs[].configForm` — the per-provider form. Values live in
 *   `config.unifiedValues[connectorSlug][fieldKey]` and are written through
 *   `installations.saveUnifiedValues()`, which deep-merges server-side.
 * - `config.entities[].configuration` — the field tree, and the one v1 used.
 *   Delegated to EntryList, which decides between a single form and a rows
 *   editor from the entity's `enableMultiConfigs` and saves through the
 *   entry endpoints.
 * - `config.entities[].mappings` — source-to-target field mappings. Read-only,
 *   because editing one properly means loading both sides' field lists, which
 *   is a screen of its own.
 *
 * `config.unified[].schema` is NOT a form. It is the canonical entity's field
 * *definitions* (`{type, label, required}`), and writing a value into one
 * replaces the definition and corrupts the config. The mistake is easy and
 * silent, because a schema looks like a form: it has labels and required flags.
 */

import { useEffect, useState } from "react";
import { useFastnClient, useWidget } from "@fastn-ai/embed/headless/react";
import type { Installation, Widget } from "@fastn-ai/embed/headless";
import { btn, dialog, input, muted, overlay } from "./styles";
import { EntryList } from "./EntryList";

type Json = Record<string, unknown>;

interface FormField {
  connectorSlug: string;
  key: string;
  label: string;
  type: string;
  required: boolean;
}

export function ConfigForm({
  installation,
  widgetId,
  connectorId,
  initialEntryId,
  onClose,
  onSaved,
}: {
  installation: Installation;
  widgetId: string;
  /** Which app's rows to show, when the panel is focused on one. */
  connectorId?: string;
  /** Open one row straight away instead of making the customer pick. */
  initialEntryId?: string;
  onClose: () => void;
  onSaved: () => void;
}): React.ReactElement {
  const client = useFastnClient();
  const { data: widget } = useWidget(widgetId);
  const [config, setConfig] = useState<Json | null>(null);
  const [configId, setConfigId] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"loading" | "ready" | "saving">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // resolvedConfig merges the widget's template with this customer's
        // overrides — reading the raw config would miss template defaults for a
        // setup that has never been edited.
        const resolved = await client.installations.resolvedConfig(installation.id);
        if (cancelled) return;
        setConfig((resolved?.mergedConfig ?? {}) as Json);

        // Editing needs a config this customer owns. With nothing pinned the
        // setup is still pointing at the widget's template, which belongs to
        // every customer, so fork before showing anything editable. The fork
        // and the pin are one atomic call.
        let id = installation.configId ?? resolved?.configId ?? null;
        if (!id) {
          const forked = await client.configs.create({
            forkFromWidgetId: widgetId,
            installationId: installation.id,
          });
          id = forked.id;
        }
        if (cancelled) return;
        setConfigId(id);
        setStatus("ready");
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setStatus("ready");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, installation.id, installation.configId, widgetId]);

  // The form is declared on the widget, the answers live on the config.
  const fields = collectFormFields(widget);
  const mappings = config ? collectMappings(config) : [];
  const saved = (config?.unifiedValues ?? {}) as Record<string, Record<string, unknown>>;

  useEffect(() => {
    if (!config) return;
    const seeded: Record<string, string> = {};
    for (const f of fields) {
      const v = saved[f.connectorSlug]?.[f.key];
      if (v !== undefined && v !== null) seeded[`${f.connectorSlug}.${f.key}`] = String(v);
    }
    setValues(seeded);
    // Seed once per loaded config; re-seeding on every render would fight typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, widget?.id]);

  const saveUnified = async (): Promise<void> => {
    setStatus("saving");
    setError(null);
    try {
      // Group back into connectorSlug -> fieldKey -> value, which is the shape
      // the endpoint deep-merges. Only the fields this form owns are sent, so
      // everything else on the config is left alone.
      const payload: Record<string, Record<string, unknown>> = {};
      for (const f of fields) {
        const v = values[`${f.connectorSlug}.${f.key}`];
        if (v === undefined) continue;
        (payload[f.connectorSlug] ??= {})[f.key] = v;
      }
      await client.installations.saveUnifiedValues(installation.id, payload);
      setStatus("ready");
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus("ready");
    }
  };

  const byConnector = groupBy(fields, (f) => f.connectorSlug);

  return (
    <div style={overlay} onClick={onClose}>
      <div style={dialog} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>Configure</h3>
        <p style={{ ...muted, margin: "0 0 16px" }}>{installation.label}</p>

        {status === "loading" && <p style={muted}>Loading configuration…</p>}

        {status !== "loading" && (
          <>
            {/* Per-provider form, saved separately because it goes to a
                different endpoint than the configuration below. */}
            {Object.entries(byConnector).map(([slug, group]) => (
              <section key={slug} style={{ marginBottom: 16 }}>
                <h4 style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5, color: "#888", margin: "0 0 8px" }}>
                  {slug}
                </h4>
                {group.map((f) => (
                  <label key={`${slug}.${f.key}`} style={{ display: "block", marginBottom: 12 }}>
                    <span style={{ display: "block", fontSize: 13, marginBottom: 4 }}>
                      {f.label}
                      {f.required && <span style={{ color: "#b3261e" }}> *</span>}
                    </span>
                    <input
                      value={values[`${slug}.${f.key}`] ?? ""}
                      onChange={(e) =>
                        setValues((v) => ({ ...v, [`${slug}.${f.key}`]: e.target.value }))
                      }
                      style={input}
                    />
                  </label>
                ))}
                <button
                  disabled={status === "saving"}
                  onClick={() => void saveUnified()}
                  style={btn("#111", "#fff")}
                >
                  {status === "saving" ? "Saving…" : `Save ${slug} fields`}
                </button>
              </section>
            ))}

            {/* The configuration itself. EntryList decides whether that is one
                form or a list of rows — the customer should not have to. */}
            {configId && (
              <EntryList
                configId={configId}
                connectorId={connectorId}
                fallbackConnectorId={widget?.connectorIds?.length === 1 ? widget.connectorIds[0] : undefined}
                initialEntryId={initialEntryId}
              />
            )}

            {mappings.length > 0 && (
              <section style={{ marginTop: 20 }}>
                <h4 style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: 0.5, color: "#888", margin: "0 0 6px" }}>
                  Field mappings
                </h4>
                <p style={{ ...muted, fontSize: 12, margin: "0 0 8px" }}>
                  Read-only. Editing one means loading both sides' field lists —
                  a screen of its own rather than a form control.
                </p>
                <div style={{ display: "grid", gap: 4, fontSize: 12, fontFamily: "ui-monospace, monospace" }}>
                  {mappings.map((m, i) => (
                    <div key={i} style={{ color: "#555" }}>
                      {m.source} <span style={{ color: "#bbb" }}>→</span> {m.target}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {error && (
              <div style={{ marginTop: 12, padding: 10, background: "#fff5f5", border: "1px solid #f5c2c7", borderRadius: 8, fontSize: 13 }}>
                {error}
              </div>
            )}

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 20 }}>
              <button onClick={onClose} style={btn("#fff", "#111")}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** The per-provider fields the widget author declared. */
function collectFormFields(widget: Widget | undefined): FormField[] {
  const out: FormField[] = [];
  for (const ref of widget?.unifiedRefs ?? []) {
    for (const [connectorSlug, list] of Object.entries(ref.configForm ?? {})) {
      for (const f of list ?? []) {
        out.push({
          connectorSlug,
          key: f.key,
          label: f.label || f.key,
          type: f.type || "text",
          required: f.required === true,
        });
      }
    }
  }
  return out;
}

function collectMappings(config: Json): Array<{ source: string; target: string }> {
  const out: Array<{ source: string; target: string }> = [];
  for (const entity of (config.entities as Array<Json> | undefined) ?? []) {
    for (const m of (entity.mappings as Array<Json> | undefined) ?? []) {
      out.push({
        source: String(m.sourceLabel ?? m.sourceField ?? "?"),
        target: String(m.targetLabel ?? m.targetField ?? "?"),
      });
    }
  }
  return out;
}

function groupBy<T>(items: T[], key: (item: T) => string): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const item of items) (out[key(item)] ??= []).push(item);
  return out;
}
