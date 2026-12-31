import type { BreadcrumbItem, ReportData } from "./common.js";

import type { EventType } from "./enums.js";

export type BeforeSendHook = (
  data: ReportData,
) => Promise<ReportData | false> | ReportData | false;

export type BeforeSendBatchHook = (
  data: readonly ReportData[],
) => Promise<readonly ReportData[] | false> | readonly ReportData[] | false;

export type AfterSendHook = (
  data: readonly ReportData[],
) => Promise<void> | void;

export type BeforeBreadcrumbHook = (data: BreadcrumbItem) => BreadcrumbItem;

export interface Options {
  dsn: string;
  projectId: string;
  disabled: boolean;
  userId: string;
  enableXhr: boolean;
  enableFetch: boolean;
  enableClick: boolean;
  enableError: boolean;
  enableUnhandledRejection: boolean;
  enableHashChange: boolean;
  enableHistory: boolean;
  enableWhiteScreen: boolean;
  enableFingerprint: boolean;
  anonymousId: string;
  visitorId: string;
  screenRecordDurationMs: number;
  screenRecordEventTypes: EventType[];
  hasSkeleton: boolean;
  rootCssSelectors: string[];
  clickThrottleDelay: number;
  maxBreadcrumbs: number;
  repeatCodeError: boolean;
  enableHttpPerformance: boolean;
  captureHttpResponseBody: boolean;
  ignoreErrors: (string | RegExp)[];
  excludeAPIs: (string | RegExp)[];
  tracePropagationTargets?: (string | RegExp)[] | undefined;
  beforeBreadcrumb?: BeforeBreadcrumbHook | undefined;
  cacheMaxLength: number;
  cacheWaitingTime: number;
  maxQueueLength: number;
  retryIntervalMilliseconds: number;
  beforeSend?: BeforeSendHook | undefined;
  beforeSendBatch?: BeforeSendBatchHook | undefined;
  afterSend?: AfterSendHook | undefined;
  offlineCacheKey: string;
  tracesSampleRate: number;
  /** Per-event overrides; unspecified types use tracesSampleRate. */
  eventSampleRates: Partial<Record<EventType, number>>;
  debug: boolean;
}
