/**
 * "Is the server taking unusually long?" The free API host sleeps when idle and needs up to a
 * minute to wake. Every request registers here; once one has been waiting (or retrying) for
 * [`SLOW_MS`], the interface says that the server is waking up instead of looking frozen.
 */

/** A request that has not finished after this long is worth telling the person about. */
export const SLOW_MS = 4000;
/** What a wake-up usually takes at most; the progress bar is drawn against it. */
export const WAKE_BUDGET_MS = 60_000;

const slow = new Map<number, number>();
const listeners = new Set<() => void>();
let nextId = 0;
let snapshot: number | null = null;

function publish() {
  const next = slow.size === 0 ? null : Math.min(...slow.values());
  if (next === snapshot) return;
  snapshot = next;
  for (const listener of listeners) listener();
}

/** Call when a request starts; call the returned function when it is over, however it ended. */
export function trackRequest(): () => void {
  const id = (nextId += 1);
  const started = Date.now();
  const timer = setTimeout(() => {
    slow.set(id, started);
    publish();
  }, SLOW_MS);
  return () => {
    clearTimeout(timer);
    if (slow.delete(id)) publish();
  };
}

/** When the oldest slow request started, or null when nothing is slow. */
export function slowSince(): number | null {
  return snapshot;
}

export function subscribeSlow(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
