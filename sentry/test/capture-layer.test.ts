import { captureReports } from "./report-payloads.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { onScreenRecord } from "@/reporter/screen-record-trigger.js";
import { DEFAULT_OPTIONS } from "@/constants/index.js";
import { handleHttp, handleUnhandledRejection } from "@/core/handlers.js";
import { destroy, init } from "@/index.js";
import { EventType, Status, type HttpData } from "@/types/index.js";
import { getBaseData, sentry } from "@/utils/index.js";
import { findPayload, getPayloads } from "./report-payloads.js";

function createHttpData(
  statusCode: number,
  serverTiming: readonly string[] = [],
): HttpData {
  return {
    id: "http-event",
    traceId: "trace-http",
    type: EventType.Fetch,
    name: "Fetch",
    timestamp: 1,
    message: "",
    status: Status.OK,
    method: "GET",
    api: "/api/example",
    spanId: "span-http",
    elapsedTime: 12,
    statusCode,
    serverTiming,
  };
}

describe("capture layer parity", () => {
  afterEach(() => {
    destroy();
    vi.restoreAllMocks();
    sentry.setOptions(DEFAULT_OPTIONS);
  });

  it("only requests a recording for failed HTTP reports", () => {
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      enableHttpPerformance: true,
    });
    const listener = vi.fn();
    const cleanup = onScreenRecord(listener);
    try {
      handleHttp(createHttpData(200));
      expect(listener).not.toHaveBeenCalled();
      handleHttp(createHttpData(500));
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      cleanup();
    }
  });

  it("reports successful HTTP requests with the same network schema when enabled", async () => {
    const sendBeacon = captureReports();
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      cacheMaxLength: 1,
      enableHttpPerformance: true,
    });

    handleHttp(createHttpData(200, ['cache;desc="hit"']));
    await Promise.resolve();

    expect(sendBeacon).toHaveBeenCalledTimes(1);
    const payloads = sendBeacon.mock.calls.flatMap(getPayloads);
    const payload = findPayload(payloads, "Fetch");
    expect(payload).toMatchObject({
      type: EventType.Fetch,
      serverTiming: ['cache;desc="hit"'],
    });
  });

  it("captures console.error through the error channel", async () => {
    const sendBeacon = captureReports();
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    init({
      dsn: "/api/log",
      cacheMaxLength: 1,
      enableClick: false,
      enableFetch: false,
      enableHashChange: false,
      enableHistory: false,
      enableUnhandledRejection: false,
      enableWhiteScreen: false,
      enableXhr: false,
    });
    console.error(new Error("console boom"));
    await Promise.resolve();

    expect(consoleError).toHaveBeenCalled();
    expect(sendBeacon).toHaveBeenCalled();
  });

  it("dedupes history navigation to the same URL", async () => {
    const sendBeacon = captureReports();
    init({
      dsn: "/api/log",
      cacheMaxLength: 1,
      enableClick: false,
      enableError: false,
      enableFetch: false,
      enableHashChange: false,
      enableUnhandledRejection: false,
      enableWhiteScreen: false,
      enableXhr: false,
    });
    await Promise.resolve();

    const initialReports = sendBeacon.mock.calls.length;
    history.pushState({}, "", location.href);
    await Promise.resolve();

    expect(sendBeacon.mock.calls.length).toBe(initialReports);
  });

  it("reports the rejection reason instead of the event wrapper", async () => {
    const sendBeacon = captureReports();
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      cacheMaxLength: 1,
    });

    const rejectionEvent = new Event("unhandledrejection");
    Object.defineProperty(rejectionEvent, "reason", {
      value: new Error("rejection reason boom"),
    });
    handleUnhandledRejection({
      ...getBaseData(),
      type: EventType.UnhandledRejection,
      extra: rejectionEvent,
    });
    await vi.waitFor(() => {
      expect(sendBeacon).toHaveBeenCalled();
    });

    const payloads = sendBeacon.mock.calls.flatMap(getPayloads);
    const payload = findPayload(payloads, "Error");
    expect(payload).toMatchObject({
      type: EventType.UnhandledRejection,
      message: "rejection reason boom",
    });
  });

  it("resolves Request objects to their URL and method in fetch capture", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response("fail", { status: 500 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const sendBeacon = captureReports();

    init({
      dsn: "/api/log",
      cacheMaxLength: 1,
      enableClick: false,
      enableError: false,
      enableHashChange: false,
      enableHistory: false,
      enableUnhandledRejection: false,
      enableWhiteScreen: false,
      enableXhr: false,
    });
    sendBeacon.mockClear();

    await globalThis.fetch(
      new Request("http://localhost:3000/api/orders", { method: "PUT" }),
    );
    await vi.waitFor(() => {
      expect(sendBeacon).toHaveBeenCalled();
    });

    const payloads = sendBeacon.mock.calls.flatMap(getPayloads);
    const payload = findPayload(payloads, "Fetch");
    expect(payload).toMatchObject({
      type: EventType.Fetch,
      api: "http://localhost:3000/api/orders",
      method: "PUT",
      statusCode: 500,
    });
  });
});
