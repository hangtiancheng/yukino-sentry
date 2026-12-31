import { decodeReportBatch, encodeReportBatch } from "../protocol.js";
import type { ReportData } from "../types";
import { getSessionId } from "../utils/session.js";
import { isBrowserRuntime } from "../utils/runtime.js";
import { getBodyByteLength } from "./transports.js";

const MAX_CACHE_BYTES = 2 * 1024 * 1024;
const CACHE_BATCH_SIZE = 10;

export function getOfflineCacheKey(
  key: string,
  dsn: string,
  project: string,
): string {
  return key ? `${key}:${JSON.stringify([dsn, project, getSessionId()])}` : "";
}

export function loadOfflineCache(key: string): ReportData[] {
  if (!key) return [];
  try {
    const value = localStorage.getItem(key);
    if (!value) return [];
    if (value.length > MAX_CACHE_BYTES) {
      localStorage.removeItem(key);
      return [];
    }
    const reports: ReportData[] = [];
    for (const line of value.split("\n")) {
      try {
        const events = decodeReportBatch(JSON.parse(line));
        if (events) reports.push(...events);
      } catch {
        // A malformed line should not prevent other batches from being recovered.
      }
    }
    if (reports.length === 0) localStorage.removeItem(key);
    return reports;
  } catch {
    return [];
  }
}

export function saveOfflineCache(
  key: string,
  reports: readonly ReportData[],
): void {
  if (!key || !isBrowserRuntime()) return;
  try {
    if (reports.length === 0) {
      localStorage.removeItem(key);
      return;
    }
    let remaining = MAX_CACHE_BYTES;
    const batches: string[] = [];
    for (let end = reports.length; end > 0; end -= CACHE_BATCH_SIZE) {
      const batch = reports.slice(Math.max(0, end - CACHE_BATCH_SIZE), end);
      let body = encodeReportBatch(batch);
      let bytes = getBodyByteLength(body);
      while (bytes + 1 > remaining && batch.length > 1) {
        batch.splice(0, Math.ceil(batch.length / 2));
        body = encodeReportBatch(batch);
        bytes = getBodyByteLength(body);
      }
      if (bytes + 1 > remaining) break;
      remaining -= bytes + 1;
      batches.push(body);
      if (batch.length < Math.min(end, CACHE_BATCH_SIZE)) break;
    }
    if (batches.length) localStorage.setItem(key, batches.reverse().join("\n"));
    else localStorage.removeItem(key);
  } catch {
    // Storage can be disabled, or the origin may be over quota.
  }
}
