import { z } from "zod";

import { BreadcrumbType, EventType, Status } from "./types/enums.js";
import type { ReportData } from "./types/common.js";

export const REPORT_PROTOCOL_VERSION = 1;
export const MAX_BATCH_EVENTS = 100;
export const MAX_REPORT_BYTES = 512 * 1024;

const timestampSchema = z.number().int().min(0).max(8.64e15);
const kindSchema = z.enum(["visit", "dwell"]);
const shortString = z.string().max(8192);
const optionalString = shortString.optional();

const deviceSchema = z.object({
  browserName: shortString,
  browserVersion: shortString,
  osName: shortString,
  osVersion: shortString,
  deviceType: shortString,
  deviceModel: shortString,
  language: shortString,
  screenResolution: shortString,
});

const sourceSchema = z.object({
  projectId: shortString,
  sdkVersion: shortString,
  deviceId: optionalString,
  sessionId: optionalString,
  deviceInfo: deviceSchema.optional(),
  runtime: z
    .object({
      name: z.literal("node"),
      version: shortString,
      platform: shortString,
      arch: shortString,
    })
    .optional(),
});

const identitySchema = z.object({
  userId: optionalString,
  anonymousId: optionalString,
  visitorId: optionalString,
});

const breadcrumbSchema = z.object({
  type: z.enum(EventType),
  name: z.string().max(256),
  message: z.string().max(512),
  status: z.enum(Status),
  timestamp: timestampSchema,
  userAction: z.enum(BreadcrumbType),
});

const sharedFields = new Set([
  "id",
  "type",
  "name",
  "message",
  "status",
  "timestamp",
  "time",
  "traceId",
  "pageViewKind",
  "sampleRate",
  "url",
  "pageUrl",
  "userId",
  "anonymousId",
  "visitorId",
  "projectId",
  "sdkVersion",
  "deviceId",
  "sessionId",
  "deviceInfo",
  "runtime",
  "breadcrumbs",
  "__proto__",
  "constructor",
  "prototype",
]);

export function stripSharedFields(
  details: ReportData["payload"],
): ReportData["payload"] {
  const data = Object.entries(details).filter(
    ([key]) => !sharedFields.has(key),
  );
  return Object.fromEntries(data);
}

function isBoundedData(data: Record<string, unknown>): boolean {
  const pending: { value: unknown; depth: number }[] = [
    { value: data, depth: 0 },
  ];
  let seen = 0;
  while (pending.length) {
    const item = pending.pop();
    if (!item || ++seen > 1500) return false;
    if (
      item.value === null ||
      typeof item.value === "string" ||
      typeof item.value === "boolean" ||
      (typeof item.value === "number" && Number.isFinite(item.value))
    )
      continue;
    if (typeof item.value !== "object") return false;
    const values = Array.isArray(item.value)
      ? item.value
      : Object.values(item.value);
    if (item.depth >= 8 || values.length > 100) return false;
    for (const value of values) pending.push({ value, depth: item.depth + 1 });
  }
  return true;
}

const eventSchema = z.object({
  source: z.number().int().nonnegative().optional(),
  identity: z.number().int().nonnegative().optional(),
  page: z.number().int().nonnegative().optional(),
  trace: z.number().int().nonnegative().optional(),
  id: z.string().min(1).max(128),
  type: z.enum(EventType),
  name: shortString,
  message: optionalString,
  sameMessage: z.literal(true).optional(),
  status: z.literal(Status.Error).optional(),
  timestamp: timestampSchema,
  pageViewKind: kindSchema.optional(),
  sampleRate: z.number().min(0).max(1).optional(),
  data: z
    .record(
      z.string().refine((key) => !sharedFields.has(key)),
      z.unknown(),
    )
    .refine(isBoundedData)
    .optional(),
  breadcrumbs: z.array(z.number().int().nonnegative()).max(100).optional(),
});

const batchSchema = z.object({
  version: z.literal(REPORT_PROTOCOL_VERSION),
  sources: z.array(sourceSchema).min(1).max(MAX_BATCH_EVENTS),
  identities: z.array(identitySchema).max(MAX_BATCH_EVENTS).optional(),
  pages: z.array(z.string().max(2048)).max(MAX_BATCH_EVENTS).optional(),
  traces: z.array(z.string().max(128)).min(1).max(MAX_BATCH_EVENTS),
  breadcrumbs: z
    .array(breadcrumbSchema)
    .max(MAX_BATCH_EVENTS * 100)
    .optional(),
  events: z.array(eventSchema).min(1).max(MAX_BATCH_EVENTS),
});

type WireSource = z.infer<typeof sourceSchema>;
type WireIdentity = z.infer<typeof identitySchema>;
type WireBreadcrumb = z.infer<typeof breadcrumbSchema>;

class Table<T> {
  readonly values: T[] = [];
  private readonly indexes = new Map<string, number>();

  index(value: T): number {
    const key = typeof value === "string" ? value : JSON.stringify(value);
    let index = this.indexes.get(key);
    if (index === undefined) {
      index = this.values.length;
      this.values.push(value);
      this.indexes.set(key, index);
    }
    return index;
  }

  optional(): T[] | undefined {
    return this.values.length ? this.values : undefined;
  }
}

function known(value: string): string | undefined {
  return value && value !== "unknown" ? value : undefined;
}

/** Serializes normalized events and interns fields shared across the batch. */
export function encodeReportBatch(reports: readonly ReportData[]): string {
  const sources = new Table<WireSource>();
  const identities = new Table<WireIdentity>();
  const pages = new Table<string>();
  const traces = new Table<string>();
  const breadcrumbs = new Table<WireBreadcrumb>();

  const events = reports.map((report) => {
    const source = sources.index({
      projectId: report.projectId,
      sdkVersion: report.sdkVersion,
      deviceId: report.deviceId,
      sessionId: report.sessionId,
      deviceInfo: report.deviceInfo,
      runtime: report.runtime,
    });
    const userId = known(report.userId);
    const anonymousId = known(report.anonymousId);
    const visitorId = known(report.visitorId);
    const identity =
      userId || anonymousId || visitorId
        ? identities.index({ userId, anonymousId, visitorId })
        : undefined;
    const crumbRefs =
      report.breadcrumbs
        ?.slice(-100)
        .map((crumb) => breadcrumbs.index(crumb)) ?? [];
    return {
      source: source || undefined,
      identity,
      page: report.url ? pages.index(report.url) : undefined,
      trace: traces.index(report.traceId) || undefined,
      id: report.id,
      type: report.type,
      name: report.name,
      message:
        report.message && report.message !== report.name
          ? report.message
          : undefined,
      sameMessage:
        report.message === report.name && report.message ? true : undefined,
      status: report.status === Status.Error ? Status.Error : undefined,
      timestamp: report.timestamp,
      pageViewKind: report.pageViewKind,
      sampleRate: report.sampleRate === 1 ? undefined : report.sampleRate,
      data: Object.keys(report.payload).length ? report.payload : undefined,
      breadcrumbs: crumbRefs.length ? crumbRefs : undefined,
    };
  });
  return JSON.stringify({
    version: REPORT_PROTOCOL_VERSION,
    sources: sources.values,
    identities: identities.optional(),
    pages: pages.optional(),
    traces: traces.values,
    breadcrumbs: breadcrumbs.optional(),
    events,
  });
}

/** Validates the wire envelope and expands it for log consumers and source maps. */
export function decodeReportBatch(value: unknown): ReportData[] | null {
  const parsed = batchSchema.safeParse(value);
  if (!parsed.success) return null;
  const reports: ReportData[] = [];
  for (const event of parsed.data.events) {
    const { sources, identities, pages, traces, breadcrumbs } = parsed.data;
    const source = sources[event.source ?? 0];
    const identity =
      event.identity === undefined ? undefined : identities?.[event.identity];
    const url = event.page === undefined ? "" : pages?.[event.page];
    const traceId = traces[event.trace ?? 0];
    if (
      !source ||
      url === undefined ||
      traceId === undefined ||
      (event.identity !== undefined && !identity)
    )
      return null;
    const trail: WireBreadcrumb[] = [];
    for (const index of event.breadcrumbs ?? []) {
      const crumb = breadcrumbs?.[index];
      if (!crumb) return null;
      trail.push(crumb);
    }
    const base = {
      id: event.id,
      type: event.type,
      name: event.name,
      message: event.sameMessage ? event.name : (event.message ?? ""),
      status: event.status ?? Status.OK,
      timestamp: event.timestamp,
      traceId,
      pageViewKind: event.pageViewKind,
    };
    reports.push({
      ...base,
      url,
      userId: identity?.userId ?? "unknown",
      anonymousId: identity?.anonymousId ?? "unknown",
      visitorId: identity?.visitorId ?? "unknown",
      projectId: source.projectId,
      sdkVersion: source.sdkVersion,
      deviceInfo: source.deviceInfo,
      runtime: source.runtime,
      sampleRate: event.sampleRate ?? 1,
      breadcrumbs: trail.length ? trail : undefined,
      payload: event.data ?? {},
      ...(source.deviceId === undefined ? {} : { deviceId: source.deviceId }),
      ...(source.sessionId === undefined
        ? {}
        : { sessionId: source.sessionId }),
    });
  }
  return reports;
}
