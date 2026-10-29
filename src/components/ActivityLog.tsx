/**
 * Lifecycle events, shown as they arrive.
 *
 * Worth demoing because it is the one thing that works differently from the
 * hosted hub. The hub watches its own query cache, so its UI cannot disagree
 * with what happened. Here, the client tells you — and reacting to these is how
 * you keep your own state fresh without polling.
 */

import { useCallback, useState } from "react";
import { useFastnEvents } from "@fastn-ai/embed/headless/react";

export interface LogEntry {
  at: string;
  event: string;
  detail: string;
}

export function useActivityLog(): {
  entries: LogEntry[];
  record: (event: string, payload: unknown) => void;
} {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const record = useCallback((event: string, payload: unknown) => {
    setEntries((prev) =>
      [
        {
          at: new Date().toLocaleTimeString(),
          event,
          detail: payload ? JSON.stringify(payload) : "",
        },
        ...prev,
      ].slice(0, 20),
    );
  }, []);
  return { entries, record };
}

/**
 * Subscribes on mount. A component rather than a prop on the provider, because
 * the hook needs the provider above it.
 */
export function ActivityRecorder({
  onEvent,
}: {
  onEvent: (event: string, payload: unknown) => void;
}): null {
  useFastnEvents(onEvent);
  return null;
}

export function ActivityLog({ entries }: { entries: LogEntry[] }): React.ReactElement | null {
  if (entries.length === 0) return null;
  return (
    <section style={{ marginTop: 32 }}>
      <h2 style={{ fontSize: 13, textTransform: "uppercase", color: "#888", letterSpacing: 0.5 }}>
        Events
      </h2>
      <ul style={{ listStyle: "none", padding: 0, margin: 0, fontSize: 13, fontFamily: "ui-monospace, monospace" }}>
        {entries.map((e, i) => (
          <li key={i} style={{ padding: "4px 0", borderBottom: "1px solid #f0f0f0", color: "#444" }}>
            <span style={{ color: "#999" }}>{e.at}</span>{" "}
            <strong>{e.event}</strong>{" "}
            <span style={{ color: "#666" }}>{e.detail}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
