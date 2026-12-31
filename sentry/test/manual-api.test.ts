import { encodeReportBatch } from "@/protocol.js";
import { runBeforeReportHook } from "@/reporter/report-data.js";
import { captureReports, offlineKey } from "./report-payloads.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_OPTIONS } from "@/constants/index.js";
import {
  afterSend,
  beforeSend,
  beforeSendBatch,
  destroy,
  flush,
  flushOfflineCache,
  getIdentity,
  setUserId,
  traceCustomEvent,
  traceError,
  tracePageView,
  tracePerformance,
} from "@/index.js";
import { EventType } from "@/types/index.js";
import { getBaseData, sentry } from "@/utils/index.js";

describe("manual public APIs", () => {
  afterEach(() => {
    destroy();
    localStorage.clear();
    vi.restoreAllMocks();
    sentry.setOptions(DEFAULT_OPTIONS);
  });

  it("exposes current user id through identity", () => {
    setUserId("user-1");

    expect(getIdentity()).toMatchObject({ userId: "user-1" });
  });

  it("reports manual custom, page view, and performance events", async () => {
    const sendBeacon = captureReports();
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      cacheMaxLength: 1,
    });

    traceCustomEvent({ name: "custom", message: "custom message" });
    tracePageView({ name: "pv", message: "/home" });
    tracePerformance({ name: "api", message: "/api", value: 100 });

    await flush();
    expect(sendBeacon).toHaveBeenCalledTimes(3);
  });

  it("registers runtime report hooks", async () => {
    const afterSendHook = vi.fn();
    const sendBeacon = captureReports();
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      cacheMaxLength: 1,
    });

    beforeSend((data) => ({ ...data, name: "renamed" }));
    beforeSendBatch((events) => events.slice(0, 1));
    afterSend(afterSendHook);
    traceCustomEvent({ name: "custom", message: "custom message" });

    await flush();
    expect(sendBeacon.mock.calls[0]?.[1]).toContain("renamed");
    expect(afterSendHook).toHaveBeenCalledTimes(1);
  });

  it("flushes stored offline reports through flushOfflineCache", async () => {
    const sendBeacon = captureReports();
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn: "/api/log" });
    const report = await runBeforeReportHook({
      ...getBaseData(),
      type: EventType.Custom,
      name: "offline",
      message: "offline",
      extra: {},
    });
    if (!report) throw new Error("Expected an offline report");
    localStorage.setItem(offlineKey(), encodeReportBatch([report]));

    await flushOfflineCache();

    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(offlineKey())).toBeNull();
  });

  it("flush includes code errors still in the debounce buffer", async () => {
    const sendBeacon = captureReports();
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn: "/api/log" });
    traceError(new ErrorEvent("error", { message: "buffered-code-error" }));
    expect(sendBeacon).not.toHaveBeenCalled();
    await flush();
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(sendBeacon.mock.calls[0]?.[1]).toContain("buffered-code-error");
  });
});
