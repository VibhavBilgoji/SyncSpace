"use client";

import { useSyncExternalStore } from "react";

/** Below this width the sidebar becomes a drawer (two browser windows side by side). */
export const NARROW_QUERY = "(max-width: 1099px)";

function subscribe(listener: () => void) {
  const media = window.matchMedia?.(NARROW_QUERY);
  media?.addEventListener("change", listener);
  return () => media?.removeEventListener("change", listener);
}

export function useNarrow(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(NARROW_QUERY).matches ?? false,
    () => false,
  );
}
