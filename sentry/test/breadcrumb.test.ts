import { captureReports, readReports } from "./report-payloads.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_OPTIONS } from "@/constants/index.js";
import breadcrumb from "@/core/breadcrumb.js";
import { handleError, handleHttp } from "@/core/handlers.js";
import { destroy, flush, init } from "@/index.js";
import { EventType, Status, type HttpData } from "@/types/index.js";
import { sentry } from "@/utils/index.js";

function httpData(timestamp: number): HttpData {
  return {
    id: `http-${timestamp}`,
    traceId: "trace-http",
    type: EventType.Fetch,
    name: "Fetch",
    timestamp,
    message: "",
    status: Status.OK,
    method: "GET",
    api: "/api/example",
    spanId: "span-http",
    elapsedTime: 12,
    statusCode: 200,
    serverTiming: [],
  };
}

function getReports(calls: readonly (readonly unknown[])[]) {
  return calls.flatMap((call) => readReports(call[1]));
}

describe("breadcrumb attachment", () => {
  afterEach(() => {
    destroy();
    breadcrumb.clear();
    vi.restoreAllMocks();
    sentry.setOptions(DEFAULT_OPTIONS);
  });

  it("attaches breadcrumbs to error reports, capped by maxBreadcrumbs", async () => {
    const sendBeacon = captureReports();
    init({
      dsn: "/api/log",
      cacheMaxLength: 1,
      maxBreadcrumbs: 2,
      enableClick: false,
      enableError: false,
      enableFetch: false,
      enableHashChange: false,
      enableHistory: false,
      enableHttpPerformance: true,
      enableUnhandledRejection: false,
      enableWhiteScreen: false,
      enableXhr: false,
    });
    await flush();
    sendBeacon.mockClear();

    handleHttp(httpData(1));
    handleHttp(httpData(2));
    handleHttp(httpData(3));
    await flush();

    const perfReports = getReports(sendBeacon.mock.calls).filter(
      (report) => report.type === EventType.Fetch,
    );
    expect(perfReports.length).toBeGreaterThan(0);
    for (const report of perfReports) {
      expect(report.breadcrumbs).toBeUndefined();
    }
    sendBeacon.mockClear();

    handleError({
      id: "err-1",
      traceId: "trace-err",
      type: EventType.Error,
      name: "Error",
      timestamp: 4,
      message: "",
      status: Status.Error,
      extra: new Error("boom"),
    });
    await flush();

    const errorReports = getReports(sendBeacon.mock.calls).filter(
      (report) => report.type === EventType.Error,
    );
    expect(errorReports.length).toBe(1);
    const crumbs = errorReports[0].breadcrumbs;
    expect(Array.isArray(crumbs)).toBe(true);
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
    expect((crumbs as unknown[]).length).toBe(2);
  });
});
