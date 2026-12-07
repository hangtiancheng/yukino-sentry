import { EventType, Status } from "../types";
import { getBaseData } from "../utils";
import { sanitizeUrl } from "../utils/telemetry-url.js";
import { renewTraceContext } from "./trace.js";
import reporter from "../reporter/index.js";

const minimumDwellTime = 100;

interface PageState {
  readonly url: string;
  readonly referrer: string;
  startedAt: number | undefined;
  readonly traceId: string;
  readonly name: string;
}

let currentPage: PageState | null = null;

function getCurrentUrl(): string {
  return globalThis.location?.href ?? "";
}

function sendPageView(page: PageState, immediate: boolean): void {
  reporter.send(
    {
      ...getBaseData(),
      type: EventType.PV,
      name: page.name,
      pageViewKind: "visit",
      pageUrl: page.url,
      traceId: page.traceId,
      status: Status.OK,
      extra: {
        referrer: page.referrer,
      },
    },
    immediate,
  );
}

function sendDwellTime(
  page: PageState,
  duration: number,
  immediate: boolean,
): void {
  if (duration <= minimumDwellTime) {
    return;
  }
  reporter.send(
    {
      ...getBaseData(),
      type: EventType.PV,
      name: "PageDwell",
      pageViewKind: "dwell",
      pageUrl: page.url,
      traceId: page.traceId,
      status: Status.OK,
      extra: {
        duration,
      },
    },
    immediate,
  );
}

function createPageState(
  url: string,
  referrer: string,
  name: string,
): PageState {
  const trace = renewTraceContext();
  return {
    url,
    referrer: sanitizeUrl(referrer),
    traceId: trace.traceId,
    name,
    startedAt: performance.now(),
  };
}

export function initPageView(): void {
  currentPage = createPageState(
    sanitizeUrl(getCurrentUrl()),
    globalThis.document?.referrer ?? "",
    "PageLoad",
  );
  sendPageView(currentPage, true);
}

export function recordRoutePageView(
  to: string,
  from: string,
  name: string,
): void {
  const baseUrl = globalThis.location.href;
  const normalizedTo = sanitizeUrl(new URL(to, baseUrl).href);
  const normalizedFrom = new URL(from, baseUrl).href;
  if (currentPage?.url === normalizedTo) {
    return;
  }
  flushCurrentPageDwell(false);
  currentPage = createPageState(normalizedTo, normalizedFrom, name);
  sendPageView(currentPage, false);
}

export function flushCurrentPageDwell(immediate: boolean): void {
  if (currentPage?.startedAt === undefined) return;
  const duration = Math.round(performance.now() - currentPage.startedAt);
  currentPage.startedAt = undefined;
  sendDwellTime(currentPage, duration, immediate);
}

export function resumePageDwell(): void {
  if (currentPage) currentPage.startedAt ??= performance.now();
}

export function resetPageView(): void {
  currentPage = null;
}
