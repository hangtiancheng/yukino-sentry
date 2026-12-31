import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_OPTIONS } from "@/constants/index.js";
import {
  decodeReportBatch,
  encodeReportBatch,
  REPORT_PROTOCOL_VERSION,
} from "@/protocol.js";
import { DataReporter } from "@/reporter/index.js";
import {
  BreadcrumbType,
  EventType,
  Status,
  type ReportData,
} from "@/types/index.js";
import { sentry } from "@/utils/index.js";
import { captureReports, readReports } from "./report-payloads.js";

const crumb = {
  type: EventType.Click,
  userAction: BreadcrumbType.Click,
  name: "checkout",
  message: "Checkout clicked",
  status: Status.OK,
  timestamp: 1,
};

function report(index: number): ReportData {
  return {
    id: `event-${index}`,
    type: EventType.Error,
    name: "TypeError",
    message: "TypeError",
    status: Status.Error,
    timestamp: index + 2,
    traceId: "shared-trace",
    deviceId: "shared-device",
    sessionId: "shared-session",
    projectId: "storefront",
    sdkVersion: "0.0.3",
    userId: "first-user",
    anonymousId: "unknown",
    visitorId: "unknown",
    url: "https://example.test/checkout",
    breadcrumbs: [crumb],
    payload: { extra: { step: index } },
  };
}

describe("report envelope", () => {
  it("shares context, identity, URL, trace, and breadcrumbs across events", () => {
    const reports = Array.from({ length: 20 }, (_, index) => report(index));
    reports[10] = {
      ...report(10),
      userId: "second-user",
      url: "https://example.test/orders",
    };
    const serialized = encodeReportBatch(reports);
    const wire = JSON.parse(serialized);
    expect(wire.version).toBe(REPORT_PROTOCOL_VERSION);
    expect(wire.sources).toHaveLength(1);
    expect(wire.identities).toHaveLength(2);
    expect(wire.pages).toHaveLength(2);
    expect(wire.traces).toEqual(["shared-trace"]);
    expect(wire.breadcrumbs).toEqual([crumb]);
    expect(wire.events[0]).toMatchObject({
      id: "event-0",
      data: { extra: { step: 0 } },
    });
    expect(wire.events[0]).not.toHaveProperty("message");
    expect(wire.events[0]).not.toHaveProperty("projectId");
    expect(wire.events[0].data).not.toHaveProperty("id");
    expect(decodeReportBatch(wire)).toEqual(
      reports.map((event) => ({ ...event, sampleRate: 1 })),
    );
    expect(serialized.length).toBeLessThan(
      JSON.stringify(reports).length * 0.5,
    );
  });

  it("retains repeated breadcrumbs in order with a single shared entry", () => {
    const wire = JSON.parse(
      encodeReportBatch([{ ...report(1), breadcrumbs: [crumb, crumb] }]),
    );
    expect(wire.breadcrumbs).toEqual([crumb]);
    expect(decodeReportBatch(wire)?.[0]?.breadcrumbs).toEqual([crumb, crumb]);
  });

  it("rejects unsupported versions, dangling references, and duplicated common fields", () => {
    const wire = JSON.parse(encodeReportBatch([report(0)]));
    expect(decodeReportBatch({ ...wire, version: 999 })).toBeNull();
    for (const field of ["source", "identity", "page", "trace"]) {
      expect(
        decodeReportBatch({
          ...wire,
          events: [{ ...wire.events[0], [field]: 99 }],
        }),
      ).toBeNull();
    }
    expect(
      decodeReportBatch({
        ...wire,
        events: [{ ...wire.events[0], breadcrumbs: [99] }],
      }),
    ).toBeNull();
    expect(
      decodeReportBatch({
        ...wire,
        events: [{ ...wire.events[0], data: { id: "duplicate" } }],
      }),
    ).toBeNull();
  });
});

describe("transport and bounded capture", () => {
  let reporter: DataReporter | undefined;

  afterEach(() => {
    reporter?.dispose();
    reporter = undefined;
    sentry.setOptions({ ...DEFAULT_OPTIONS, beforeSendBatch: undefined });
    vi.unstubAllGlobals();
  });

  function queueEvent(id: string, extra: unknown = {}) {
    return reporter?.send({
      id,
      type: EventType.Custom,
      name: "test",
      message: "test",
      status: Status.OK,
      timestamp: 2,
      traceId: "trace",
      extra,
    });
  }

  it("splits a 413 and continues after an oversized individual event without rerunning hooks", async () => {
    const beforeSendBatch = vi.fn((events: readonly ReportData[]) => events);
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn: "/api/log", beforeSendBatch });
    const attempts: string[][] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const ids = readReports(init.body).map((event) => event.id);
        attempts.push(ids);
        return new Response(null, {
          status: ids.includes("large") ? 413 : 204,
        });
      }),
    );
    reporter = new DataReporter();
    await queueEvent("large");
    await queueEvent("small-1");
    await queueEvent("small-2");
    await reporter.flush();
    expect(attempts).toEqual([
      ["large", "small-1", "small-2"],
      ["large", "small-1"],
      ["large"],
      ["small-1"],
      ["small-2"],
    ]);
    expect(beforeSendBatch).toHaveBeenCalledTimes(1);
  });

  it("honors Retry-After and does not retry a permanent failure", async () => {
    vi.useFakeTimers();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { "Retry-After": "3" } }),
      )
      .mockResolvedValue(new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetch);
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn: "/api/log" });
    reporter = new DataReporter();
    await queueEvent("retry");
    await reporter.flush();
    await vi.advanceTimersByTimeAsync(2999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(8000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("snapshots bounded metadata without invoking getters, retaining unrelated events", async () => {
    sentry.setOptions({ ...DEFAULT_OPTIONS, dsn: "/api/log" });
    const transport = captureReports();
    reporter = new DataReporter();
    const getter = vi.fn(() => {
      throw new Error("getter");
    });
    const extra: Record<string, unknown> = {
      value: 42n,
      long: "x".repeat(30_000),
    };
    Object.defineProperty(extra, "unreadable", {
      enumerable: true,
      get: getter,
    });
    extra.cycle = extra;
    await queueEvent("bounded", extra);
    extra.value = "after capture";
    await queueEvent("other");
    await reporter.flush();
    const reports = readReports(transport.mock.calls[0]?.[1]);
    expect(reports.map(({ id }) => id)).toEqual(["bounded", "other"]);
    expect(reports[0]?.payload).toMatchObject({
      extra: { value: "42", cycle: "[Circular]", long: "x".repeat(8192) },
    });
    expect(getter).not.toHaveBeenCalled();
  });

  it("keeps the oldest event's flush deadline under continuous arrivals", async () => {
    vi.useFakeTimers();
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      cacheWaitingTime: 100,
    });
    const transport = captureReports();
    reporter = new DataReporter();
    await queueEvent("first");
    await vi.advanceTimersByTimeAsync(99);
    await queueEvent("second");
    expect(transport).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(
      readReports(transport.mock.calls[0]?.[1]).map(({ id }) => id),
    ).toEqual(["first", "second"]);
  });
});
