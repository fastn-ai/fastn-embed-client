/**
 * Inline styles, shared by the demo's components.
 *
 * Deliberately not a CSS framework. The point of the example is that fastn
 * imposes no styling, so anything that looked like a design system here would
 * blur the line between "what the SDK gives you" and "what we chose".
 */

export const btn = (bg: string, fg: string): React.CSSProperties => ({
  padding: "6px 14px",
  borderRadius: 6,
  border: "1px solid #ddd",
  background: bg,
  color: fg,
  cursor: "pointer",
  fontSize: 13,
  whiteSpace: "nowrap",
});

export const overlay: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(0,0,0,0.35)",
  display: "grid",
  placeItems: "center",
  padding: 24,
  zIndex: 10,
};

export const panel: React.CSSProperties = {
  background: "#fff",
  padding: 24,
  borderRadius: 10,
  width: 620,
  maxWidth: "100%",
  maxHeight: "85vh",
  overflowY: "auto",
  fontFamily: "system-ui, sans-serif",
};

export const dialog: React.CSSProperties = { ...panel, width: 420 };

export const row: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: 10,
  border: "1px solid #e5e5e5",
  borderRadius: 8,
};

export const muted: React.CSSProperties = { color: "#888", fontSize: 13 };

export const input: React.CSSProperties = {
  width: "100%",
  padding: 8,
  border: "1px solid #ddd",
  borderRadius: 6,
  fontSize: 14,
  boxSizing: "border-box",
};
