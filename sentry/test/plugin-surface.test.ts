import { captureReports } from "./report-payloads.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { record } from "@rrweb/record";

import { DEFAULT_OPTIONS } from "@/constants/index.js";
import { init, flush, destroy, enablePlugin } from "@/index.js";
import { requestScreenRecord } from "@/reporter/screen-record-trigger.js";
import ExposurePlugin from "@/plugins/exposure/index.js";
import ScreenRecordPlugin, {
  type ScreenRecordPrivacyOptions,
  unzipScreenRecord,
} from "@/plugins/screen-record/index.js";
import { EventType, SentryPlugin } from "@/types/index.js";
import { sentry } from "@/utils/index.js";
import { FakeIntersectionObserver } from "./fake-intersection-observer.js";
import { findPayload, getPayloads } from "./report-payloads.js";

type RecordEmit = (event: unknown, isCheckout?: boolean) => void;

let recordEmit: RecordEmit | null = null;
const stopRecord = vi.fn();

vi.mock("@rrweb/record", () => ({
  record: vi.fn((options: { readonly emit: RecordEmit }) => {
    recordEmit = options.emit;
    return stopRecord;
  }),
}));

describe("plugin public surface", () => {
  function start() {
    const transport = captureReports();
    init({
      dsn: "/api/log",
      cacheMaxLength: 1,
      enableFetch: false,
      enableWhiteScreen: false,
    });
    return transport;
  }
  afterEach(() => {
    destroy();
    sentry.setOptions(DEFAULT_OPTIONS);
    recordEmit = null;
    stopRecord.mockClear();
    FakeIntersectionObserver.instances = [];
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("destroys plugins registered through enablePlugin", () => {
    start();
    const initPlugin = vi.fn();
    const destroyPlugin = vi.fn();

    class TestPlugin extends SentryPlugin {
      init(): void {
        initPlugin();
      }

      override destroy(): void {
        destroyPlugin();
      }
    }

    const plugin = new TestPlugin();
    enablePlugin(plugin, plugin);
    destroy();

    expect(initPlugin).toHaveBeenCalledTimes(1);
    expect(destroyPlugin).toHaveBeenCalledTimes(1);
  });

  it("reports a dedicated exposure payload", async () => {
    Object.defineProperty(globalThis, "IntersectionObserver", {
      configurable: true,
      value: FakeIntersectionObserver,
    });
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const sendBeacon = start();
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      cacheMaxLength: 1,
    });
    const target = document.createElement("div");

    const plugin = new ExposurePlugin();
    enablePlugin(plugin);
    plugin.observe({ target, threshold: 0.5, params: { id: "hero" } });
    FakeIntersectionObserver.instances[0]?.emit(target, true, 0);
    vi.setSystemTime(1_120);
    FakeIntersectionObserver.instances[0]?.emit(target, false, 120);
    await Promise.resolve();

    await flush();
    const payload = findPayload(
      sendBeacon.mock.calls.flatMap(getPayloads),
      "Exposure",
    );
    expect(payload).toMatchObject({
      type: EventType.Exposure,
      extra: {
        duration: 120,
        params: { id: "hero" },
      },
    });
  });

  it("unobserves exposure targets in batches", () => {
    Object.defineProperty(globalThis, "IntersectionObserver", {
      configurable: true,
      value: FakeIntersectionObserver,
    });
    start();
    const first = document.createElement("div");
    const second = document.createElement("div");

    const plugin = new ExposurePlugin();
    enablePlugin(plugin);
    plugin.observe([
      { target: first, threshold: 0.5 },
      { target: second, threshold: 0.5 },
    ]);
    plugin.unobserve([first, second]);

    expect(
      FakeIntersectionObserver.instances[0]?.unobserve,
    ).toHaveBeenCalledWith(first);
    expect(
      FakeIntersectionObserver.instances[0]?.unobserve,
    ).toHaveBeenCalledWith(second);
  });

  it("packages a rolling screen record window and exposes a decoder", async () => {
    const sendBeacon = start();
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      cacheMaxLength: 1,
      screenRecordDurationMs: 100,
    });
    enablePlugin(new ScreenRecordPlugin({ durationMs: 100 }));
    await vi.waitFor(() => {
      expect(recordEmit).not.toBeNull();
    });

    recordEmit?.({ timestamp: 1, type: 1 });
    recordEmit?.({ timestamp: 50, type: 2 });
    recordEmit?.({ timestamp: 150, type: 3 }, true);
    requestScreenRecord({
      id: "browser-error",
      traceId: "error-trace",
      url: "http://localhost/crash",
    });
    await Promise.resolve();

    await flush();
    const payload = findPayload(
      sendBeacon.mock.calls.flatMap(getPayloads),
      "ScreenRecord",
    );
    expect(payload).toMatchObject({
      eventCount: 2,
      triggerEventId: "browser-error",
      traceId: "error-trace",
      url: "http://localhost/crash",
    });
    expect(await unzipScreenRecord(String(payload?.event))).toMatchObject([
      { timestamp: 50 },
      { timestamp: 150 },
    ]);
  });

  it("inherits the SDK recording policy unless explicitly overridden", async () => {
    start();
    sentry.setOptions({
      screenRecordEventTypes: [EventType.Error],
      screenRecordDurationMs: 1200,
    });
    enablePlugin(new ScreenRecordPlugin());
    await vi.waitFor(() => expect(recordEmit).not.toBeNull());
    expect(sentry.options.screenRecordEventTypes).toEqual([EventType.Error]);
    expect(vi.mocked(record).mock.calls[0]?.[0]?.checkoutEveryNms).toBe(1200);
  });

  it("uses conservative recording defaults", async () => {
    start();
    enablePlugin(new ScreenRecordPlugin());
    await vi.waitFor(() => expect(recordEmit).not.toBeNull());

    const options = vi.mocked(record).mock.calls[0]?.[0];
    expect(options).toMatchObject({
      maskAllInputs: true,
      maskTextSelector: "*",
      recordCanvas: false,
      inlineImages: false,
      checkoutEveryNms: DEFAULT_OPTIONS.screenRecordDurationMs,
    });
    expect(options?.maskInputFn).toBeUndefined();
    expect(options?.maskTextFn).toBeUndefined();
    expect(options?.maskInputOptions).toBeUndefined();
  });

  it("passes rrweb privacy overrides through without replacing callbacks", async () => {
    start();
    const recordOptions: ScreenRecordPrivacyOptions = {
      maskAllInputs: false,
      maskInputOptions: { text: true, password: true },
      maskInputFn: () => "[input]",
      maskTextFn: () => "[text]",
      maskTextClass: /sensitive/,
      maskTextSelector: ".private",
      blockClass: "blocked",
      blockSelector: "[data-secret]",
      ignoreClass: "ignore-input",
      ignoreSelector: "[data-ignore]",
      recordCanvas: true,
      inlineImages: true,
    };
    enablePlugin(new ScreenRecordPlugin({ durationMs: 5000, recordOptions }));
    await vi.waitFor(() => expect(recordEmit).not.toBeNull());

    const options = vi.mocked(record).mock.calls[0]?.[0];
    expect(options).toMatchObject(recordOptions);
    expect(options?.maskInputFn).toBe(recordOptions.maskInputFn);
    expect(options?.maskTextFn).toBe(recordOptions.maskTextFn);
    expect(options?.checkoutEveryNms).toBe(5000);
    expect(options?.emit).toBe(recordEmit);
  });
});
