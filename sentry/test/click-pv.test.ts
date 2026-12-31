import { captureReports } from "./report-payloads.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_OPTIONS } from "@/constants/index.js";
import { destroy, flush, init } from "@/index.js";
import { EventType } from "@/types/index.js";
import { sentry } from "@/utils/index.js";

import { getPayloads } from "./report-payloads.js";

describe("declarative click and page view dwell tracking", () => {
  afterEach(() => {
    destroy();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.restoreAllMocks();
    sentry.setOptions(DEFAULT_OPTIONS);
  });

  it("reports @yukino.js/sentry declarative click metadata", async () => {
    const sendBeacon = captureReports();
    document.body.innerHTML = `
      <section yukino-sentry-view="profile-card" yukino-sentry-src="home">
        <button yukino-sentry-ev="save-profile" yukino-sentry-msg="Save profile">
          Save
        </button>
      </section>
    `;
    init({
      dsn: "/api/log",
      cacheMaxLength: 1,
      enableError: false,
      enableFetch: false,
      enableHashChange: false,
      enableHistory: false,
      enableUnhandledRejection: false,
      enableWhiteScreen: false,
      enableXhr: false,
    });
    await flush();
    sendBeacon.mockClear();

    document
      .querySelector("button")
      ?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, composed: true }),
      );
    await flush();

    const payload = getPayloads(sendBeacon.mock.calls[0] ?? [])[0];
    expect(payload).toMatchObject({
      type: EventType.Click,
      name: "save-profile",
      message: "Save profile",
      extra: {
        params: {},
      },
    });
  });

  it("reports container params when the clicked child has no track attrs", async () => {
    const sendBeacon = captureReports();
    document.body.innerHTML = `
      <section yukino-sentry-view="card" yukino-sentry-area="hero">
        <span>Open</span>
      </section>
    `;
    init({
      dsn: "/api/log",
      cacheMaxLength: 1,
      enableError: false,
      enableFetch: false,
      enableHashChange: false,
      enableHistory: false,
      enableUnhandledRejection: false,
      enableWhiteScreen: false,
      enableXhr: false,
    });
    await flush();
    sendBeacon.mockClear();

    document
      .querySelector("span")
      ?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, composed: true }),
      );
    await flush();

    const payload = getPayloads(sendBeacon.mock.calls[0] ?? [])[0];
    expect(payload).toMatchObject({
      name: "card",
      extra: {
        params: { area: "hero" },
      },
    });
  });

  it("reports previous page dwell before route page view", async () => {
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockImplementation(() => Date.now());
    const sendBeacon = captureReports();
    init({
      dsn: "/api/log",
      cacheMaxLength: 1,
      enableClick: false,
      enableError: false,
      enableFetch: false,
      enableHashChange: false,
      enableUnhandledRejection: false,
      enableWhiteScreen: false,
      enableXhr: false,
    });
    await flush();
    sendBeacon.mockClear();

    vi.advanceTimersByTime(101);
    history.pushState({}, "", "/next");
    await flush();

    const payloads = sendBeacon.mock.calls.flatMap(getPayloads);
    expect(payloads[0]).toMatchObject({
      type: EventType.PV,
      name: "PageDwell",
      extra: { duration: 101 },
    });
    expect(payloads[1]).toMatchObject({
      type: EventType.PV,
      name: "HistoryChange",
      url: "http://localhost:3000/next",
    });
  });
});
