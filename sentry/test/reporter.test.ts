import { captureReports } from "./report-payloads.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DataReporter } from "@/reporter/index.js";
import { DEFAULT_OPTIONS } from "@/constants/index.js";
import { EventType, Status, type ReportPayloadAll } from "@/types/index.js";
import { sentry } from "@/utils/index.js";

function createPayload(): ReportPayloadAll {
  return {
    id: "payload-id",
    traceId: "trace-payload",
    type: EventType.Custom,
    name: "CustomEvent",
    timestamp: 1,
    message: "custom event",
    status: Status.OK,
    extra: { source: "test" },
  };
}

describe("DataReporter", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      afterSend: undefined,
      beforeSendBatch: undefined,
      beforeSend: undefined,
    });
  });

  it("flushes immediately through fetch when payload is below size limit", async () => {
    const dsn = "/api/log";
    const sendBeacon = captureReports();
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn, cacheMaxLength: 10 });

    const reporter = new DataReporter();
    await reporter.send(createPayload(), true);

    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(sendBeacon.mock.calls[0]?.[0]).toBe(dsn);
  });

  it("drops payloads by sample rate before transport selection", async () => {
    const sendBeacon = captureReports();
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      tracesSampleRate: 0,
    });

    const reporter = new DataReporter();
    await reporter.send(createPayload(), true);

    expect(sendBeacon).not.toHaveBeenCalled();
  });

  it("uses Beacon for the page-exit flush within the byte budget", async () => {
    const transport = captureReports();
    const beacon = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn: "/api/log" });
    const reporter = new DataReporter();
    await reporter.send(createPayload());
    reporter.flushOnPageHide();
    expect(beacon).toHaveBeenCalledTimes(1);
    expect(transport).not.toHaveBeenCalled();
    reporter.dispose();
  });

  it("falls back to keepalive fetch when a page-exit Beacon is rejected", async () => {
    const fetch = vi.fn(() =>
      Promise.resolve(new Response(null, { status: 204 })),
    );
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(false);
    vi.stubGlobal("fetch", fetch);
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn: "/api/log" });

    const reporter = new DataReporter();
    await reporter.send(createPayload());
    reporter.flushOnPageHide();
    await reporter.flush();

    expect(fetch).toHaveBeenCalledWith(
      "/api/log",
      expect.objectContaining({ method: "POST", keepalive: true }),
    );
    reporter.dispose();
  });

  it("drops data when beforeSend returns false", async () => {
    const sendBeacon = captureReports();
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      beforeSend: () => false,
    });

    const reporter = new DataReporter();
    await reporter.send(createPayload(), true);

    expect(sendBeacon).not.toHaveBeenCalled();
  });

  it("drops a batch when beforeSendBatch returns false", async () => {
    const sendBeacon = captureReports();
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      beforeSendBatch: () => false,
    });

    const reporter = new DataReporter();
    await reporter.send(createPayload(), true);

    expect(sendBeacon).not.toHaveBeenCalled();
  });

  it("calls afterSend with the final batch", async () => {
    const afterSend = vi.fn();
    captureReports();
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn: "/api/log", afterSend });

    const reporter = new DataReporter();
    await reporter.send(createPayload(), true);

    expect(afterSend).toHaveBeenCalledTimes(1);
    expect(afterSend.mock.calls[0]?.[0]).toHaveLength(1);
  });
});
