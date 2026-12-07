import { z } from "zod";

export const deviceInfoSchema = z.object({
  browserName: z.string().catch("unknown"),
  browserVersion: z.string().catch(""),
  osName: z.string().catch("unknown"),
  osVersion: z.string().catch(""),
  userAgent: z.string().catch(""),
  deviceType: z.string().catch("unknown"),
  deviceModel: z.string().catch("unknown"),
  fingerprint: z.string().catch(""),
  language: z.string().catch(""),
  screenResolution: z.string().catch(""),
});

export type DeviceInfo = z.infer<typeof deviceInfoSchema>;

export const snippetLineSchema = z.object({
  line: z.number().catch(0),
  code: z.string().catch(""),
  highlight: z.boolean().catch(false),
});

export type SnippetLine = z.infer<typeof snippetLineSchema>;

export const resolvedFrameSchema = z.object({
  resolved: z.boolean().catch(false),
  url: z.string().catch(""),
  line: z.number().catch(0),
  column: z.number().catch(0),
  func: z.string().optional().catch(undefined),
  source: z.string().optional().catch(undefined),
  originalLine: z.number().optional().catch(undefined),
  originalColumn: z.number().optional().catch(undefined),
  name: z.string().optional().catch(undefined),
  snippet: z.array(snippetLineSchema).optional().catch(undefined),
});

export type ResolvedFrame = z.infer<typeof resolvedFrameSchema>;

export const resourceTimingSchema = z.object({
  name: z.string().catch(""),
  initiatorType: z.string().catch(""),
  startTime: z.number().catch(0),
  responseEnd: z.number().catch(0),
  duration: z.number().catch(0),
  transferSize: z.number().catch(0),
  encodedBodySize: z.number().catch(0),
  decodedBodySize: z.number().catch(0),
  fromCache: z.boolean().catch(false),
});

export type ResourceTiming = z.infer<typeof resourceTimingSchema>;

export const longTaskSchema = z.looseObject({
  name: z.string().catch(""),
  startTime: z.number().catch(0),
  duration: z.number().catch(0),
});

export const eventPayloadSchema = z.looseObject({
  spanId: z.string().optional().catch(undefined),
  line: z.number().optional().catch(undefined),
  column: z.number().optional().catch(undefined),
  method: z.string().optional().catch(undefined),
  api: z.string().optional().catch(undefined),
  elapsedTime: z.number().optional().catch(undefined),
  statusCode: z.number().optional().catch(undefined),
  src: z.string().optional().catch(undefined),
  href: z.string().optional().catch(undefined),
  value: z.number().optional().catch(undefined),
  rating: z
    .enum(["good", "needs-improvement", "poor"])
    .optional()
    .catch(undefined),
  resourceList: z.array(resourceTimingSchema).optional().catch(undefined),
  longTasks: z.array(longTaskSchema).optional().catch(undefined),
  from: z.string().optional().catch(undefined),
  to: z.string().optional().catch(undefined),
  batchError: z.boolean().optional().catch(undefined),
  batchErrorLength: z.number().optional().catch(undefined),
  batchErrorLastHappenTime: z.number().optional().catch(undefined),
  stack: z.string().optional().catch(undefined),
  event: z.string().optional().catch(undefined),
  events: z.string().optional().catch(undefined),
  eventCount: z.number().optional().catch(undefined),
  extra: z.unknown().optional(),
});

export type EventPayload = z.infer<typeof eventPayloadSchema>;

export const breadcrumbItemSchema = z.looseObject({
  type: z.string().catch(""),
  name: z.string().catch(""),
  message: z.string().catch(""),
  timestamp: z.number().catch(0),
  status: z.string().catch("OK"),
  userAction: z.string().catch(""),
});

export type BreadcrumbItem = z.infer<typeof breadcrumbItemSchema>;

export const reportEventSchema = z.looseObject({
  id: z.string().catch(""),
  deviceId: z.string().optional().catch(undefined),
  sessionId: z.string().optional().catch(undefined),
  type: z.string().catch("Unknown"),
  name: z.string().catch(""),
  message: z.string().catch(""),
  status: z.string().catch("OK"),
  timestamp: z.number().catch(0),
  pageViewKind: z.enum(["visit", "dwell"]).optional().catch(undefined),
  traceId: z.string().catch(""),
  url: z.string().catch(""),
  userId: z.string().catch("unknown"),
  projectId: z.string().catch("unknown"),
  sdkVersion: z.string().catch(""),
  deviceInfo: deviceInfoSchema.optional().catch(undefined),
  runtime: z
    .object({
      name: z.literal("node"),
      version: z.string(),
      platform: z.string(),
      arch: z.string(),
    })
    .optional()
    .catch(undefined),
  breadcrumbs: z.array(breadcrumbItemSchema).optional().catch(undefined),
  payload: eventPayloadSchema.optional().catch(undefined),
  sourcemap: z
    .object({ frames: z.array(resolvedFrameSchema).catch([]) })
    .optional()
    .catch(undefined),
});

export type ReportEvent = z.infer<typeof reportEventSchema>;
export type EventSource = "browser" | "node";

export function eventSource(event: ReportEvent): EventSource {
  return event.runtime?.name === "node" ? "node" : "browser";
}

export const logFileInfoSchema = z.object({
  name: z.string(),
  size: z.number().catch(0),
  mtime: z.number().catch(0),
  lines: z.number().catch(0),
});

export type LogFileInfo = z.infer<typeof logFileInfoSchema>;

export const logFilesSchema = z.array(logFileInfoSchema).catch([]);

export const eventsResponseSchema = z.object({
  files: z.array(z.string()).catch([]),
  count: z.number().catch(0),
  events: z.array(reportEventSchema).catch([]),
});

export type EventsResponse = z.infer<typeof eventsResponseSchema>;
