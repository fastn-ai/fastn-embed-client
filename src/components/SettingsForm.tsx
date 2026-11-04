/**
 * Where the viewer points the demo at a workspace and a customer.
 *
 * Saving mints a token first, so a wrong key, a tenant that does not exist or a
 * key without the right permissions is reported here with fastn's own hint,
 * instead of as a screen of empty lists afterwards.
 */

import { useState } from "react";
import { fastnOrigin } from "../fastn-url";
import { type DemoSettings, pointProxyAt } from "../settings";
import { requestToken } from "../token";
import { btn, input, muted } from "./styles";

interface Props {
  initial: DemoSettings;
  onSave: (settings: DemoSettings) => void;
  onCancel?: () => void;
}

export function SettingsForm({ initial, onSave, onCancel }: Props): React.ReactElement {
  const [form, setForm] = useState<DemoSettings>(initial);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof DemoSettings>(key: K, value: DemoSettings[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const origin = fastnOrigin(form.fastnUrl);
  const ready = Boolean(origin && form.apiKey.trim() && form.tenantId.trim());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!origin) return;
    const settings: DemoSettings = {
      ...form,
      fastnUrl: origin,
      apiKey: form.apiKey.trim(),
      tenantId: form.tenantId.trim(),
      tenantName: form.tenantName.trim(),
      userId: form.userId.trim(),
      entryId: form.entryId.trim(),
    };
    setChecking(true);
    setError(null);
    try {
      await requestToken(settings);
      pointProxyAt(settings.fastnUrl);
      onSave(settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setChecking(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ maxWidth: 520 }}>
      <Field
        label="API key"
        hint="From Settings → API keys in the fastn dashboard, made with the Embed backend template. The key decides which org this demo acts in."
        required
      >
        <input
          type="password"
          autoComplete="off"
          value={form.apiKey}
          onChange={(e) => set("apiKey", e.target.value)}
          placeholder="fsk_…"
          style={input}
        />
      </Field>

      <Field label="Tenant ID" hint="The customer to act for: their fastn id, or your own reference for them." required>
        <input
          value={form.tenantId}
          onChange={(e) => set("tenantId", e.target.value)}
          placeholder="cust_123"
          style={input}
        />
      </Field>

      <Field label="Tenant name" hint="Optional. When set, a tenant that does not exist yet is created with this name.">
        <input
          value={form.tenantName}
          onChange={(e) => set("tenantName", e.target.value)}
          placeholder="Acme Inc."
          style={input}
        />
      </Field>

      <Field label="User ID" hint="Optional. Stamped onto every connection made in this session.">
        <input
          value={form.userId}
          onChange={(e) => set("userId", e.target.value)}
          style={input}
        />
      </Field>

      <Field label="Configuration row ID" hint="Optional. Opens this row of an integration's configuration straight away.">
        <input
          value={form.entryId}
          onChange={(e) => set("entryId", e.target.value)}
          style={input}
        />
      </Field>

      <Field label="fastn API" hint="The deployment the key belongs to.">
        <input
          value={form.fastnUrl}
          onChange={(e) => set("fastnUrl", e.target.value)}
          style={input}
        />
        {!origin && form.fastnUrl.trim() && (
          <span style={{ ...muted, color: "#b3261e", display: "block", marginTop: 4 }}>
            Use an https URL on a fastn domain, such as https://api.fastn.dev.
          </span>
        )}
      </Field>

      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, margin: "4px 0 16px" }}>
        <input
          type="checkbox"
          checked={form.remember}
          onChange={(e) => set("remember", e.target.checked)}
        />
        Remember on this browser (otherwise cleared when the tab closes)
      </label>

      {error && (
        <div
          style={{ marginBottom: 16, padding: 10, background: "#fff5f5", border: "1px solid #f5c2c7", borderRadius: 8, fontSize: 13, whiteSpace: "pre-line" }}
        >
          <strong>Could not start a session.</strong> {error}
        </div>
      )}

      <div style={{ display: "flex", gap: 8 }}>
        <button type="submit" disabled={!ready || checking} style={btn("#111", "#fff")}>
          {checking ? "Checking…" : "Open demo"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} style={btn("#fff", "#111")}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint: string;
  required?: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <label style={{ display: "block", marginBottom: 14 }}>
      <span style={{ display: "block", fontSize: 13, marginBottom: 4 }}>
        {label}
        {required && <span style={{ color: "#b3261e" }}> *</span>}
      </span>
      {children}
      <span style={{ ...muted, display: "block", marginTop: 4, fontSize: 12 }}>{hint}</span>
    </label>
  );
}
