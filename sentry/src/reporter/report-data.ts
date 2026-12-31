import { MAX_REPORT_BYTES, stripSharedFields } from "../protocol.js";
import { sanitizeUrl } from "../utils/telemetry-url.js";
import { normalizeTelemetry } from "../utils/normalize.js";
import { SDK_VERSION } from "../constants";
import breadcrumb from "../core/breadcrumb.js";
import { EventType, type ReportData, type ReportPayloadAll } from "../types";
import { sentry } from "../utils";
import { isPromise } from "./promise.js";
import { getEventSampleRate } from "./send-preflight.js";

const BREADCRUMB_EVENT_TYPES = new Set<EventType>([
  EventType.Error,
  EventType.UnhandledRejection,
  EventType.Resource,
  EventType.Xhr,
  EventType.Fetch,
  EventType.WhiteScreen,
  EventType.Vue,
  EventType.React,
  EventType.OtherFrameworks,
]);

function payloadToReportData(payload: ReportPayloadAll): ReportData {
  const {
    id,
    deviceId,
    sessionId,
    traceId,
    timestamp,
    type,
    name,
    message,
    status,
    pageUrl,
    pageViewKind,
    ...details
  } = payload;
  const data: ReportData = {
    type,
    name,
    timestamp,
    message,
    status,
    traceId,
    id,
    ...(deviceId ? { deviceId } : {}),
    ...(sessionId ? { sessionId } : {}),
    url: sanitizeUrl(pageUrl ?? globalThis.location?.href ?? ""),
    userId: sentry.options.userId,
    anonymousId: sentry.options.anonymousId,
    visitorId: sentry.options.visitorId,
    projectId: sentry.options.projectId,
    sdkVersion: SDK_VERSION,
    deviceInfo: sentry.deviceInfo,
    runtime: sentry.runtime,
    payload: details,
    sampleRate: getEventSampleRate(type),
  };
  if (pageViewKind) data.pageViewKind = pageViewKind;
  if (status === "Error" && BREADCRUMB_EVENT_TYPES.has(type)) {
    data.breadcrumbs = breadcrumb
      .dump()
      .filter(
        (item) =>
          item.type !== type ||
          item.timestamp !== timestamp ||
          item.name !== name ||
          item.message !== message,
      );
  }
  return data;
}

export function runBeforeReportHook(
  payload: ReportPayloadAll,
): ReportData | null | Promise<ReportData | null> {
  const data = payloadToReportData(payload);
  if (!sentry.options.beforeSend) return data;
  const hookResult = sentry.options.beforeSend(data);
  if (isPromise(hookResult)) {
    return hookResult.then(normalizeReportHookResult);
  }
  return normalizeReportHookResult(hookResult);
}

function normalizeReportHookResult(
  hookResult: ReportData | false,
): ReportData | null {
  return hookResult === false ? null : hookResult;
}

export function applyBeforePushHook(
  sendData: readonly ReportData[],
): ReportData[] | Promise<ReportData[]> {
  const hookResult = sentry.options.beforeSendBatch
    ? sentry.options.beforeSendBatch(sendData)
    : sendData;
  if (isPromise(hookResult)) {
    return hookResult.then(normalizeBatchHookResult);
  }
  return normalizeBatchHookResult(hookResult);
}

function normalizeBatchHookResult(
  hookResult: readonly ReportData[] | false,
): ReportData[] {
  return hookResult === false ? [] : [...hookResult];
}

export interface ReportSnapshot {
  report: ReportData;
  estimatedBytes: number;
}

export function snapshotReport(report: ReportData): ReportSnapshot | null {
  const replay =
    report.type === EventType.ScreenRecord ? report.payload.event : undefined;
  if (typeof replay === "string" && replay.length > MAX_REPORT_BYTES - 8192)
    return null;
  let estimatedBytes = typeof replay === "string" ? replay.length * 2 : 0;
  const countBytes = (bytes: number) => {
    estimatedBytes += bytes;
  };
  const copyText = (value: string, limit = 8192) => {
    const text = value.slice(0, limit);
    countBytes(text.length * 2);
    return text;
  };
  const copyId = (id: string | undefined) =>
    id === undefined ? undefined : copyText(id, 128);
  const data = normalizeTelemetry(
    typeof replay === "string"
      ? { ...report.payload, event: undefined }
      : report.payload,
    countBytes,
  );
  const payload = stripSharedFields(
    data && typeof data === "object" && !Array.isArray(data) ? { ...data } : {},
  );
  if (typeof replay === "string") payload.event = replay;
  const snapshot: ReportData = {
    id: copyText(report.id, 128),
    type: report.type,
    name: copyText(report.name),
    message: copyText(report.message),
    status: report.status,
    timestamp: report.timestamp,
    traceId: copyText(report.traceId, 128),
    url: copyText(sanitizeUrl(report.url), 2048),
    projectId: copyText(report.projectId),
    sdkVersion: copyText(report.sdkVersion, 128),
    userId: copyText(report.userId),
    anonymousId: copyText(report.anonymousId),
    visitorId: copyText(report.visitorId),
    pageViewKind: report.pageViewKind,
    sampleRate: report.sampleRate,
    deviceInfo: report.deviceInfo && { ...report.deviceInfo },
    runtime: report.runtime && { ...report.runtime },
    payload,
    breadcrumbs: report.breadcrumbs?.slice(-100).map((crumb) => ({
      type: crumb.type,
      timestamp: crumb.timestamp,
      status: crumb.status,
      userAction: crumb.userAction,
      name: copyText(crumb.name, 256),
      message: copyText(crumb.message, 512),
    })),
  };
  const deviceId = copyId(report.deviceId);
  const sessionId = copyId(report.sessionId);
  if (deviceId !== undefined) snapshot.deviceId = deviceId;
  if (sessionId !== undefined) snapshot.sessionId = sessionId;
  return { report: snapshot, estimatedBytes: estimatedBytes + 512 };
}
