"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ConnectionState } from "@/components/shell/ConnectionPill";

interface ConnectionValue {
  state: ConnectionState | null;
  report(state: ConnectionState | null): void;
}

const ConnectionContext = createContext<ConnectionValue | null>(null);

/** Holds the state of the open socket, if the page has one, so the pill can show it. */
export function ConnectionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ConnectionState | null>(null);
  const value = useMemo(() => ({ state, report: setState }), [state]);
  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>;
}

/** The state to show in the pill; null when the page has no socket: then there is no pill. */
export function useConnectionState(): ConnectionState | null {
  return useContext(ConnectionContext)?.state ?? null;
}

/**
 * Publishes the state of a socket while the calling component is mounted, and removes it when
 * it unmounts. Does nothing outside a provider.
 */
export function useReportConnection(state: ConnectionState): void {
  const report = useContext(ConnectionContext)?.report;
  useEffect(() => {
    report?.(state);
  }, [report, state]);
  useEffect(() => () => report?.(null), [report]);
}
