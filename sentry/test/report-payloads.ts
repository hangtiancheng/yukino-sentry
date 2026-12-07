import { vi } from "vitest";
import { decodeReportBatch } from "@/protocol.js";
import { DEFAULT_OPTIONS } from "@/constants/index.js";
import { getOfflineCacheKey } from "@/reporter/offline-cache.js";

export function isRecord(
  value: unknown,
): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null;
}

export function readReports(body: unknown) {
  return typeof body === "string"
    ? (decodeReportBatch(JSON.parse(body)) ?? [])
    : [];
}

export function captureReports() {
  const originalFetch = globalThis.fetch;
  const reports = vi.fn<[url: string, body: string], Promise<Response>>(() =>
    Promise.resolve(new Response(null, { status: 204 })),
  );
  vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
    const body = init?.body;
    if (
      init?.method === "POST" &&
      typeof body === "string" &&
      body.startsWith('{"version":')
    ) {
      return reports(String(url), body);
    }
    return originalFetch(url, init);
  });
  return reports;
}

export function offlineKey() {
  return getOfflineCacheKey(
    DEFAULT_OPTIONS.offlineCacheKey,
    "/api/log",
    DEFAULT_OPTIONS.projectId,
  );
}

export function getPayloads(call: readonly unknown[]): readonly unknown[] {
  return readReports(call[1]).map(({ payload, ...event }) => ({
    ...payload,
    ...event,
  }));
}

export function findPayload(
  payloads: readonly unknown[],
  name: string,
): Readonly<Record<string, unknown>> | null {
  for (const payload of payloads) {
    if (isRecord(payload) && payload.name === name) return payload;
  }
  return null;
}
