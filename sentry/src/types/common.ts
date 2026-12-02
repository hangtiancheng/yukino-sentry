import type { BreadcrumbType, EventType, Status } from "./enums.js";

import type { Options } from "./options.js";

export interface Sentry {
  codeErrors: { has(value: string): boolean; add(value: string): void };
  options: Options;
  shouldScreenRecord: boolean;
  deviceInfo: DeviceInfo;
  setOptions: (newOptions: Partial<Options>) => void;
}

export interface BreadcrumbItem extends ReportPayload {
  userAction: BreadcrumbType;
}

export interface DeviceInfo {
  browserName: string;
  browserVersion: string;
  osName: string;
  osVersion: string;
  userAgent: string;
  deviceType: string;
  deviceModel: string;
  language: string;
  screenResolution: string;
}

export interface TraceContext {
  traceId: string;
  spanId: string;
}

export interface ReportPayload {
  /** Present on page-view and dwell records. Absent on historical records. */
  pageViewKind?: "visit" | "dwell" | undefined;
  id: string;
  deviceId?: string;
  sessionId?: string;
  traceId: string;
  type: EventType;
  name: string;
  time: string;
  timestamp: number;
  message: string;
  status: Status;
}

export interface HttpData extends ReportPayload {
  method: string;
  api: string;
  spanId: string;
  elapsedTime: number;
  statusCode: number;
  requestData?: unknown;
  responseData?: unknown;
  serverTiming?: readonly string[];
}

export interface ResourceError extends ReportPayload {
  src: string;
  href: string;
}

interface PerformanceMetricData extends ReportPayload {
  value: number;
  rating?: "good" | "needs-improvement" | "poor";
}

export interface PerformanceResourceTiming {
  readonly name: string;
  readonly initiatorType: string;
  readonly startTime: number;
  readonly responseEnd: number;
  readonly duration: number;
  readonly transferSize: number;
  readonly encodedBodySize: number;
  readonly decodedBodySize: number;
  readonly fromCache: boolean;
}

interface PerformanceResourceListData extends ReportPayload {
  resourceList: readonly PerformanceResourceTiming[];
}
export interface PerformanceEntry {
  readonly name: string;
  readonly entryType: string;
  readonly startTime: number;
  readonly duration: number;
}

interface PerformanceLongTaskData extends ReportPayload {
  longTasks: PerformanceEntry[];
}

interface PerformanceMemoryData extends ReportPayload {
  memory: unknown;
}

interface PerformanceExtraData extends ReportPayload {
  extra: unknown;
  value?: number;
}

export type PerformanceData =
  | PerformanceMetricData
  | PerformanceResourceListData
  | PerformanceLongTaskData
  | PerformanceMemoryData
  | PerformanceExtraData;

export interface CodeError extends ReportPayload {
  line: number;
  column: number;
  extra?: string;
}

export interface ScreenRecordData extends ReportPayload {
  event: string;
  eventCount?: number;
}

export interface ExposureData extends ReportPayload {
  extra: {
    readonly threshold: number;
    readonly observeTime: number;
    readonly showTime: number;
    readonly showEndTime: number;
    readonly duration: number;
    readonly params: Readonly<Record<string, unknown>>;
  };
}

export interface RouteData extends ReportPayload {
  from: string;
  to: string;
}

export type BaseDataWithEvent = ReportPayload & {
  extra: unknown;
};

export type ReportPayloadAll =
  | BaseDataWithEvent
  | HttpData
  | ResourceError
  | PerformanceData
  | CodeError
  | ExposureData
  | ScreenRecordData
  | RouteData
  | BatchErrorData;

export interface BatchErrorData extends ReportPayload {
  batchError: true;
  batchErrorLength: number;
  batchErrorLastHappenTime: number;
}

export type OnReportWhiteScreenData = (data: BaseDataWithEvent) => void;

export type OnReportPerformanceData = (data: PerformanceData) => void;

export interface ReportData<
  T extends ReportPayloadAll = ReportPayloadAll,
> extends ReportPayload {
  /** Effective event admission probability; absent on historical records. */
  sampleRate?: number | undefined;
  url: string;
  userId: string;
  anonymousId: string;
  visitorId: string;
  projectId: string;
  sdkVersion: string;
  breadcrumbs?: BreadcrumbItem[] | undefined;
  deviceInfo: DeviceInfo;
  payload: T;
}

export interface DataReporter {
  send(payload: ReportPayloadAll, immediate?: boolean): Promise<void>;
  flush(): Promise<void>;
  flushOfflineCache(): Promise<void>;
}

export interface ExtendedErrorEvent extends Event {
  target: EventTarget & {
    src?: string;
    href?: string;
    localName: string;
  };
}
