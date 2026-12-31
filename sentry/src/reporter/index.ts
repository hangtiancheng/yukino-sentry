import {
  MAX_BATCH_EVENTS,
  MAX_REPORT_BYTES,
  encodeReportBatch,
} from "../protocol.js";
import type {
  DataReporter as DataReporterContract,
  ReportData,
  ReportPayloadAll,
} from "../types";
import { sentry, sentryLogger } from "../utils";
import { isBrowserRuntime } from "../utils/runtime.js";
import {
  getOfflineCacheKey,
  loadOfflineCache,
  saveOfflineCache,
} from "./offline-cache.js";
import { isPromise } from "./promise.js";
import {
  applyBeforePushHook,
  runBeforeReportHook,
  snapshotReport,
  type ReportSnapshot,
} from "./report-data.js";
import { shouldQueuePayload } from "./send-preflight.js";
import { requestScreenRecord } from "./screen-record-trigger.js";
import { EventType, Status } from "../types";
import { unrefTimer } from "./timer.js";
import {
  getBodyByteLength,
  MAX_KEEPALIVE_BYTES,
  reportByFetch,
  sendBeacon,
  type TransportResult,
} from "./transports.js";

const MAX_QUEUE_ESTIMATED_BYTES = 4 * 1024 * 1024;

export class DataReporter implements DataReporterContract {
  private readonly options = sentry.options;
  private readonly cacheKey = isBrowserRuntime()
    ? getOfflineCacheKey(
        this.options.offlineCacheKey,
        this.options.dsn,
        this.options.projectId,
      )
    : "";
  private readonly batchSize = Math.min(
    this.options.cacheMaxLength,
    MAX_BATCH_EVENTS,
  );
  private readonly queueLimit = this.options.maxQueueLength;
  private events: ReportSnapshot[] = [];
  private queuedBytes = 0;
  private batches: ReportData[][] = [];
  private preparing: ReportData[] = [];
  private pending = new Set<Promise<ReportData | null>>();
  private inFlight: Promise<void> | undefined;
  private controller: AbortController | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private persistTimer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;
  private starting = false;
  private online = !isBrowserRuntime() || navigator.onLine !== false;
  private persisted = false;
  private retryAt = 0;
  private failures = 0;

  constructor() {
    if (isBrowserRuntime()) {
      window.addEventListener("online", this.onOnline);
      window.addEventListener("offline", this.onOffline);
    }
    for (const report of loadOfflineCache(this.cacheKey).slice(
      -this.queueLimit,
    )) {
      const snapshot = this.snapshot(report);
      if (snapshot) this.enqueue(snapshot);
    }
    this.persisted = this.events.length > 0;
    if (this.persisted) this.schedule(0);
  }

  private onOnline = (): void => {
    this.online = true;
    this.schedule(Math.max(0, this.retryAt - Date.now()));
  };

  private onOffline = (): void => {
    this.online = false;
    this.clearTimer();
    this.persist();
  };

  dispose(): void {
    if (this.persisted || this.persistTimer !== undefined) this.persist();
    this.disposed = true;
    this.clearTimer();
    clearTimeout(this.persistTimer);
    this.controller?.abort();
    if (isBrowserRuntime()) {
      window.removeEventListener("online", this.onOnline);
      window.removeEventListener("offline", this.onOffline);
    }
    this.events = [];
    this.queuedBytes = 0;
    this.batches = [];
    this.preparing = [];
    this.pending.clear();
  }

  private persist(): void {
    if (!this.cacheKey || this.disposed) return;
    clearTimeout(this.persistTimer);
    this.persistTimer = undefined;
    const queued = [
      ...this.batches.flat(),
      ...this.preparing,
      ...this.events.map(({ report }) => report),
    ].slice(-this.queueLimit);
    this.persisted = queued.length > 0;
    saveOfflineCache(this.cacheKey, queued);
  }

  private schedulePersist(): void {
    if (!this.cacheKey || this.persistTimer !== undefined) return;
    this.persistTimer = setTimeout(() => this.persist(), 250);
  }

  private clearTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private schedule(delay: number): void {
    if (this.timer !== undefined || this.disposed || !this.online) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.startDrain();
    }, Math.ceil(delay));
    unrefTimer(this.timer);
  }

  async flush(): Promise<void> {
    while (!this.disposed && this.pending.size) {
      await Promise.allSettled(this.pending);
    }
    await this.startDrain();
  }

  async flushOfflineCache(): Promise<void> {
    // The persisted queue is loaded once, before any live events are admitted.
    await this.flush();
  }

  private startDrain(onPageHide = false): Promise<void> {
    if (this.inFlight) return this.inFlight;
    if (this.starting) return Promise.resolve();
    if (this.disposed || !this.online) return Promise.resolve();
    if (this.retryAt > Date.now()) {
      if (this.options.retryIntervalMilliseconds !== 0)
        this.schedule(this.retryAt - Date.now());
      return Promise.resolve();
    }
    this.clearTimer();
    this.starting = true;
    const task = this.drain(onPageHide).catch((error) => {
      this.batches.shift();
      if (this.persisted) this.persist();
      sentryLogger.error("Report encoding failed", error);
    });
    this.inFlight = task;
    this.starting = false;
    void task.finally(() => {
      if (this.inFlight === task) this.inFlight = undefined;
      if (
        !this.disposed &&
        this.online &&
        (this.events.length || this.batches.length)
      ) {
        if (this.failures > 0 && this.options.retryIntervalMilliseconds === 0)
          return;
        this.schedule(Math.max(0, this.retryAt - Date.now()));
      }
    });
    return task;
  }

  private async drain(onPageHide: boolean): Promise<void> {
    let beaconBudget = onPageHide ? MAX_KEEPALIVE_BYTES : 0;
    while (!this.disposed && this.online) {
      if (!this.batches.length) {
        if (!this.events.length) break;
        const prepared = this.prepareBatch();
        if (prepared) await prepared;
        continue;
      }

      const batch = this.batches[0];
      if (!batch) break;
      const body = encodeReportBatch(batch);
      const bytes = getBodyByteLength(body);
      if (
        bytes > MAX_REPORT_BYTES ||
        (beaconBudget > 0 && bytes > beaconBudget && batch.length > 1)
      ) {
        this.splitBatch(batch);
        continue;
      }
      if (onPageHide && bytes > beaconBudget) break;
      const useBeacon =
        onPageHide &&
        bytes <= beaconBudget &&
        sendBeacon(this.options.dsn, body);
      const keepalive = onPageHide && bytes <= beaconBudget;
      if (useBeacon || keepalive) beaconBudget -= bytes;
      let result: TransportResult;
      if (useBeacon) {
        result = { kind: "sent" };
      } else {
        const controller = new AbortController();
        this.controller = controller;
        result = await reportByFetch(
          this.options.dsn,
          body,
          keepalive,
          controller,
        );
        this.controller = undefined;
      }
      if (this.disposed) return;

      if (result.kind === "retry") {
        this.failures += 1;
        const base = Math.min(
          this.options.retryIntervalMilliseconds,
          1000 * 2 ** Math.min(this.failures - 1, 20),
        );
        const delay = Math.max(
          base * (0.75 + Math.random() * 0.25),
          result.delay ?? 0,
        );
        this.retryAt = Date.now() + Math.min(Math.ceil(delay), 2_147_483_647);
        this.persist();
        return;
      }

      this.failures = 0;
      this.retryAt = 0;
      if (result.kind === "split") {
        this.splitBatch(batch);
      } else {
        this.batches.shift();
        if (result.kind === "sent") this.notifyAfterSend(batch);
      }
      if (this.persisted) this.persist();
    }
  }

  private prepareBatch(): Promise<void> | undefined {
    const batch = this.events.splice(0, this.batchSize).map((snapshot) => {
      this.queuedBytes -= snapshot.estimatedBytes;
      return snapshot.report;
    });
    if (!sentry.options.beforeSendBatch) {
      this.batches.push(batch);
      return;
    }
    this.preparing = batch;
    const done = () => {
      this.preparing = [];
      if (this.persisted) this.persist();
    };
    const accept = (reports: readonly ReportData[]) => {
      if (this.disposed) return;
      const normalized: ReportData[] = [];
      let remainingBytes = MAX_QUEUE_ESTIMATED_BYTES;
      for (const report of reports.slice(0, this.batchSize)) {
        const snapshot = this.snapshot(report);
        if (snapshot && snapshot.estimatedBytes <= remainingBytes) {
          remainingBytes -= snapshot.estimatedBytes;
          normalized.push(snapshot.report);
        }
      }
      if (normalized.length) this.batches.push(normalized);
    };
    const onError = (error: unknown) =>
      sentryLogger.error("beforeSendBatch hook failed", error);
    try {
      const result = applyBeforePushHook(batch);
      if (isPromise(result))
        return result.then(accept).catch(onError).finally(done);
      accept(result);
    } catch (error) {
      onError(error);
    }
    done();
  }

  private splitBatch(batch: ReportData[]): void {
    if (batch.length < 2) {
      this.batches.shift();
      if (this.persisted) this.persist();
      return;
    }
    const middle = Math.ceil(batch.length / 2);
    this.batches.splice(0, 1, batch.slice(0, middle), batch.slice(middle));
  }

  private notifyAfterSend(batch: readonly ReportData[]): void {
    try {
      void Promise.resolve(sentry.options.afterSend?.(batch)).catch((error) =>
        sentryLogger.error("afterSend hook failed", error),
      );
    } catch (error) {
      sentryLogger.error("afterSend hook failed", error);
    }
  }

  private snapshot(report: ReportData): ReportSnapshot | null {
    try {
      return snapshotReport(report);
    } catch (error) {
      sentryLogger.error("Failed to snapshot report", error);
      return null;
    }
  }

  private enqueue(snapshot: ReportSnapshot): void {
    this.events.push(snapshot);
    this.queuedBytes += snapshot.estimatedBytes;
    while (
      this.events.length > this.queueLimit ||
      this.queuedBytes > MAX_QUEUE_ESTIMATED_BYTES
    ) {
      const discarded = this.events.shift();
      if (!discarded) break;
      this.queuedBytes -= discarded.estimatedBytes;
    }
  }

  flushOnPageHide(): void {
    if (this.disposed) return;
    void this.startDrain(true);
    this.persist();
  }

  async send(payload: ReportPayloadAll, immediate = false): Promise<void> {
    if (
      this.disposed ||
      this.pending.size >= this.queueLimit ||
      !shouldQueuePayload(payload)
    )
      return;
    let data: ReportData | null;
    try {
      const result = runBeforeReportHook(payload);
      if (isPromise(result)) {
        this.pending.add(result);
        try {
          data = await result;
        } finally {
          this.pending.delete(result);
        }
      } else {
        data = result;
      }
    } catch (err) {
      sentryLogger.error("beforeSend hook failed", err);
      return;
    }
    if (!data || this.disposed) return;
    const snapshot = this.snapshot(data);
    if (!snapshot) return;
    this.enqueue(snapshot);
    if (
      payload.type !== EventType.ScreenRecord &&
      ((payload.type !== EventType.Xhr && payload.type !== EventType.Fetch) ||
        payload.status === Status.Error) &&
      sentry.options.screenRecordEventTypes.includes(payload.type)
    ) {
      requestScreenRecord(snapshot.report);
    }

    if (
      !this.online ||
      this.retryAt > Date.now() ||
      (this.failures > 0 && this.options.retryIntervalMilliseconds === 0)
    ) {
      this.schedulePersist();
      return;
    }
    if (immediate || this.events.length >= this.batchSize) {
      // A capture during an in-flight request is picked up by the same drain.
      if (!this.inFlight && !this.starting) await this.startDrain();
    } else {
      this.schedule(this.options.cacheWaitingTime);
    }
  }
}

let instance: DataReporter | undefined;

export function resetReporter(): void {
  instance?.dispose();
  instance = undefined;
}

export default {
  send(payload: ReportPayloadAll, immediate?: boolean): Promise<void> {
    if (!sentry.options.dsn || sentry.options.disabled)
      return Promise.resolve();
    return (instance ??= new DataReporter()).send(payload, immediate);
  },
  flush(): Promise<void> {
    return instance?.flush() ?? Promise.resolve();
  },
  flushOfflineCache(): Promise<void> {
    if (!sentry.options.dsn || sentry.options.disabled)
      return Promise.resolve();
    return (instance ??= new DataReporter()).flushOfflineCache();
  },
  flushOnPageHide(): void {
    instance?.flushOnPageHide();
  },
};
