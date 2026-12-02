import { z } from "zod";

import {
  EventType,
  Status,
  type BreadcrumbItem,
  type ReportPayloadAll,
} from "../types";

const deviceInfoSchema = z.object({
  browserName: z.string(),
  browserVersion: z.string(),
  osName: z.string(),
  osVersion: z.string(),
  userAgent: z.string(),
  deviceType: z.string(),
  deviceModel: z.string(),
  language: z.string(),
  screenResolution: z.string(),
});

const reportDataSchema = z.object({
  id: z.string(),
  type: z.enum(EventType),
  pageViewKind: z.enum(["visit", "dwell"]).optional(),
  sampleRate: z.number().min(0).max(1).optional(),
  name: z.string(),
  time: z.string(),
  timestamp: z.number(),
  message: z.string(),
  status: z.enum(Status),
  traceId: z.string(),
  url: z.string(),
  userId: z.string(),
  anonymousId: z.string(),
  visitorId: z.string(),
  projectId: z.string(),
  sdkVersion: z.string(),
  breadcrumbs: z
    .array(
      z.custom<BreadcrumbItem>(
        (value: unknown) => typeof value === "object" && value !== null,
        "Expected a breadcrumb item object",
      ),
    )
    .optional(),
  deviceInfo: deviceInfoSchema,
  payload: z.custom<ReportPayloadAll>(
    (value: unknown) => typeof value === "object" && value !== null,
    "Expected a report payload object",
  ),
});

export const reportDataListSchema = z.array(reportDataSchema);
