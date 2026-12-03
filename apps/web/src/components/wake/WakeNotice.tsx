"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { WAKE_BUDGET_MS, slowSince, subscribeSlow } from "@/lib/wake";

/** Since when the server has been slow to answer, or null. */
export function useSlowSince(): number | null {
  return useSyncExternalStore(subscribeSlow, slowSince, () => null);
}

/** The "waking up" message with the time waited and a progress bar. */
export function WakeNotice({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const waited = Math.max(0, now - since);
  // Never "done" before the answer is there.
  const percent = Math.min(95, Math.round((waited / WAKE_BUDGET_MS) * 100));

  return (
    <div
      role="status"
      className="rounded-card border border-indigo/40 bg-elevated px-4 py-3 text-ui-sm text-text shadow-xl"
    >
      <strong className="block text-ui-base">
        Waking up the server, this takes up to a minute…
      </strong>
      <span className="text-text-muted">
        The free hosting sleeps when idle. Nothing to do: this continues by itself (
        {Math.floor(waited / 1000)} s).
      </span>
      <div
        role="progressbar"
        aria-label="Waking up the server"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-hover"
      >
        <div className="h-full rounded-full bg-indigo" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/**
 * The same notice for every page, over the content, whenever any request is slow. The sign-in
 * page shows its own inside the form, so it is left out there.
 */
export function GlobalWakeNotice() {
  const since = useSlowSince();
  const pathname = usePathname();
  if (since === null || pathname === "/login") return null;
  return (
    <div className="fixed top-16 left-1/2 z-50 w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2">
      <WakeNotice since={since} />
    </div>
  );
}
