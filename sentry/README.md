# @yukino.js/sentry

Use Yukino Sentry to report exceptions, requests, performance metrics and interactions from a browser or Node.js service. Both runtimes send versioned JSON batches to a [collector](https://github.com/hangtiancheng/yukino-sentry/tree/main/server). Choose the browser entry for a web application or the [Node.js entry](#nodejs-sdk) for a service.

## Installation

```bash
npm install @yukino.js/sentry
```

The Node.js entry requires Node.js 22.18 or newer. React, Vue, Vite and webpack integrations use optional peer dependencies. The development endpoints support Vite 7 or 8 and webpack 5 with webpack-dev-server 5 or 6. Install them only when the matching integration is used.

```bash
npm install react
```

```bash
npm install vue
```

## Package Exports

```ts
import { init, destroy, isInitialized, enablePlugin } from "@yukino.js/sentry";
import {
  PerformancePlugin,
  ScreenRecordPlugin,
  ExposurePlugin,
} from "@yukino.js/sentry/plugins";
import { ReactErrorBoundary } from "@yukino.js/sentry/react";
import { vuePlugin } from "@yukino.js/sentry/vue";
import { init as initNode, traceError, flush } from "@yukino.js/sentry/node";
```

All code entry points ship ESM, CommonJS and TypeScript declarations. Read the installed version from `@yukino.js/sentry/package.json`.

`@yukino.js/sentry/protocol` exports the versioned envelope codec for ingest services and dev tools.

## Quick Start

Configure a same-origin proxy to the collector. Run this once in the browser entry point.

```ts
import { init, enablePlugin } from "@yukino.js/sentry";
import { PerformancePlugin } from "@yukino.js/sentry/plugins";

init({
  dsn: "/api/log",
  projectId: "frontend-app",
});
enablePlugin(new PerformancePlugin());
```

Check for a POST after the first batch delay. A successful collector write returns 204. A blank `dsn` or `disabled: true` leaves the SDK inactive. Plugin registration requires successful initialization. Invalid option types throw during validation.

Review data collection before enabling response previews, fingerprinting or recording. URL cleanup cannot remove sensitive data from arbitrary messages, stacks or custom fields. Redact these in `beforeSend` before they enter the offline queue.

## Lifecycle APIs

### init

`init(options)` validates the input with zod, merges it with default options, writes runtime configuration, installs capture listeners, starts page-view lifecycle tracking, and initializes visitor identity when enabled.

```ts
import { init } from "@yukino.js/sentry";

init({
  dsn: "/api/log",
  projectId: "checkout-web",
  userId: "user-001",
  enableFetch: true,
  enableXhr: true,
  enableClick: true,
});
```

### destroy

`destroy()` cleans plugin instances, event subscriptions, browser listeners, and decorated global methods, and resets per-session state (breadcrumbs, error deduplication, queued reports).

```ts
import { destroy } from "@yukino.js/sentry";

destroy();
```

Use it when resetting tests, unloading a micro-frontend, or dynamically disabling monitoring.

### isInitialized

```ts
import { init, isInitialized } from "@yukino.js/sentry";

if (!isInitialized()) {
  init({ dsn: "/api/log" });
}
```

## Configuration

`init` accepts partial options. Values not provided by the caller use SDK defaults.

| Option                      | Type                                 | Default                                             | Description                                            |
| --------------------------- | ------------------------------------ | --------------------------------------------------- | ------------------------------------------------------ |
| `dsn`                       | `string`                             | `""`                                                | Report endpoint. Required for initialization.          |
| `projectId`                 | `string`                             | `"unknown"`                                         | Project identifier.                                    |
| `userId`                    | `string`                             | `"unknown"`                                         | Current user identifier.                               |
| `disabled`                  | `boolean`                            | `false`                                             | Disable the SDK.                                       |
| `enableXhr`                 | `boolean`                            | `true`                                              | Capture XMLHttpRequest requests.                       |
| `enableFetch`               | `boolean`                            | `true`                                              | Capture fetch requests.                                |
| `enableClick`               | `boolean`                            | `true`                                              | Capture declarative click events.                      |
| `enableError`               | `boolean`                            | `true`                                              | Capture runtime and resource errors.                   |
| `enableUnhandledRejection`  | `boolean`                            | `true`                                              | Capture unhandled promise rejections.                  |
| `enableHashChange`          | `boolean`                            | `true`                                              | Capture hash navigation.                               |
| `enableHistory`             | `boolean`                            | `true`                                              | Capture history navigation.                            |
| `enableWhiteScreen`         | `boolean`                            | `true`                                              | Enable white-screen detection.                         |
| `enableFingerprint`         | `boolean`                            | `false`                                             | Enable FingerprintJS anonymous visitor identity.       |
| `anonymousId`               | `string`                             | `"unknown"`                                         | SDK-generated anonymous visitor id.                    |
| `visitorId`                 | `string`                             | `"unknown"`                                         | Backend-bound visitor id.                              |
| `screenRecordDurationMs`    | `number`                             | `3000`                                              | Rolling screen record window length.                   |
| `screenRecordEventTypes`    | `EventType[]`                        | `[Error, Xhr, Fetch, Resource, UnhandledRejection]` | Event types that trigger screen record reporting.      |
| `hasSkeleton`               | `boolean`                            | `false`                                             | Whether the page has a skeleton screen.                |
| `rootCssSelectors`          | `string[]`                           | `["html", "body", "#app", "#root"]`                 | Root selectors used by white-screen detection.         |
| `clickThrottleDelay`        | `number`                             | `0`                                                 | Click capture throttle delay in milliseconds.          |
| `maxBreadcrumbs`            | `number`                             | `30`                                                | Breadcrumb capacity from 1 to 100.                     |
| `repeatCodeError`           | `boolean`                            | `false`                                             | Report duplicate code errors.                          |
| `enableHttpPerformance`     | `boolean`                            | `false`                                             | Report successful Fetch and XHR requests.              |
| `captureHttpResponseBody`   | `boolean`                            | `false`                                             | Capture a bounded preview of failed textual responses. |
| `ignoreErrors`              | `(string \| RegExp)[]`               | `[]`                                                | Runtime error ignore rules.                            |
| `excludeAPIs`               | `(string \| RegExp)[]`               | `[]`                                                | HTTP request ignore rules.                             |
| `tracePropagationTargets`   | `(string \| RegExp)[]`               | `undefined`                                         | Destinations for automatic trace headers.              |
| `cacheMaxLength`            | `number`                             | `10`                                                | Maximum batch size.                                    |
| `cacheWaitingTime`          | `number`                             | `2000`                                              | Batch wait time in milliseconds.                       |
| `maxQueueLength`            | `number`                             | `200`                                               | Queued event limit from 1 to 1,000.                    |
| `retryIntervalMilliseconds` | `number`                             | `60000`                                             | Maximum automatic delivery backoff.                    |
| `offlineCacheKey`           | `string`                             | `"yukino_sentry_offline_cache"`                     | localStorage key for offline cache.                    |
| `tracesSampleRate`          | `number`                             | `1`                                                 | Global event sampling fallback, from 0 to 1.           |
| `eventSampleRates`          | `Partial<Record<EventType, number>>` | `{}`                                                | Per-event sampling overrides, from 0 to 1.             |
| `beforeBreadcrumb`          | `function`                           | `undefined`                                         | Hook before storing a breadcrumb.                      |
| `beforeSend`                | `function`                           | `undefined`                                         | Hook before one event enters Reporter queue.           |
| `beforeSendBatch`           | `function`                           | `undefined`                                         | Hook before a batch enters transport.                  |
| `afterSend`                 | `function`                           | `undefined`                                         | Hook after a batch enters transport successfully.      |

Example production configuration:

```ts
import { init } from "@yukino.js/sentry";

init({
  dsn: "https://example.com/api/log",
  projectId: "production-web",
  userId: "unknown",
  enableFingerprint: true,
  enableHttpPerformance: true,
  tracesSampleRate: 1,
  excludeAPIs: ["https://example.com/api/log"],
  ignoreErrors: [/ResizeObserver loop limit exceeded/],
});
```

## Report Data

The SDK sends a versioned JSON envelope with a 100-event and 512 KiB limit per request. The batch stores SDK and runtime metadata, identities, page URLs, traces, and breadcrumbs in shared tables. Events carry their unique ID, timestamp in Unix milliseconds, event type, name, and event-specific `data`. They reference shared values by index. The encoder omits empty messages, the default `OK` status, and a sample rate of 1.

`beforeSend`, `beforeSendBatch`, and `afterSend` work with `ReportData`. It has a single set of common fields at the top level. `payload` contains only event-specific fields such as `statusCode`, `elapsedTime`, or custom `extra`. A receiver can use `decodeReportBatch` from `@yukino.js/sentry/protocol` to validate an envelope and recover this shape.

The browser sends browser and device metadata. Node.js sends `runtime` with the Node.js version, platform, and architecture and uses a process-local session ID. The bundled collector and dashboard use this protocol.

## Event Types

The SDK can report the following event categories:

| Type                       | Description                               |
| -------------------------- | ----------------------------------------- |
| `XMLHttpRequest`           | XHR request.                              |
| `fetch`                    | fetch request.                            |
| `Click`                    | Declarative click.                        |
| `Event hashchange`         | Hash navigation.                          |
| `History`                  | History navigation.                       |
| `Resource`                 | Static resource load failure.             |
| `Event unhandledrejection` | Unhandled promise rejection.              |
| `Error`                    | JavaScript runtime error.                 |
| `Vue`                      | Vue error.                                |
| `React`                    | React error.                              |
| `OtherFrameworks`          | Error from another framework integration. |
| `Performance`              | Performance metric.                       |
| `ScreenRecord`             | Screen record payload.                    |
| `Exposure`                 | Exposure duration event.                  |
| `WhiteScreen`              | White-screen event.                       |
| `Custom`                   | Custom business event.                    |
| `PV`                       | Page view and dwell-time event.           |

## Error Capture

The SDK captures:

- `window` `error` events.
- Static resource load errors.
- `console.error` error objects or error text.
- Unhandled promise rejections.
- React ErrorBoundary errors.
- Vue `app.config.errorHandler` errors.

Repeated errors with the same fingerprint are suppressed for ten seconds by default. The cache holds up to 1,000 fingerprints. Browser code errors are buffered for up to two seconds or 100 entries. A group of at least five matching entries produces one aggregate with `batchErrorLength` and `batchErrorLastHappenTime`. Enable duplicate reporting with:

```ts
init({
  dsn: "/api/log",
  repeatCodeError: true,
});
```

Ignore known noise:

```ts
init({
  dsn: "/api/log",
  ignoreErrors: ["Script error.", /ResizeObserver loop limit exceeded/],
});
```

## HTTP Capture

The SDK captures the method, sanitized URL, status code, monotonic elapsed time, span ID, and any available `Server-Timing` values. Set `enableHttpPerformance: true` to include successful requests alongside failures with the same Fetch or XHR schema.

Request bodies are excluded. Setting `captureHttpResponseBody: true` enables a bounded preview of failed textual responses. Fetch reads at most 4 KiB from a cloned stream with a 500 ms timeout. XHR captures at most 4,096 characters from text responses. Fetch telemetry leaves the original response stream available to the application.

The SDK skips its ingest endpoint and caller-aborted Fetch requests. Configure `excludeAPIs` with exact strings or regular expressions. Automatic telemetry URLs remove user credentials and query parameters and preserve hash-router paths.

## Distributed Tracing

The browser creates a trace for a visit. `getTraceContext()` exposes the current trace and span IDs. Instrumented requests propagate the trace through the W3C `traceparent` header. Trace IDs use 32 hexadecimal characters and span IDs use 16.

Browser propagation defaults to same-origin requests. Node.js defaults to all destinations. An explicit list replaces these defaults. Strings match substrings, regular expressions match the request URL and `[]` disables automatic propagation. Prefer anchored patterns for trusted destinations. Configure the receiving server to allow `traceparent` for cross-origin requests.

```ts
import { init } from "@yukino.js/sentry";

init({
  dsn: "/api/log",
  tracePropagationTargets: [/^https:\/\/api\.example\.com\//],
});
```

After initializing the Node.js SDK, wrap the request handler with `continueTrace`. It runs the callback in an isolated asynchronous context and starts a trace if the incoming header is missing or invalid. These examples assume an existing application.

```ts
import { continueTrace } from "@yukino.js/sentry/node";

// Express
app.use((req, _res, next) =>
  continueTrace(req.headers.traceparent, () => next()),
);

// Koa
koa.use((ctx, next) => continueTrace(ctx.get("traceparent"), () => next()));
```

Within the callback, `getActiveTraceContext()` returns the trace context and `getTraceparent()` formats a header for a manually instrumented downstream request. Both return `undefined` outside the context. Use `GET /api/logs/trace?traceId=...` on the collector to inspect related events.

## Page Views and Dwell Time

The SDK reports an initial `PageLoad` PV event during initialization.

On hash or history route changes, it:

- Deduplicates unchanged URLs.
- Reports `PageDwell` for the previous page.
- Reports a new PV for the next page.
- Flushes current dwell time on `pagehide` when possible.

Dwell time less than or equal to 100 ms is ignored to reduce noise.

Use the top-level `pageViewKind` on decoded `ReportData` to distinguish visits and dwell events.

```ts
const visits = reports.filter(
  (event) => event.type === "PV" && event.pageViewKind === "visit",
);
```

For a navigation from A to B after more than 100 ms, the SDK sends A’s visit, A’s dwell and B’s visit. That sequence counts as two visits.

Manual page-view reporting:

```ts
import { tracePageView } from "@yukino.js/sentry";

tracePageView({
  name: "ProductDetail",
  message: "Product details",
  extra: {
    productId: "sku-001",
  },
});
```

Each `tracePageView` call adds a visit, including repeated calls for the same URL. It renews trace context but does not change the automatic route/dwell state. Calling it for a route already tracked automatically will add another visit; reserve manual calls for additional application-defined views.

## Declarative Clicks

Declarative click tracking uses `yukino-sentry-*` attributes. Plain clicks are not reported unless the clicked element or one of its composed path ancestors has a tracking attribute.

```html
<section yukino-sentry-view="profile-card" yukino-sentry-src="home">
  <button yukino-sentry-ev="save-profile" yukino-sentry-msg="Save">Save</button>
</section>
```

Reserved attributes:

| Attribute            | Description                    |
| -------------------- | ------------------------------ |
| `yukino-sentry-ev`   | Explicit event ID.             |
| `yukino-sentry-msg`  | Human-readable message.        |
| `yukino-sentry-view` | View ID and event ID fallback. |

The click needs an `ev`, `msg` or `view` attribute somewhere on its path. The first element with any `yukino-sentry-*` attribute supplies the custom `params`. Event ID lookup checks `ev`, `title`, `view` and finally the element tag.

```html
<a
  yukino-sentry-ev="open-banner"
  yukino-sentry-msg="Open campaign banner"
  yukino-sentry-campaign="spring"
  yukino-sentry-rank="1"
>
  Campaign
</a>
```

Look in `payload.extra` on a decoded click for these fields.

| Field         | Type                                       | Description                                                                      |
| ------------- | ------------------------------------------ | -------------------------------------------------------------------------------- |
| `x`           | `number`                                   | Click X coordinate (element offset + scroll offset).                             |
| `y`           | `number`                                   | Click Y coordinate (element offset + scroll offset).                             |
| `params`      | `Readonly<Record<string, string \| null>>` | Custom `yukino-sentry-*` attributes (excluding reserved keys).                   |
| `elementPath` | `string`                                   | CSS-selector-like ancestor path (nearest 5 levels with id/class, max 128 chars). |

## White-Screen Detection

White-screen detection samples viewport points every second after the page is ready and checks whether those points still resolve to configured root elements. Sampling stops as soon as real content is observed; a white screen is reported only when the page stays blank for 10 consecutive samples. In skeleton mode the first sample records a baseline of on-screen selectors, and a report is sent only when the skeleton never transitions to different content within the sampling window.

Default root selectors:

```ts
["html", "body", "#app", "#root"];
```

```ts
init({
  dsn: "/api/log",
  enableWhiteScreen: true,
  rootCssSelectors: ["html", "body", "#app"],
});
```

Skeleton-screen pages can enable skeleton mode:

```ts
init({
  dsn: "/api/log",
  enableWhiteScreen: true,
  hasSkeleton: true,
});
```

## Visitor Identity

The SDK tracks three identity values:

| Field         | Description                                                         |
| ------------- | ------------------------------------------------------------------- |
| `anonymousId` | Anonymous visitor id generated by FingerprintJS and stored locally. |
| `visitorId`   | Backend-bound visitor id.                                           |
| `userId`      | Current logged-in user id.                                          |

Enable FingerprintJS:

```ts
import { getIdentity, init } from "@yukino.js/sentry";

init({
  dsn: "/api/log",
  enableFingerprint: true,
});

// Fingerprinting is asynchronous. The initial identity can still be unknown.
console.log(getIdentity());
```

Update user and visitor ids:

```ts
import { setUserId, setVisitorId } from "@yukino.js/sentry";

setUserId("user-001");
setVisitorId("visitor-001");
```

Read identity:

```ts
import { getIdentity } from "@yukino.js/sentry";

const identity = getIdentity();
```

`anonymousId` is stored in localStorage with the key `yukino_sentry_anonymous_id`.

## Reporter

The SDK batches events by count, encoded bytes, and the time since the first queued event. One active drain sends batches using Fetch and waits for a successful HTTP response. Size errors split batches. Temporary failures retry with exponential backoff and jitter and honor `Retry-After`. Permanent responses drop the rejected events so the queue can keep moving.

Browser page exit uses Beacon within a shared 60 KiB budget and falls back to keepalive Fetch. A bounded localStorage cache is scoped to the endpoint, project, and browser session. Browser caches are restored on startup. Node.js queues events in memory.

`await flush()` settles pending event hooks and drains sendable events. A failed attempt can leave events queued for retry. `afterSend` runs after a successful response or browser acceptance of a page-exit Beacon. To redact custom data before it reaches offline storage, use `beforeSend`.

## Reporter Hooks

Register hooks after initialization or provide equivalent hooks in `init` options.

```ts
import { afterSend, beforeSend, beforeSendBatch } from "@yukino.js/sentry";

beforeSend((data) => {
  if (data.type === "Click") {
    return false;
  }
  return data;
});

beforeSendBatch((eventList) => {
  return eventList.filter((item) => item.status !== "OK");
});

afterSend((eventList) => {
  console.log("reported", eventList.length);
});
```

Hooks can also be supplied during initialization.

```ts
init({
  dsn: "/api/log",
  beforeSend(data) {
    return data;
  },
  beforeSendBatch(eventList) {
    return eventList;
  },
  afterSend(eventList) {
    console.log(eventList.length);
  },
});
```

## Manual APIs

### traceError

```ts
import { traceError } from "@yukino.js/sentry";

try {
  throw new Error("Unexpected state");
} catch (error) {
  traceError(error);
}
```

### tracePerformance

```ts
import { tracePerformance } from "@yukino.js/sentry";

tracePerformance({
  name: "SearchLatency",
  message: "/api/search",
  value: 128,
});
```

### traceCustomEvent

```ts
import { traceCustomEvent } from "@yukino.js/sentry";

traceCustomEvent({
  name: "CheckoutSuccess",
  message: "Submit order",
  extra: {
    orderId: "order-001",
  },
});
```

### tracePageView

```ts
import { tracePageView } from "@yukino.js/sentry";

tracePageView({
  name: "ManualPageView",
  message: "Product details",
});
```

## Plugin System

Plugins extend the SDK without coupling optional capabilities to the core entry. A plugin class extends `SentryPlugin`, implements `init`, and can implement `destroy` for cleanup.

```ts
import { enablePlugin } from "@yukino.js/sentry";
import { PerformancePlugin } from "@yukino.js/sentry/plugins";

enablePlugin(new PerformancePlugin());
```

Enabled plugins are stored in the plugin registry. `destroy()` calls each plugin's `destroy()` method when available.

## PerformancePlugin

```ts
import { enablePlugin } from "@yukino.js/sentry";
import { PerformancePlugin } from "@yukino.js/sentry/plugins";

enablePlugin(new PerformancePlugin());
```

The plugin collects:

- Web Vitals.
- Navigation Timing page-load metrics.
- Resource Timing metrics.
- Long Task entries.
- Fallback resource-element timing for dynamically inserted resources.
- `performance.measureUserAgentSpecificMemory` when supported.

Unsupported browser capabilities are skipped safely.

## ScreenRecordPlugin

```ts
import { enablePlugin } from "@yukino.js/sentry";
import {
  ScreenRecordPlugin,
  unzipScreenRecord,
} from "@yukino.js/sentry/plugins";

// Pass rrweb privacy controls through recordOptions.
enablePlugin(
  new ScreenRecordPlugin({
    durationMs: 5000,
    recordOptions: {
      maskAllInputs: true,
      maskTextSelector: ".sensitive", // mask selected text instead of all text
      blockSelector: "[data-private]", // omit this region's contents
      maskInputFn: () => "[redacted]",
      recordCanvas: false,
      inlineImages: false,
    },
  }),
);
```

Register one recorder after initialization. Constructor options `durationMs` and `eventTypes` override `screenRecordDurationMs` and `screenRecordEventTypes` from `init`. Successful HTTP reports do not trigger recordings. The rrweb window is limited to 1,000 events and 1,048,576 serialized characters. Oversized recordings may be discarded. When the SDK queues a matching event, the plugin can upload the current window as a `ScreenRecord` with the same trace ID and a `triggerEventId` pointing to that event.

`recordOptions` accepts rrweb's `maskAllInputs`, `maskInputOptions`, `maskInputFn`, `maskTextClass`, `maskTextSelector`, `maskTextFn`, `blockClass`, `blockSelector`, `ignoreClass`, `ignoreSelector`, `recordCanvas`, and `inlineImages`, with types derived from the installed recorder. Custom masking callbacks are passed through unchanged. The plugin owns `emit` and `checkoutEveryNms`; use `durationMs` to configure the recording window.

The defaults mask all inputs and DOM text, disable canvas recording and disable image inlining. The example narrows text masking to `.sensitive`. Leave `maskTextSelector` at its default of `"*"` unless you have reviewed other visible text. To mask individual input types, set `maskAllInputs: false` and include `password: true` in `maskInputOptions`.

Masking text and input values does not redact every DOM attribute, URL, or external asset. Disabling image inlining still records image URLs. Block sensitive regions with `blockSelector`/`blockClass`, and inspect decoded events as well as replay output for your application. Compression is not redaction. See the [rrweb privacy guide](https://github.com/rrweb-io/rrweb/blob/main/docs/recipes/privacy.md) for the underlying controls.

Decode a record payload (async — pako is loaded on demand):

```ts
const events = await unzipScreenRecord(report.payload.event);
```

## ExposurePlugin

```ts
import { enablePlugin } from "@yukino.js/sentry";
import { ExposurePlugin } from "@yukino.js/sentry/plugins";

const exposure = new ExposurePlugin();
enablePlugin(exposure);
```

Observe one element:

```ts
const element = document.querySelector("#banner");

if (element) {
  exposure.observe({
    target: element,
    threshold: 0.5,
    params: {
      bannerId: "spring-001",
    },
  });
}
```

Observe multiple elements:

```ts
const first = document.querySelector("#first");
const second = document.querySelector("#second");

if (first && second) {
  exposure.observe([
    {
      target: first,
      threshold: 0.5,
      params: { position: "first" },
    },
    {
      target: second,
      threshold: 0.75,
      params: { position: "second" },
    },
  ]);
}
```

Cancel observation:

```ts
exposure.unobserve(element);
exposure.unobserve([first, second]);
```

An exposure ends when the element falls below its threshold or leaves the viewport. Read the threshold, duration and user params from `payload.extra`.

## React Integration

```tsx
import { init } from "@yukino.js/sentry";
import { ReactErrorBoundary } from "@yukino.js/sentry/react";

init({ dsn: "/api/log" });

export function App() {
  return (
    <ReactErrorBoundary fallback={<div>Something went wrong</div>}>
      <Page />
    </ReactErrorBoundary>
  );
}
```

`fallback` can also be a function:

```tsx
<ReactErrorBoundary
  fallback={(error, errorInfo) => (
    <div>
      {error.message}
      {errorInfo?.componentStack}
    </div>
  )}
>
  <Page />
</ReactErrorBoundary>
```

The boundary reports `React` events with the error, stack, and React `ErrorInfo`.

## Vue 3 Integration

```ts
import { createApp } from "vue";
import { vuePlugin } from "@yukino.js/sentry/vue";
import App from "./app.vue";

const app = createApp(App);

app.use(vuePlugin, {
  dsn: "/api/log",
  projectId: "vue-app",
});

app.mount("#app");
```

The plugin installs `app.config.errorHandler`, reports `Vue` events, and then calls the previous error handler if one existed. On `destroy()` it restores that handler if the SDK still owns the installed handler.

## Node.js SDK

`@yukino.js/sentry/node` brings the same reporting pipeline to Node.js services, modeled after `@sentry/node`: `init` installs process-level capture automatically, manual APIs mirror the browser entry, and there are no browser-only dependencies.

```ts
import { init, traceError, flush } from "@yukino.js/sentry/node";

init({
  dsn: "http://127.0.0.1:8088/api/log",
  projectId: "node-service",
});

try {
  await runJob();
} catch (error) {
  traceError(error);
  await flush();
}
```

`dsn` must be an absolute URL — Node.js cannot resolve relative endpoints like `/api/log`, and `init` warns when the dsn is not absolute.

### Automatic Capture

| Capture              | Enabled by                 | Behavior                                                                                          |
| -------------------- | -------------------------- | ------------------------------------------------------------------------------------------------- |
| Uncaught exceptions  | `enableError`              | Reports the error, flushes pending events (up to 2 seconds), then logs and exits with code 1.     |
| Unhandled rejections | `enableUnhandledRejection` | Reports the rejection reason, then applies `unhandledRejectionMode`.                              |
| Outbound `fetch`     | `enableFetch`              | Records failed requests and breadcrumbs. Enable `enableHttpPerformance` to also report successes. |

### Node-Specific Init Options

`init` accepts all core `InitOptions` (browser-only switches such as `enableClick` or `enableWhiteScreen` are ignored) plus:

| Option                    | Type                           | Default    | Description                                                                                                                                                                                     |
| ------------------------- | ------------------------------ | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exitOnUncaughtException` | `boolean`                      | `true`     | Exit with code 1 after an uncaught exception is reported. Set `false` to keep the process alive.                                                                                                |
| `unhandledRejectionMode`  | `"strict" \| "warn" \| "none"` | `"strict"` | `"strict"` flushes reports (up to 2 seconds) and exits with code 1, independently of `enableError` and `exitOnUncaughtException`; `"warn"` logs a warning and continues; `"none"` only reports. |

### Available APIs

`init`, `destroy`, `isInitialized`, `enablePlugin`, `continueTrace`, `getActiveTraceContext`, `getTraceparent`, `setUserId`, `setVisitorId`, `getIdentity`, `beforeSend`, `beforeSendBatch`, `afterSend`, `flush`, `flushOfflineCache`, `traceError`, `tracePerformance`, `traceCustomEvent`, `reportFrameworkError`, all shared types and enums (`EventType`, `Status`, `BreadcrumbType`, `SentryPlugin`, hook types), and the `NodeInitOptions` type. `tracePageView` is browser-only and not exported.

### Node Runtime Notes

- Call `await flush()` before intentional exits (script end, `SIGTERM` handlers). It waits for asynchronous `beforeSend` hooks, in-flight requests, and all queued batches; it stops when the transport fails and retains unsent events for recovery. Batch timers are unref'd and never keep a process alive on their own.
- Crash paths (`uncaughtException`, strict-mode rejections) keep the event loop alive until the report is flushed or a 2-second timeout elapses.
- A process-local session ID identifies Node.js reports. Failed batches stay in memory up to `maxQueueLength` and retry with exponential backoff. Restarting the process discards them.
- Reported events carry an empty `url` because Node.js events have no page URL.
- Repeated `init()` calls preserve the active configuration. `destroy()` cancels pending fatal handling and discards pending reports; a later `init()` starts with fresh hooks. Node-specific options are validated at initialization.
- Rejection reasons and event context support circular references and `bigint` values. Throwing or rejected reporter hooks are logged in debug mode and do not trigger recursive process crash capture.
- Node declarations work without TypeScript's `DOM` library. Verify the built ESM/CJS entry, subprocess crash behavior, and declarations with `pnpm --filter @yukino.js/sentry test:package`.

## Vite Dev-Server Plugin

The development plugins write arrays of decoded events, one array per line. Keep these files separate from the collector’s envelope logs. Use an API proxy to the collector when testing the dashboard.

The SDK provides a Vite plugin that creates a mock report endpoint during development, writing reported data to log files instead of sending it to a real server.

```ts
// vite.config.ts
import { defineConfig } from "vite";
import { sentryPlugin } from "@yukino.js/sentry/vite";

export default defineConfig({
  // `dsn` should match the @yukino.js/sentry `init({ dsn: "/api/log" })` dsn value
  plugins: [sentryPlugin({ dsn: "/api/log" })],
});
```

### Available Exports

`@yukino.js/sentry/vite` provides `sentryPlugin` as both a named and a default export for Vite 7 and 8.

### Options

The factory accepts an optional `SentryPluginOptions` object.

| Option | Type     | Default     | Description                              |
| ------ | -------- | ----------- | ---------------------------------------- |
| `dsn`  | `string` | `"/sentry"` | The URL path to intercept POST requests. |

The plugin only activates for the dev server (`apply: "serve"`), creates a `logs/` directory in `process.cwd()`, writes a timestamped JSONL log file (`sentry_YYYYMMDDHHMMSS.jsonl`), enriches error records with original source positions resolved from the dev server's module graph source maps, and returns HTTP 204 after writing the batch.

## Webpack Dev-Server Plugin

The `@yukino.js/sentry/webpack` subpath provides the same mock report endpoint for webpack-dev-server, plus source map resolution based on emitted `.map` assets.

```ts
// webpack.config.mjs
import { sentryPlugin } from "@yukino.js/sentry/webpack";

export default {
  plugins: [sentryPlugin({ dsn: "/api/log" })],
  devServer: {
    // ...
  },
};
```

| Export                | Description                                                                   |
| --------------------- | ----------------------------------------------------------------------------- |
| `sentryPlugin`        | Factory returning a `SentryWebpackPlugin` instance. Default export.           |
| `SentryWebpackPlugin` | Webpack plugin class. No-op unless `compiler.options.devServer` exists.       |
| `sentryMiddleware`    | Connect/express-style middleware for manual mounting (no source map support). |

The factory, plugin constructor, and middleware accept an optional `SentryWebpackPluginOptions` object with a `dsn` that defaults to `"/sentry"`.

## Browser Compatibility

- Fetch handles normal delivery. Page-exit delivery uses Beacon or keepalive Fetch inside the 60 KiB budget.
- `PerformanceObserver` powers Web Vitals, long task, and resource timing when available.
- `MutationObserver` is used as a fallback for dynamically inserted resources.
- `IntersectionObserver` is required by `ExposurePlugin`.
- `performance.measureUserAgentSpecificMemory` is optional.
- `@rrweb/record` is used only by the screen record plugin.

## Quality Gates

From the repository root, run `pnpm sdk:test` for the unit suite, `pnpm test:coverage` for coverage or `pnpm test` to build the SDK and test the published entry points and collector. Use `pnpm check` for the complete workspace checks. Run `pnpm sdk:pack` to inspect a local archive before publishing.

Coverage thresholds are 70 for lines, functions, branches, and statements.
