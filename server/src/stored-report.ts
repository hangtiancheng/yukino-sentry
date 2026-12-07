import {
  decodeReportBatch,
  encodeReportBatch,
} from "@yukino.js/sentry/protocol";

type StoredEvent = NonNullable<ReturnType<typeof decodeReportBatch>>[number] & {
  sourcemap?: unknown;
};

export function encodeStoredReports(events: StoredEvent[]): string {
  const envelope = encodeReportBatch(events);
  const maps = Object.fromEntries(
    events.flatMap((event, index) =>
      event.sourcemap ? [[index, event.sourcemap]] : [],
    ),
  );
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
