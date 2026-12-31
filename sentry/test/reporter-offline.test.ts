import { captureReports, offlineKey } from "./report-payloads.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_OPTIONS } from "@/constants/index.js";
import { DataReporter, resetReporter } from "@/reporter/index.js";
import { EventType, Status, type ReportPayloadAll } from "@/types/index.js";
import { sentry } from "@/utils/index.js";

function createPayload(index: number): ReportPayloadAll {
  return {
    id: `payload-${index}`,
    traceId: "trace-payload",
    type: EventType.Custom,
    name: "CustomEvent",
    timestamp: index,
    message: "custom event",
    status: Status.OK,
    extra: { index },
  };
}

describe("DataReporter offline and retry behavior", () => {
  afterEach(() => {
    resetReporter();
    localStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: true,
    });
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      afterSend: undefined,
      beforeSendBatch: undefined,
      beforeSend: undefined,
    });
  });

  it("limits offline cache to maxQueueLength", async () => {
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      maxQueueLength: 1,
    });
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    });
    const reporter = new DataReporter();

    await reporter.send(createPayload(1), true);
    await reporter.send(createPayload(2), true);

    await vi.waitFor(() =>
      expect(localStorage.getItem(offlineKey())).not.toBeNull(),
    );
    const cache = localStorage.getItem(offlineKey());
    expect(cache).not.toBeNull();
    expect(cache).toContain("payload-2");
    expect(cache).not.toContain("payload-1");
  });

  it("removes invalid offline cache when it is loaded at startup", () => {
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn: "/api/log" });
    localStorage.setItem(offlineKey(), "{invalid");

    new DataReporter();

    expect(localStorage.getItem(offlineKey())).toBeNull();
  });

  it("does not duplicate offline events after the network recovers", async () => {
    const sendBeacon = captureReports();
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn: "/api/log" });
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    });
    const reporter = new DataReporter();

    await reporter.send(createPayload(1), true);
    await vi.waitFor(() =>
      expect(localStorage.getItem(offlineKey())).toContain("payload-1"),
    );

    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: true,
    });
    globalThis.dispatchEvent(new Event("online"));
    await vi.waitFor(() => {
      expect(sendBeacon).toHaveBeenCalled();
    });

    const bodies = sendBeacon.mock.calls
      .map((call) => String(call[1]))
      .filter((body) => body.includes("payload-1"));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]?.split("payload-1")).toHaveLength(2);
    expect(localStorage.getItem(offlineKey())).toBeNull();
  });

  it("uses configured retry interval for retrying delivery", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(1);
    const fetch = vi.fn(() =>
      Promise.resolve(new Response(null, { status: 500 })),
    );
    vi.stubGlobal("fetch", fetch);
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      retryIntervalMilliseconds: 50,
    });

    const reporter = new DataReporter();
    await reporter.send(createPayload(1), true);
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(50);

    expect(fetch).toHaveBeenCalledWith(
      "/api/log",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("backs off exponentially between delivery attempts", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(1);
    const fetch = vi.fn<[RequestInfo | URL, RequestInit?], Promise<Response>>(
      () => Promise.resolve(new Response(null, { status: 500 })),
    );
    vi.stubGlobal("fetch", fetch);
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn: "/api/log" });

    const reporter = new DataReporter();
    await reporter.send(createPayload(1), true);
    await Promise.resolve();

    const retries = () => fetch.mock.calls.length - 1;

    await vi.advanceTimersByTimeAsync(1000);
    expect(retries()).toBe(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(retries()).toBe(2);
    await vi.advanceTimersByTimeAsync(4000 + 8000 + 16000 + 32000);
    expect(retries()).toBe(6);
    await vi.advanceTimersByTimeAsync(60000);
    expect(retries()).toBe(7);
    await vi.advanceTimersByTimeAsync(60000);
    expect(retries()).toBe(8);
  });

  it("rounds fractional backoff up so the retry timer cannot fire early", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.001);
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn: "/api/log" });
    const reporter = new DataReporter();
    try {
      await reporter.send(createPayload(1), true);
      await vi.advanceTimersByTimeAsync(750);
      expect(fetch).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetch).toHaveBeenCalledTimes(2);
    } finally {
      reporter.dispose();
    }
  });

  it("does not retry when an in-flight request finishes after dispose", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(1);
    let finishProbe = () => {};
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finishProbe = () => resolve(new Response(null, { status: 500 }));
          }),
      );
    vi.stubGlobal("fetch", fetch);
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn: "/api/log" });
    const reporter = new DataReporter();
    await reporter.send(createPayload(1), true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetch).toHaveBeenCalledTimes(2);
    reporter.dispose();
    finishProbe();
    await vi.advanceTimersByTimeAsync(60000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
