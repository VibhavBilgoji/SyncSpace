import { cn } from "@/lib/cn";

export type ConnectionState = "connected" | "reconnecting" | "connecting" | "disconnected";

const label: Record<ConnectionState, string> = {
  connected: "Connected (WebSocket)",
  reconnecting: "Reconnecting...",
  connecting: "Connecting...",
  disconnected: "Disconnected",
};

/** In the header of a narrow window there is only room for a word. */
const short: Record<ConnectionState, string> = {
  connected: "Live",
  reconnecting: "Reconnecting...",
  connecting: "Connecting...",
  disconnected: "Offline",
};

const dot: Record<ConnectionState, string> = {
  connected: "bg-success",
  reconnecting: "bg-warning",
  connecting: "bg-text-faint",
  disconnected: "bg-danger",
};

/** The state of the open socket (`useConnectionState`). Shown only on pages that have one. */
export function ConnectionPill({
  state = "connecting",
  latencyMs,
  compact = false,
}: {
  state?: ConnectionState;
  latencyMs?: number;
  compact?: boolean;
}) {
  return (
    <div
      role="status"
      data-state={state}
      title={label[state]}
      className="flex shrink-0 items-center gap-2 rounded-control border border-border px-2 py-1 text-ui-sm text-text-muted"
    >
      <span aria-hidden="true" className={cn("size-2 rounded-full", dot[state])} />
      <span>
        {compact ? short[state] : label[state]}
        {state === "connected" && latencyMs !== undefined ? ` ${latencyMs}ms` : ""}
      </span>
    </div>
  );
}
