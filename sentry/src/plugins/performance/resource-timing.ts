import {
  EventType,
  Status,
  type PerformanceData,
  type PerformanceResourceTiming as ResourceTimingData,
} from "../../types";
import { resolveUrl, sanitizeUrl } from "../../utils/telemetry-url.js";
import { getBaseData, noop, sentry } from "../../utils";
import type { Cleanup } from "../../utils/decorate-prop.js";
import { supportsPerformanceEntryType } from "./performance-observer-support.js";

type ResourceReporter = (data: PerformanceData) => void;

const excludedInitiatorTypes = new Set(["fetch", "xmlhttprequest", "beacon"]);
const resourceBatchSize = 50;

function canUsePerformanceEntries(): boolean {
  return (
    "performance" in globalThis &&
    typeof globalThis.performance.getEntriesByType === "function"
  );
}

function isResourceTiming(
  entry: PerformanceEntry,
): entry is PerformanceResourceTiming {
  return entry.entryType === "resource" && "initiatorType" in entry;
}

export function isSdkReportUrl(url: string): boolean {
  return (
    sentry.options.dsn !== "" &&
    resolveUrl(url) === resolveUrl(sentry.options.dsn)
  );
}

function shouldReportResource(entry: PerformanceResourceTiming): boolean {
  return (
    !excludedInitiatorTypes.has(entry.initiatorType) &&
    !isSdkReportUrl(entry.name)
  );
}

function toResourceTiming(
  entry: PerformanceResourceTiming,
): ResourceTimingData {
  return {
    name: sanitizeUrl(entry.name),
    initiatorType: entry.initiatorType,
    startTime: Math.round(entry.startTime),
    responseEnd: Math.round(entry.responseEnd),
    duration: Math.round(entry.duration),
    transferSize: entry.transferSize,
    encodedBodySize: entry.encodedBodySize,
    decodedBodySize: entry.decodedBodySize,
    fromCache: isFromCache(entry),
  };
}

export function createResourceTimingData(
  resource: ResourceTimingData,
): PerformanceData {
  return {
    ...getBaseData(),
    type: EventType.Performance,
    name: "ResourceTiming",
    status: Status.OK,
    extra: { resource },
  };
}

function isFromCache(entry: PerformanceResourceTiming): boolean {
  return (
    ("deliveryType" in entry && entry.deliveryType === "cache") ||
    (entry.transferSize === 0 && entry.decodedBodySize > 0)
  );
}

export function getResourceList(): readonly ResourceTimingData[] {
  if (!canUsePerformanceEntries()) {
    return [];
  }
  return globalThis.performance
    .getEntriesByType("resource")
    .filter(isResourceTiming)
    .filter(shouldReportResource)
    .map(toResourceTiming);
}

export function observeResourceTimings(onReport: ResourceReporter): Cleanup {
  const reportBatches = (resources: readonly ResourceTimingData[]) => {
    for (let index = 0; index < resources.length; index += resourceBatchSize) {
      onReport(
        makeResourceList(resources.slice(index, index + resourceBatchSize)),
      );
    }
  };
  if (!supportsPerformanceEntryType("resource")) {
    reportBatches(getResourceList());
    return noop;
  }
  const observer = new globalThis.PerformanceObserver((entryList) => {
    const resources = entryList
      .getEntries()
      .filter(isResourceTiming)
      .filter(shouldReportResource)
      .map(toResourceTiming);
    reportBatches(resources);
  });
  observer.observe({ type: "resource", buffered: true });
  return () => observer.disconnect();
}

function makeResourceList(
  resources: readonly ResourceTimingData[],
): PerformanceData {
  return {
    ...getBaseData(),
    name: "ResourceList",
    type: EventType.Performance,
    resourceList: resources,
  };
}
