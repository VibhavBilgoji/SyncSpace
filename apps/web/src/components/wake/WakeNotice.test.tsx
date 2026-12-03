import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SLOW_MS, slowSince, trackRequest } from "@/lib/wake";
import { GlobalWakeNotice } from "./WakeNotice";

const nav = vi.hoisted(() => ({ pathname: "/w" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

beforeEach(() => {
  vi.useFakeTimers();
  nav.pathname = "/w";
});
afterEach(() => vi.useRealTimers());

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("GlobalWakeNotice", () => {
  it("appears only once a request has been waiting a while, and goes when it is answered", () => {
    render(<GlobalWakeNotice />);
    let done!: () => void;
    act(() => {
      done = trackRequest();
    });
    wait(SLOW_MS - 1);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    wait(1);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Waking up the server, this takes up to a minute",
    );
    act(() => done());
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("counts the seconds and moves the bar, without ever claiming to be done", () => {
    render(<GlobalWakeNotice />);
    let done!: () => void;
    act(() => {
      done = trackRequest();
    });
    wait(12_000);
    expect(screen.getByRole("status")).toHaveTextContent("(12 s)");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "20");
    wait(200_000);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "95");
    act(() => done());
  });

  it("says nothing about quick requests, and times from the oldest slow one", () => {
    render(<GlobalWakeNotice />);
    act(() => trackRequest()());
    wait(SLOW_MS * 2);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    const started = Date.now();
    let first!: () => void;
    let second!: () => void;
    act(() => {
      first = trackRequest();
    });
    wait(1000);
    act(() => {
      second = trackRequest();
    });
    wait(SLOW_MS);
    expect(slowSince()).toBe(started);
    act(() => first());
    expect(slowSince()).toBe(started + 1000);
    act(() => second());
    expect(slowSince()).toBeNull();
  });

  it("stays out of the way on the sign-in page, which shows its own", () => {
    nav.pathname = "/login";
    render(<GlobalWakeNotice />);
    let done!: () => void;
    act(() => {
      done = trackRequest();
    });
    wait(SLOW_MS);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    act(() => done());
  });
});
