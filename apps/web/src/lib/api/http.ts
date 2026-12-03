import { trackRequest } from "@/lib/wake";
import { ApiError } from "./errors";

const BASE = "/api/v1";

/**
 * The free API host sleeps when idle and takes up to a minute to wake; the first requests then
 * end in a network error or a 502, 503 or 504 from the proxy. Reading is safe to repeat, so a
 * GET tries again by itself; nothing that changes data is ever repeated.
 */
export const WAKE_ATTEMPTS = 8;
export const WAKE_WAIT_MS = 6000;

export function isServerNotAnswering(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === "NETWORK" ||
      error.status === 502 ||
      error.status === 503 ||
      error.status === 504)
  );
}

/**
 * JSON request through the Next.js rewrite, so the session cookie is first-party.
 * Throws `ApiError` for every non-2xx answer; returns undefined for 204.
 */
export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const done = trackRequest();
  try {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await once<T>(method, path, body);
      } catch (error) {
        if (method !== "GET" || attempt >= WAKE_ATTEMPTS || !isServerNotAnswering(error)) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, WAKE_WAIT_MS));
      }
    }
  } finally {
    done();
  }
}

async function once<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Could not reach the server");
  }

  if (response.status === 204) return undefined as T;

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // A body that is not JSON is handled below.
  }

  if (!response.ok) {
    const error = (payload as { error?: Record<string, unknown> } | null)?.error;
    const details = error?.details;
    throw new ApiError(
      response.status,
      typeof error?.code === "string" ? error.code : "UNKNOWN",
      typeof error?.message === "string" ? error.message : `Request failed (${response.status})`,
      details && typeof details === "object" ? (details as Record<string, string>) : {},
    );
  }
  return payload as T;
}
