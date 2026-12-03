import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./errors";
import { SLOW_MS, slowSince } from "@/lib/wake";
import { WAKE_ATTEMPTS, WAKE_WAIT_MS, request } from "./http";

function stubFetch(response: Response | Error) {
  const fn = vi.fn(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("request", () => {
  it("sends JSON to /api/v1 with the first-party cookie and returns the body", async () => {
    const fetchMock = stubFetch(Response.json({ id: "1" }, { status: 201 }));
    const result = await request<{ id: string }>("POST", "/auth/login", { email: "a@b.co" });
    expect(result).toEqual({ id: "1" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/auth/login",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "a@b.co" }),
      }),
    );
  });

  it("sends no body or content type on a GET", async () => {
    const fetchMock = stubFetch(Response.json([]));
    await request("GET", "/workspaces");
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.body).toBeUndefined();
    expect(init.headers).toBeUndefined();
  });

  it("returns undefined for 204", async () => {
    stubFetch(new Response(null, { status: 204 }));
    await expect(request<void>("POST", "/auth/logout")).resolves.toBeUndefined();
  });

  it("turns the error envelope into an ApiError with details", async () => {
    stubFetch(
      Response.json(
        { error: { code: "VALIDATION", message: "bad", details: { email: "invalid" } } },
        { status: 422 },
      ),
    );
    const error = await request("POST", "/auth/register", {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      code: "VALIDATION",
      message: "bad",
      details: { email: "invalid" },
    });
  });

  it("copes with an error body that is not JSON", async () => {
    vi.useFakeTimers();
    stubFetch(new Response("<html>bad gateway</html>", { status: 502 }));
    const failed = expect(request("GET", "/workspaces")).rejects.toMatchObject({
      status: 502,
      code: "UNKNOWN",
      details: {},
    });
    await vi.advanceTimersByTimeAsync(WAKE_WAIT_MS * WAKE_ATTEMPTS);
    await failed;
  });

  it("reports an unreachable server as status 0", async () => {
    vi.useFakeTimers();
    stubFetch(new TypeError("failed to fetch"));
    const failed = expect(request("GET", "/workspaces")).rejects.toMatchObject({
      status: 0,
      code: "NETWORK",
    });
    await vi.advanceTimersByTimeAsync(WAKE_WAIT_MS * WAKE_ATTEMPTS);
    await failed;
  });
});

describe("a server that is waking up", () => {
  it("retries a GET until it answers, and says it is slow meanwhile", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(new Response("gateway", { status: 504 }))
      .mockResolvedValue(Response.json({ id: "1" }));
    vi.stubGlobal("fetch", fetchMock);
    const answer = request<{ id: string }>("GET", "/auth/me");
    await vi.advanceTimersByTimeAsync(SLOW_MS);
    expect(slowSince()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(WAKE_WAIT_MS * 2);
    await expect(answer).resolves.toEqual({ id: "1" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(slowSince()).toBeNull();
  });

  it("gives up after the last attempt", async () => {
    vi.useFakeTimers();
    const fetchMock = stubFetch(new TypeError("offline"));
    const failed = expect(request("GET", "/workspaces")).rejects.toMatchObject({ code: "NETWORK" });
    await vi.advanceTimersByTimeAsync(WAKE_WAIT_MS * WAKE_ATTEMPTS * 2);
    await failed;
    expect(fetchMock).toHaveBeenCalledTimes(WAKE_ATTEMPTS);
    expect(slowSince()).toBeNull();
  });

  it.each(["POST", "PATCH", "DELETE"])("never repeats a %s", async (method) => {
    const fetchMock = stubFetch(new TypeError("offline"));
    await expect(request(method, "/documents/x")).rejects.toMatchObject({ code: "NETWORK" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([400, 401, 403, 404, 409, 422, 429, 500])(
    "does not repeat a GET after a %s",
    async (status) => {
      const fetchMock = stubFetch(new Response("x", { status }));
      await expect(request("GET", "/workspaces")).rejects.toMatchObject({ status });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );
});
