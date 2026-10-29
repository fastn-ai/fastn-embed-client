/**
 * A form bound to one configuration.
 *
 * The v1 equivalent is `useConfigurationForm({ configurationId, ... })`: you
 * name the row you are editing and the form loads and saves that row alone.
 * Here the row comes from `configs.entries.get()` and goes back through
 * `configs.entries.update()`, so a save touches nothing else in the config.
 *
 * Without an `entryId` it edits the entity's single configuration instead.
 * That path has to go through `configs.update`, because a widget template
 * ships its one configuration as a blank row with no id and every entries
 * endpoint addresses a row by id — there is nothing to name. It is safe here
 * for the reason the row endpoints exist: a single-config entity has exactly
 * one record, so a whole-config write cannot lose a sibling's edit.
 *
 * The field *declarations* still come from the config — a row carries values,
 * not labels — which is why this reads the config once for its shape and the
 * entry for its content.
 */

import { useEffect, useState } from "react";
import { useConfig, useConfigEntry, useFastnClient } from "@fastn-ai/embed/headless/react";
import { isCustomSelector } from "@fastn-ai/embed/headless/pickers";
import { DynamicSelect } from "./DynamicSelect";
import { PickerField } from "./PickerField";
import { btn, input, muted } from "./styles";

interface FieldSpec {
  fieldId: string;
  key: string;
  label: string;
  type: string;
  category: string;
  optionsSource?: {
    mode?: string;
    pagination?: "NONE" | "OFFSET" | "CURSOR";
    customSelector?: string;
    fileTypes?: string[];
  };
}

// Machine fields the widget author fills in, not the customer. v1 hid these too.
const INTERNAL_KEYS = new Set(["id", "connectorId", "connectionId"]);

export function EntryForm({
  configId,
  entryId,
  entityId,
  connectorId,
  onSaved,
}: {
  configId: string;
  /** Omit to edit the entity's single configuration. */
  entryId?: string;
  entityId?: string;
  /** Whose account a picker field browses. */
  connectorId?: string;
  onSaved?: () => void;
}): React.ReactElement {
  const client = useFastnClient();
  const { data: config } = useConfig(configId);
  const { data: entry, isLoading: entryLoading } = useConfigEntry(
    configId,
    entryId,
    entityId ? { entityId } : undefined,
    { enabled: !!entryId },
  );
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  // The single configuration's values live on the tree, not behind an id.
  const soleRow = entryId
    ? undefined
    : (soleConfiguration(config?.config as Record<string, unknown> | undefined, entityId)?.value?.[0] as
        | Record<string, unknown>
        | undefined);

  // Seed once per load. Re-seeding on every render would fight typing.
  useEffect(() => {
    const source = entryId ? entry : soleRow;
    if (source) setValues({ ...source });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry, entryId, config?.id]);

  const fields = collectFields(config?.config as Record<string, unknown> | undefined, entityId);
  // A row can name its own connector, which is the one a picker should browse.
  const rowConnectorId =
    typeof entry?.v2ConnectorId === "string"
      ? entry.v2ConnectorId
      : typeof entry?.connectorId === "string" && entry.connectorId
        ? entry.connectorId
        : undefined;

  const save = async (): Promise<void> => {
    setStatus("saving");
    setError(null);
    try {
      if (entryId) {
        await client.configs.entries.update(configId, entryId, {
          values,
          ...(entityId ? { entityId } : {}),
        });
      } else {
        // Write back into the one configuration slot and save the config.
        const raw = config?.config as Record<string, unknown> | undefined;
        if (!raw) throw new Error("Configuration is still loading");
        const next = structuredClone(raw);
        const slot = soleConfiguration(next, entityId);
        if (!slot) throw new Error("This config has no configuration to edit");
        slot.value = [{ ...(slot.value?.[0] ?? {}), ...values }];
        await client.configs.update(configId, next);
      }
      setStatus("saved");
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus("idle");
    }
  };

  if (entryId ? entryLoading : !config) {
    return <p style={{ ...muted, padding: "8px 12px" }}>Loading configuration…</p>;
  }

  return (
    <div style={{ border: "1px solid #eee", borderTop: "none", borderRadius: "0 0 8px 8px", padding: 12, background: "#fafafa" }}>
      <div style={{ ...muted, fontSize: 11, marginBottom: 10 }}>
        {entryId ? (
          <>
            Editing row <code>{entryId}</code> — saved on its own, not with the
            rest of the config.
          </>
        ) : (
          <>This integration has one configuration. Saving writes it directly.</>
        )}
      </div>

      {fields.length === 0 && (
        <p style={muted}>This row's entity declares no editable fields.</p>
      )}

      {fields.map((f) => {
        const value = values[f.key];
        const onChange = (next: unknown): void =>
          setValues((v) => ({ ...v, [f.key]: next }));

        // A picker field is not a list fastn can enumerate — the provider's own
        // file browser answers it. Checked before the dynamic case, and before
        // the text fallback: rendering an array field as a text input would
        // write a string over the array on the next save.
        if (f.optionsSource?.mode === "picker" && isCustomSelector(f.optionsSource.customSelector)) {
          return (
            <PickerField
              key={f.fieldId}
              label={f.label}
              selector={f.optionsSource.customSelector}
              connectorId={rowConnectorId ?? connectorId}
              fileTypes={f.optionsSource.fileTypes}
              value={toFileList(value)}
              onChange={onChange}
            />
          );
        }

        if (f.optionsSource?.mode === "dynamic" && (f.type === "array" || f.category === "enum_choice")) {
          return (
            <DynamicSelect
              key={f.fieldId}
              configId={configId}
              fieldId={f.fieldId}
              label={f.label}
              pagination={f.optionsSource?.pagination}
              value={toValueList(value)}
              onChange={onChange}
            />
          );
        }

        // Anything else array-shaped has no control here yet. Render it
        // read-only rather than as a text box, which would flatten the array.
        if (f.type === "array") {
          return (
            <div key={f.fieldId} style={{ marginBottom: 12 }}>
              <span style={{ display: "block", fontSize: 13, marginBottom: 4 }}>{f.label}</span>
              <div style={{ ...muted, fontSize: 12, fontFamily: "ui-monospace, monospace" }}>
                {JSON.stringify(value ?? [])}
              </div>
              <span style={{ ...muted, fontSize: 11 }}>
                No control for this field type yet — shown read-only so saving cannot flatten it.
              </span>
            </div>
          );
        }

        return (
          <label key={f.fieldId} style={{ display: "block", marginBottom: 12 }}>
            <span style={{ display: "block", fontSize: 13, marginBottom: 4 }}>{f.label}</span>
            <input
              value={value === undefined || value === null ? "" : String(value)}
              onChange={(e) => onChange(e.target.value)}
              style={input}
            />
          </label>
        );
      })}

      {error && (
        <div style={{ marginBottom: 10, padding: 8, background: "#fff5f5", border: "1px solid #f5c2c7", borderRadius: 6, fontSize: 12 }}>
          {error}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button disabled={status === "saving"} onClick={() => void save()} style={btn("#111", "#fff")}>
          {status === "saving" ? "Saving…" : entryId ? "Save row" : "Save configuration"}
        </button>
        {status === "saved" && <span style={{ ...muted, fontSize: 12 }}>Saved.</span>}
      </div>
    </div>
  );
}

/**
 * Picked files as stored on the row: `{label, value}` pairs, the shape v1 wrote
 * and the shape the picker returns once `metadata` is dropped.
 */
function toFileList(value: unknown): Array<{ value: string; label: string }> {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => {
      if (typeof v === "string") return { value: v, label: v };
      if (v && typeof v === "object") {
        const o = v as { value?: unknown; label?: unknown };
        if (typeof o.value === "string") {
          return { value: o.value, label: typeof o.label === "string" ? o.label : o.value };
        }
      }
      return null;
    })
    .filter((v): v is { value: string; label: string } => v !== null);
}

/**
 * A stored multi-select value, as a list of option values.
 *
 * Rows in the wild hold both shapes: `["C06…"]` and `[{label,value}]`. v1 wrote
 * the object form, so a config that predates this reads back as objects and
 * would otherwise match nothing in the option list.
 */
function toValueList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => (v && typeof v === "object" ? (v as { value?: unknown }).value : v))
    .filter((v): v is string => typeof v === "string");
}

/** The field declarations for the entity holding these rows. */
function collectFields(
  config: Record<string, unknown> | undefined,
  entityId?: string,
): FieldSpec[] {
  const entities = (config?.entities as Array<Record<string, unknown>> | undefined) ?? [];
  const entity =
    entities.find((e, i) => (entityId ? String(e.id ?? i) === entityId : isList(e))) ??
    entities.find(isList);
  const cfg = entity?.configuration as Record<string, unknown> | undefined;
  const item = cfg?.item as Record<string, unknown> | undefined;
  const raw = (item?.fields ?? cfg?.fields) as Array<Record<string, unknown>> | undefined;
  if (!raw) return [];

  const out: FieldSpec[] = [];
  for (const f of raw) {
    const key = String(f.key ?? "");
    if (!key || INTERNAL_KEYS.has(key)) continue;
    out.push({
      fieldId: String(f.id ?? key),
      key,
      // Real configs carry label:"" and let the renderer derive it, so `??`
      // alone would render a blank control.
      label: String(f.label || titleCase(key)),
      type: String(f.type || "text"),
      category: String(f.category ?? ""),
      optionsSource: f.optionsSource as FieldSpec["optionsSource"],
    });
  }
  return out;
}

/** The entity's configuration object, for the single-config write path. */
function soleConfiguration(
  config: Record<string, unknown> | undefined,
  entityId?: string,
): { value?: Array<Record<string, unknown>> } | undefined {
  const entities = (config?.entities as Array<Record<string, unknown>> | undefined) ?? [];
  const entity =
    entities.find((e, i) => (entityId ? String(e.id ?? i) === entityId : isList(e))) ??
    entities.find(isList) ??
    entities[0];
  return entity?.configuration as { value?: Array<Record<string, unknown>> } | undefined;
}

function isList(entity: Record<string, unknown>): boolean {
  const cfg = entity.configuration as Record<string, unknown> | undefined;
  return cfg?.type === "array" || Array.isArray(cfg?.value);
}

function titleCase(key: string): string {
  return key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
}
