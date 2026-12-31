---
name: yukino-sentry
description: >-
  Browser monitoring, analytics, and Node.js reporting with @yukino.js/sentry.
  Use for @yukino.js/sentry, yukino-sentry, frontend monitoring, frontend error tracking,
  browser performance monitoring, declarative click tracking, exposure tracking,
  white-screen detection, screen recording, Web Vitals, PV/dwell-time, offline
  report caching, and browser observability in React, Vue, or vanilla TypeScript
  or JavaScript. Use when a frontend request says "add monitoring" or "add tracking".
  Covers yukino-sentry-* attributes, ReactErrorBoundary, vuePlugin, the Vite
  dev-server mock (sentryPlugin), the webpack dev-server mock (SentryWebpackPlugin
  and sentryMiddleware), the backend ingest server, and dev-time source map
  resolution. Also use for @yukino.js/sentry/node, Node.js error tracking,
  uncaughtException and unhandledRejection capture, and server-side reporting.
---

# Integrate Yukino Sentry

Identify where the code runs, the reporting endpoint, the project ID and the data the application may collect. Check the installed SDK version and the package README for the full API. In the repository, see `sentry/README.md` and `server/README.md`. Use `pnpm sdk:build` before testing another workspace against edited SDK source.

## Browser entry

Install `@yukino.js/sentry` with the application's package manager. Initialize once in the browser bootstrap. Use a same-origin endpoint when possible. On a server-rendered page, keep browser initialization in the client entry.

```ts
import { enablePlugin, init } from "@yukino.js/sentry";
import { PerformancePlugin } from "@yukino.js/sentry/plugins";

init({
  dsn: "/api/log",
  projectId: "storefront",
  tracePropagationTargets: [/^https:\/\/api\.example\.com\//],
});
enablePlugin(new PerformancePlugin());
```

Replace the sample target with trusted destinations or omit it to keep same-origin propagation. An explicit list replaces the defaults. Strings match substrings. Use `[]` to disable automatic propagation. For cross-origin requests allow `traceparent` on the receiving server.

- A blank endpoint or `disabled: true` leaves capture and plugins inactive. Repeated `init` preserves the running configuration. Use `await flush()` before intentional shutdown and `destroy()` to restore decorated methods and clear in-memory state.
- React applications can wrap the tree in `ReactErrorBoundary` from `@yukino.js/sentry/react`. A fallback callback receives an error and potentially unavailable error info. Use `errorInfo?.componentStack`.
- Vue 3 applications can use `app.use(vuePlugin, options)` from `@yukino.js/sentry/vue` before mounting. It initializes the SDK and forwards errors to the previous handler. Keep a single owner for initialization.
- Use `traceError(error)` for caught exceptions, `tracePerformance({ name, message, value })` for numeric measurements and `traceCustomEvent({ name, message, extra })` for application events. Avoid reporting an exception twice.
- Automatic page views and dwell events share `type: "PV"`. Count records with top-level `pageViewKind === "visit"`. Use `tracePageView` only for additional logical views. Each invocation starts a new trace.
- Declarative clicks use the nearest tracked element in the composed path. Set `yukino-sentry-ev`, `yukino-sentry-msg` and optionally `yukino-sentry-view`. Extra attributes such as `yukino-sentry-plan` become params. Use non-sensitive identifiers.
- Instantiate `ExposurePlugin` once, register it after initialization and observe mounted elements. Unobserve on component teardown. Configure `hasSkeleton` and `rootCssSelectors` for the actual application shell when using white-screen detection.

## Node.js entry

Use `@yukino.js/sentry/node` on Node.js 22.18 or later. Initialize once at startup with an absolute HTTP(S) endpoint. Restrict outgoing trace propagation to trusted services when the application contacts third parties.

```ts
import { continueTrace, init } from "@yukino.js/sentry/node";

init({
  dsn: "http://127.0.0.1:8088/api/log",
  projectId: "checkout",
  tracePropagationTargets: [],
});

// Express middleware
app.use((req, _res, next) =>
  continueTrace(req.headers.traceparent, () => next()),
);
```

Wrap the continuation so the trace context argument is never interpreted as an Express error. In Koa, return `continueTrace(ctx.get("traceparent"), () => next())`. Use `getActiveTraceContext()` and `getTraceparent()` within the callback. Keep per-request identity out of process-wide setters.

The default crash policy attempts delivery for up to two seconds and exits with code 1. Strict unhandled rejections are independent of `exitOnUncaughtException`. Review existing process handlers before enabling automatic capture. Await `flush()` in scripts and graceful shutdown handlers. Failed Node.js deliveries remain in memory.

## Privacy and delivery

Review consent and retention requirements. Leave fingerprinting, failed-response previews and recording disabled until needed. Filter breadcrumbs with `beforeBreadcrumb` and redact individual events with `beforeSend` before they reach browser storage. Review stacks, messages, URLs, identifiers and custom data. Batch hooks run later.

Enable a single `ScreenRecordPlugin` only after reviewing its privacy controls. Inputs and text are masked by default. Block sensitive regions explicitly. Review decoded attributes and resource URLs. Successful HTTP events never trigger recording. Match `payload.triggerEventId` to the original event and use `await unzipScreenRecord(record.payload.event)` from the plugins entry to inspect a recording.

## Verify the integration

1. For the collector, check `GET /api/health` and send a controlled test error. In development, Vite's `sentryPlugin` from `@yukino.js/sentry/vite` or webpack's `sentryPlugin` from `@yukino.js/sentry/webpack` can instead write JSONL under `logs/`. Set the same `dsn` path on the plugin and client. Do not proxy that path to another receiver at the same time.
2. Await `flush()`. Verify a POST returns 204 and inspect stored data. The protocol entry provides `decodeReportBatch`. Each envelope supports up to 100 events and 512 KiB. A successful Beacon enqueue alone cannot confirm persistence.
3. For tracing, check that related events share a trace ID and that unrelated requests have isolated contexts. Verify ignored requests stay excluded, identities are correct and sensitive fields are absent.
4. Keep production source maps private. Supply the collector with the matching build's maps before reporting a test exception. Verify the original frame and code snippet in Errors or via MCP.
