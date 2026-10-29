/**
 * A multi-select whose options come from a workflow, not a static list.
 *
 * This is the richest thing in the SDK and the reason `useConfigFieldOptions`
 * exists. When a config field declares `optionsSource.mode: "dynamic"`, fastn
 * runs that field's workflow server-side **using this customer's connection** —
 * so the Slack channels listed here are the customer's real channels, fetched
 * with their token, and this app never sees a Slack credential.
 *
 * Three behaviours worth noting, all handled by the hook:
 *
 * - **Cursor paging.** This field declares `pagination: "CURSOR"`, so "Load
 *   more" advances on the previous page's `endCursor`. Sending an offset to a
 *   cursor flow silently repeats page one forever.
 * - **Server-side search.** The field declares `searchable: true`, so typing
 *   sends `query` to the workflow rather than filtering the page in the browser.
 *   The hook debounces it and reports `searchable` so you know which you got.
 * - **Dependencies.** `dependsOn` re-keys the query when a sibling field
 *   changes; it never disables the control.
 */

import { useConfigFieldOptions } from "@fastn-ai/embed/headless/react";
import { btn, muted } from "./styles";

export function DynamicSelect({
  configId,
  fieldId,
  label,
  value,
  pagination,
  onChange,
}: {
  configId: string | undefined;
  fieldId: string;
  label: string;
  value: string[];
  pagination?: "NONE" | "OFFSET" | "CURSOR";
  onChange: (next: string[]) => void;
}): React.ReactElement {
  const {
    options,
    isLoading,
    isFetchingMore,
    hasNextPage,
    searchable,
    error,
    query,
    search,
    loadMore,
    refresh,
  } = useConfigFieldOptions(configId, fieldId, { pagination }, { enabled: !!configId });

  // When the server does not filter, filter what we have — otherwise typing
  // would appear to do nothing.
  const shown = searchable
    ? options
    : options.filter((o) => o.label.toLowerCase().includes(query.toLowerCase()));

  const toggle = (v: string): void =>
    onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 4 }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>{label}</span>
        <span style={{ ...muted, fontSize: 11 }}>
          {value.length > 0 ? `${value.length} selected` : "none selected"}
          {searchable ? " · server search" : " · local filter"}
          {pagination === "CURSOR" ? " · cursor paged" : ""}
        </span>
        <button
          onClick={() => void refresh()}
          style={{ ...btn("#fff", "#666"), padding: "2px 8px", fontSize: 11, marginLeft: "auto" }}
        >
          Refresh
        </button>
      </div>

      <input
        value={query}
        onChange={(e) => search(e.target.value)}
        placeholder="Search…"
        style={{
          width: "100%",
          padding: 6,
          border: "1px solid #ddd",
          borderRadius: 6,
          fontSize: 13,
          marginBottom: 6,
          boxSizing: "border-box",
        }}
      />

      {error && (
        <div style={{ fontSize: 12, color: "#b3261e", marginBottom: 6 }}>
          {error.message}
          <button onClick={() => void refresh()} style={{ ...btn("#fff", "#b3261e"), padding: "2px 8px", fontSize: 11, marginLeft: 8 }}>
            Retry
          </button>
        </div>
      )}

      <div style={{ maxHeight: 160, overflowY: "auto", border: "1px solid #eee", borderRadius: 6 }}>
        {isLoading && <div style={{ ...muted, padding: 8, fontSize: 12 }}>Loading options…</div>}
        {!isLoading && shown.length === 0 && !error && (
          <div style={{ ...muted, padding: 8, fontSize: 12 }}>
            {query ? `Nothing matches “${query}”.` : "No options. Connect the app first."}
          </div>
        )}
        {shown.map((o) => (
          <label
            key={o.value}
            style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 8px", fontSize: 13, cursor: "pointer" }}
          >
            <input type="checkbox" checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
            <span>{o.label}</span>
            <span style={{ ...muted, fontSize: 11, marginLeft: "auto" }}>{o.value}</span>
          </label>
        ))}
      </div>

      {hasNextPage && (
        <button
          disabled={isFetchingMore}
          onClick={() => void loadMore()}
          style={{ ...btn("#fff", "#111"), marginTop: 6, fontSize: 12, width: "100%" }}
        >
          {isFetchingMore ? "Loading…" : "Load more"}
        </button>
      )}
    </div>
  );
}
