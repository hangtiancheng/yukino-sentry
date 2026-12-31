import { captureReports } from "./report-payloads.js";
let captured: ReturnType<typeof captureReports>;
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, h } from "vue";
import type { ErrorInfo, ReactNode } from "react";

import { DEFAULT_OPTIONS } from "@/constants/index.js";
import { destroy, flush } from "@/index.js";
import { ReactErrorBoundary } from "@/react.js";
import { EventType } from "@/types/index.js";
import { sentry } from "@/utils/index.js";
import { vuePlugin } from "@/vue.js";
import { findPayload, getPayloads } from "./report-payloads.js";

function getFrameworkPayload(
  name: string,
): Readonly<Record<string, unknown>> | null {
  const sendBeacon = captured;
  return findPayload(sendBeacon.mock.calls.flatMap(getPayloads), name);
}

describe("framework integrations", () => {
  afterEach(() => {
    destroy();
    vi.restoreAllMocks();
    sentry.setOptions(DEFAULT_OPTIONS);
  });

  it("chains Vue error handlers and reports Vue context", async () => {
    captured = captureReports();
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      cacheMaxLength: 1,
    });
    const originalHandler = vi.fn();
    const app = createApp({ render: () => h("div") });
    app.config.errorHandler = originalHandler;
    app.use(vuePlugin, { dsn: "/api/log", cacheMaxLength: 1 });

    const handler = app.config.errorHandler;
    expect(typeof handler).toBe("function");
    handler?.(new Error("vue boom"), null, "render");
    await flush();

    const payload = getFrameworkPayload("Error");
    destroy();
    expect(app.config.errorHandler).toBe(originalHandler);
    expect(originalHandler).toHaveBeenCalledWith(
      expect.any(Error),
      null,
      "render",
    );
    expect(payload).toMatchObject({
      type: EventType.Vue,
      message: "vue boom",
      extra: { context: { info: "render" } },
    });
  });

  it("reports React errors and renders fallback content", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    captured = captureReports();
    sentry.setOptions({
      ...DEFAULT_OPTIONS,
      dsn: "/api/log",
      cacheMaxLength: 1,
    });
    const fallback = (error: Error, errorInfo?: ErrorInfo): ReactNode =>
      `${error.message}:${errorInfo?.componentStack}`;
    const boundary = new ReactErrorBoundary({
      fallback,
      children: "child",
    });
    const errorInfo: ErrorInfo = { componentStack: "ComponentStack" };

    boundary.componentDidCatch(new Error("react boom"), errorInfo);
    boundary.state = { error: new Error("react boom"), errorInfo };
    await flush();

    expect(boundary.render()).toBe("react boom:ComponentStack");
    expect(getFrameworkPayload("Error")).toMatchObject({
      type: EventType.React,
      message: "react boom",
      extra: { context: errorInfo },
    });
  });
});
