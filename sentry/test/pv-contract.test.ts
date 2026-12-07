import { afterEach, describe, expect, it, vi } from "vitest";

import { tracePageView } from "@/core/api.js";
import {
  flushCurrentPageDwell,
  initPageView,
  recordRoutePageView,
  resetPageView,
} from "@/core/pv-lifecycle.js";
import reporter from "@/reporter/index.js";
import { EventType } from "@/types/index.js";

vi.mock("../src/reporter/index.js", () => ({ default: { send: vi.fn() } }));

describe("page-view aggregation contract", () => {
  afterEach(() => {
    resetPageView();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("counts two visits for A to B, ignoring duplicate routes and dwell flushes", () => {
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockImplementation(() => Date.now());
    const pageA = location.href;
    const pageB = new URL("/page-b", pageA).href;
    initPageView();
    vi.advanceTimersByTime(150);
    recordRoutePageView(pageB, pageA, "HistoryChange");
    recordRoutePageView(pageB, pageA, "HistoryChange");
    vi.advanceTimersByTime(200);
    flushCurrentPageDwell(true);
    const payloads = vi
      .mocked(reporter.send)
      .mock.calls.map(([payload]) => payload);
    expect(
      payloads.map((payload) => [payload.type, payload.pageViewKind]),
    ).toEqual([
      [EventType.PV, "visit"],
      [EventType.PV, "dwell"],
      [EventType.PV, "visit"],
      [EventType.PV, "dwell"],
    ]);
    expect(
      payloads.filter((payload) => payload.pageViewKind === "visit"),
    ).toHaveLength(2);
  });

  it("counts every manual call as a visit without replacing automatic route state", () => {
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockImplementation(() => Date.now());
    initPageView();
    tracePageView({ name: "PageDwell" });
    tracePageView();
    vi.advanceTimersByTime(150);
    recordRoutePageView(location.href, location.href, "HistoryChange");
    flushCurrentPageDwell(true);
    const payloads = vi
      .mocked(reporter.send)
      .mock.calls.map(([payload]) => payload);
    expect(payloads.map((payload) => payload.pageViewKind)).toEqual([
      "visit",
      "visit",
      "visit",
      "dwell",
    ]);
    expect(payloads[3]?.pageUrl).toBe(location.href);
  });

  it("keeps one visit for query and anchor changes, and counts hash routes", () => {
    initPageView();
    const url = location.href;
    recordRoutePageView("?search=private", url, "HistoryChange");
    recordRoutePageView("#heading", url, "HashChange");
    recordRoutePageView("#/reports?search=private", url, "HashChange");
    const pages = vi
      .mocked(reporter.send)
      .mock.calls.map(([payload]) => payload)
      .filter((payload) => payload.pageViewKind === "visit");
    expect(pages.map((page) => page.pageUrl)).toEqual([url, url + "#/reports"]);
  });
});
