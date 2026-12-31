import {
  decodeReportBatch,
  encodeReportBatch,
} from "@yukino.js/sentry/protocol";

export const MAX_STORED_BYTES = 2 * 1024 * 1024;

type StoredEvent = NonNullable<ReturnType<typeof decodeReportBatch>>[number] & {
  sourcemap?: unknown;
};

export function encodeStoredReports(events: StoredEvent[]): string {
  const envelope = encodeReportBatch(events);
  const maps: Record<number, unknown> = {};
  let remaining = MAX_STORED_BYTES - Buffer.byteLength(envelope) - 64;
  for (const [index, event] of events.entries()) {
    if (!event.sourcemap) continue;
    const bytes = Buffer.byteLength(JSON.stringify(event.sourcemap)) + 10;
    if (bytes > remaining) continue;
    remaining -= bytes;
    maps[index] = event.sourcemap;
  }
  return Object.keys(maps).length
    ? `{"batch":${envelope},"sourcemaps":${JSON.stringify(maps)}}`
    : envelope;
}

export function decodeStoredReports(value: unknown): StoredEvent[] {
  if (value === null || typeof value !== "object") return [];
  if ("batch" in value && "sourcemaps" in value) {
    const events: StoredEvent[] = decodeReportBatch(value.batch) ?? [];
    const maps = value.sourcemaps;
    if (maps && typeof maps === "object") {
      events.forEach((event, index) => {
        const map = Reflect.get(maps, index);
        if (map) event.sourcemap = map;
      });
    }
    return events;
  }
  return decodeReportBatch(value) ?? [];
}
