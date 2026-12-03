# Yukino Sentry

`@yukino.js/sentry` is a browser monitoring and analytics SDK for page views, declarative clicks, runtime errors, resource errors, HTTP requests, performance metrics, exposure tracking, white-screen detection, offline reporting, and screen record context.

The core entry is framework agnostic. React and Vue integrations are published as dedicated subpath exports so non-framework users do not load framework dependencies.
A dedicated `@yukino.js/sentry/node` entry brings the same reporting pipeline to Node.js services, modeled after `@sentry/node`.

## Installation

```bash
npm install @yukino.js/sentry
```

React and Vue are optional peer dependencies. Install them only when the matching integration is used.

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

Each public export provides ESM, CJS, and TypeScript declaration files.

### TypeScript migration to 0.0.3

Update type imports when upgrading from `0.0.2`. Most renamed types drop the `I` or `T` prefix. The union of all event payload types is now `ReportPayloadAll`.

| `0.0.2`                       | `0.0.3`                      |
| ----------------------------- | ---------------------------- |
| `IOptions`                    | `Options`                    |
| `IReportData`                 | `ReportData`                 |
| `IReportPayload`              | `ReportPayload`              |
| `TReportPayload`              | `ReportPayloadAll`           |
| `IBreadcrumbItem`             | `BreadcrumbItem`             |
| `ITraceContext`               | `TraceContext`               |
| `ISentryPluginOptions`        | `SentryPluginOptions`        |
| `ISentryWebpackPluginOptions` | `SentryWebpackPluginOptions` |

Import `SentryPluginOptions` from `@yukino.js/sentry/vite` and `SentryWebpackPluginOptions` from `@yukino.js/sentry/webpack`. The other types above are available from both `@yukino.js/sentry` and `@yukino.js/sentry/node`.

## Quick Start

```ts
import { init, enablePlugin } from "@yukino.js/sentry";
import {
  PerformancePlugin,
  ScreenRecordPlugin,
  ExposurePlugin,
} from "@yukino.js/sentry/plugins";

init({
  dsn: "/api/log",
  projectId: "frontend-app",
  userId: "anonymous",
});

enablePlugin(
  new PerformancePlugin(),
  new ScreenRecordPlugin(),
  new ExposurePlugin(),
);
```

`dsn` must be a non-empty string. If `dsn` is empty, initialization is rejected.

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

`destroy()` cleans plugin instances, event subscriptions, browser listeners, and decorated global methods.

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

| Option                       | Type                   | Default                                             | Description                                            |
| ---------------------------- | ---------------------- | --------------------------------------------------- | ------------------------------------------------------ |
| `dsn`                        | `string`               | `""`                                                | Report endpoint. Required for initialization.          |
| `projectId`                  | `string`               | `"unknown"`                                         | Frontend project identifier.                           |
| `userId`                     | `string`               | `"unknown"`                                         | Current user identifier.                               |
| `disabled`                   | `boolean`              | `false`                                             | Disable the SDK.                                       |
| `enableXhr`                  | `boolean`              | `true`                                              | Capture XMLHttpRequest requests.                       |
| `enableFetch`                | `boolean`              | `true`                                              | Capture fetch requests.                                |
| `enableClick`                | `boolean`              | `true`                                              | Capture declarative click events.                      |
| `enableError`                | `boolean`              | `true`                                              | Capture runtime and resource errors.                   |
| `enableUnhandledRejection`   | `boolean`              | `true`                                              | Capture unhandled promise rejections.                  |
| `enableHashChange`           | `boolean`              | `true`                                              | Capture hash navigation.                               |
| `enableHistory`              | `boolean`              | `true`                                              | Capture history navigation.                            |
| `enablePerformance`          | `boolean`              | `true`                                              | Enable performance-related capture.                    |
| `enableScreenRecord`         | `boolean`              | `true`                                              | Enable screen-record-related reporting.                |
| `enableWhiteScreen`          | `boolean`              | `true`                                              | Enable white-screen detection.                         |
| `enableFingerprint`          | `boolean`              | `false`                                             | Enable FingerprintJS anonymous visitor identity.       |
| `anonymousId`                | `string`               | `"unknown"`                                         | SDK-generated anonymous visitor id.                    |
| `visitorId`                  | `string`               | `"unknown"`                                         | Backend-bound visitor id.                              |
| `useImageReport`             | `boolean`              | `false`                                             | Allow image transport.                                 |
| `screenRecordDurationMs`     | `number`               | `3000`                                              | Rolling screen record window length.                   |
| `screenRecordEventTypes`     | `EventType[]`          | `[Error, Xhr, Fetch, Resource, UnhandledRejection]` | Event types that trigger screen record reporting.      |
| `hasSkeleton`                | `boolean`              | `false`                                             | Whether the page has a skeleton screen.                |
| `rootCssSelectors`           | `string[]`             | `["html", "body", "#app", "#root"]`                 | Root selectors used by white-screen detection.         |
| `clickThrottleDelay`         | `number`               | `0`                                                 | Click capture throttle delay in milliseconds.          |
| `requestTimeoutMilliseconds` | `number`               | `3000`                                              | Request timeout in milliseconds.                       |
| `maxBreadcrumbs`             | `number`               | `30`                                                | Breadcrumb capacity.                                   |
| `repeatCodeError`            | `boolean`              | `false`                                             | Report duplicate code errors.                          |
| `enableHttpPerformance`      | `boolean`              | `false`                                             | Report successful HTTP requests as performance events. |
| `ignoreErrors`               | `(string \| RegExp)[]` | `[]`                                                | Runtime error ignore rules.                            |
| `excludeAPIs`                | `(string \| RegExp)[]` | `[]`                                                | HTTP request ignore rules.                             |
| `tracePropagationTargets`    | `(string \| RegExp)[]` | `undefined`                                         | Opt-in `traceparent` propagation targets; same-origin only by default in browsers, all outbound requests on Node. |
| `cacheMaxLength`             | `number`               | `10`                                                | Maximum batch size.                                    |
| `cacheWaitingTime`           | `number`               | `2000`                                              | Batch wait time in milliseconds.                       |
| `maxQueueLength`             | `number`               | `200`                                               | Maximum queued events while offline or retrying.       |
| `retryIntervalMilliseconds`  | `number`               | `60000`                                             | Maximum probe interval; exponential backoff from 1s.   |
| `offlineCacheKey`            | `string`               | `"yukino_sentry_offline_cache"`                     | localStorage key for offline cache.                    |
| `tracesSampleRate`           | `number`               | `1`                                                 | Sampling rate from 0 to 1.                             |
| `onBeforePushBreadcrumb`     | `function`             | `undefined`                                         | Hook before storing a breadcrumb.                      |
| `onBeforeReportData`         | `function`             | `undefined`                                         | Hook before one event enters Reporter queue.           |
| `beforePushEventList`        | `function`             | `undefined`                                         | Hook before a batch enters transport.                  |
| `afterSendData`              | `function`             | `undefined`                                         | Hook after a batch enters transport successfully.      |
| `handleHttpError`            | `function`             | `undefined`                                         | Custom HTTP error callback.                            |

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

The reporter sends batches of `ReportData` objects to the configured `dsn`. Each report's `payload` uses the `ReportPayloadAll` union.

| Field        | Description                                |
| ------------ | ------------------------------------------ |
| `id`         | Reporter instance id.                      |
| `type`       | Event type.                                |
| `name`       | Event name.                                |
| `message`    | Event message.                             |
| `status`     | `OK` or `Error`.                           |
| `time`       | Formatted time.                            |
| `timestamp`  | Numeric timestamp.                         |
| `traceId`    | W3C trace id shared by all events in one page view or Node request context. |
| `url`        | Current page URL.                          |
| `userId`     | User identifier.                           |
| `projectId`  | Project identifier.                        |
| `sdkVersion` | SDK version.                               |
| `deviceInfo` | Device, browser, OS, and fingerprint data. |
| `payload`    | Original event payload.                    |

## Event Types

The SDK can report the following event categories:

| Type                       | Description                     |
| -------------------------- | ------------------------------- |
| `XMLHttpRequest`           | XHR request.                    |
| `fetch`                    | fetch request.                  |
| `Click`                    | Declarative click.              |
| `Event hashchange`         | Hash navigation.                |
| `History`                  | History navigation.             |
| `Resource`                 | Static resource load failure.   |
| `Event unhandledrejection` | Unhandled promise rejection.    |
| `Error`                    | JavaScript runtime error.       |
| `Vue`                      | Vue error.                      |
| `React`                    | React error.                    |
| `Performance`              | Performance metric.             |
| `ScreenRecord`             | Screen record payload.          |
| `Exposure`                 | Exposure duration event.        |
| `WhiteScreen`              | White-screen event.             |
| `Custom`                   | Custom business event.          |
| `PV`                       | Page view and dwell-time event. |

## Error Capture

The SDK captures:

- `window` `error` events.
- Static resource load errors.
- `console.error` error objects or error text.
- Unhandled promise rejections.
- React ErrorBoundary errors.
- Vue `app.config.errorHandler` errors.

Duplicate code errors are deduplicated by default. Enable duplicate reporting with:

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

The SDK decorates `XMLHttpRequest.prototype.open`, `XMLHttpRequest.prototype.send`, and `globalThis.fetch`. It captures method, URL, status code, elapsed time, request data, response data, and `Server-Timing`.

Status classification:

| Status code  | SDK status |
| ------------ | ---------- |
| 100 to 399   | `OK`       |
| 400 to 599   | `Error`    |
| Other values | `Error`    |

Exclude report endpoints or health checks:

```ts
init({
  dsn: "/api/log",
  excludeAPIs: ["/api/log", /\/health$/],
});
```

Report successful HTTP requests as performance events:

```ts
init({
  dsn: "/api/log",
  enableHttpPerformance: true,
});
```

## Distributed Tracing

Every reported event carries a W3C Trace Context `traceId` (32 hex chars), so a browser session, its HTTP requests, and backend failures can be queried as one trace.

In the browser the trace is scoped to the current page view: the SDK generates a fresh `traceId` at initialization, regenerates it on every history/hash route change and on `tracePageView`, and stamps it on every event (errors, HTTP, clicks, PV, performance, screen records).

Monitored XHR and fetch requests get a per-request `spanId` (16 hex chars), and outbound requests receive an injected `traceparent` header:

```text
traceparent: 00-<traceId>-<spanId>-01
```

Propagation rules:

- By default, browsers propagate to same-origin requests only (relative URLs count as same-origin). Cross-origin propagation is opt-in because the `traceparent` header triggers a CORS preflight.
- Node.js propagates on all outbound fetch requests by default.
- Setting `tracePropagationTargets` replaces the default rule: string entries match by substring, RegExp entries by `test`. Requests to the `dsn` itself never receive the header.

```ts
init({
  dsn: "/api/log",
  tracePropagationTargets: ["api.example.com", /^https:\/\/.*\.example\.com\//],
});
```

Server-side, `@yukino.js/sentry/node` continues an incoming trace with `AsyncLocalStorage`:

```ts
import { continueTrace, getTraceparent } from "@yukino.js/sentry/node";

// Koa
app.use((ctx, next) => continueTrace(ctx.req.headers.traceparent, () => next()));

// Express
app.use((req, _res, next) => continueTrace(req.headers.traceparent, next));
```

Inside the wrapped async context, every reported event carries the incoming `traceId`, and outbound fetch requests propagate `traceparent` downstream. `getActiveTraceContext()` and `getTraceparent()` expose the active context for manual propagation (for example `http.request`). Events reported outside `continueTrace` get a fresh per-event `traceId`; process-level crashes (`uncaughtException`) lose the async context and cannot be attributed to a request trace.

The bundled log server exposes `GET /api/logs/trace?traceId=<id>&file=all`, returning every event that shares the trace, sorted by timestamp — the whole front-end-to-back-end chain of one failure.

## Page Views and Dwell Time

The SDK reports an initial `PageLoad` PV event during initialization.

On hash or history route changes, it:

- Deduplicates unchanged URLs.
- Reports `PageDwell` for the previous page.
- Reports a new PV for the next page.
- Flushes current dwell time on `beforeunload` when possible.

Dwell time less than or equal to 100 ms is ignored to reduce noise.

Manual page-view reporting:

```ts
import { tracePageView } from "@yukino.js/sentry";

tracePageView({
  name: "ProductDetail",
  message: location.href,
  extra: {
    productId: "sku-001",
  },
});
```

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

Custom `yukino-sentry-*` attributes become `params`.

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

The reported click payload (`DeclarativeClickData`) includes:

| Field            | Type                                       | Description                                                                      |
| ---------------- | ------------------------------------------ | -------------------------------------------------------------------------------- |
| `ev`             | `string`                                   | Event ID (from `yukino-sentry-ev`, `title`, `yukino-sentry-view`, or tag).       |
| `msg`            | `string`                                   | Human-readable message (from `yukino-sentry-msg`, text, `aria-label`, or tag).   |
| `triggerPageUrl` | `string`                                   | Current page URL (`location.href`).                                              |
| `x`              | `number`                                   | Click X coordinate (element offset + scroll offset).                             |
| `y`              | `number`                                   | Click Y coordinate (element offset + scroll offset).                             |
| `params`         | `Readonly<Record<string, string \| null>>` | Custom `yukino-sentry-*` attributes (excluding reserved keys).                   |
| `elementPath`    | `string`                                   | CSS-selector-like ancestor path (nearest 5 levels with id/class, max 128 chars). |
| `triggerTime`    | `number`                                   | `Date.now()` at click time.                                                      |

## White-Screen Detection

White-screen detection samples viewport points after the page is ready and checks whether those points still resolve to configured root elements.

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

Reporter is the unified data outlet. It transforms captured payloads into report data and sends batches to `dsn`.

Reporter behavior:

- Batches events.
- Applies sampling through `tracesSampleRate`.
- Persists offline events to localStorage.
- Flushes cached events after network recovery.
- Probes server recovery with HEAD requests after failed fetch reports.
- Avoids concurrent flush races with an `isFlushing` guard.
- Supports `sendBeacon`, image, and fetch transports.

Transport priority:

1. Use `navigator.sendBeacon` for batches up to 60 KB.
2. Use image transport when `useImageReport` is true and the batch is up to 2 KB.
3. Use fetch POST as the fallback.

Flush offline cache manually:

```ts
import { sendLocal } from "@yukino.js/sentry";

await sendLocal();
```

## Reporter Hooks

Register hooks after initialization or provide equivalent hooks in `init` options.

```ts
import {
  afterSendData,
  beforePushEventList,
  beforeSendData,
} from "@yukino.js/sentry";

beforeSendData((data) => {
  if (data.type === "Click") {
    return false;
  }
  return data;
});

beforePushEventList((eventList) => {
  return eventList.filter((item) => item.status !== "OK");
});

afterSendData((eventList) => {
  console.log("reported", eventList.length);
});
```

Equivalent initialization form:

```ts
init({
  dsn: "/api/log",
  onBeforeReportData(data) {
    return data;
  },
  beforePushEventList(eventList) {
    return eventList;
  },
  afterSendData(eventList) {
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
  message: location.href,
});
```

### getBaseInfo and getUserId

```ts
import { getBaseInfo, getUserId } from "@yukino.js/sentry";

const baseInfo = getBaseInfo();
const userId = getUserId();
```

### getIPs

`getIPs` attempts to collect WebRTC ICE candidate IP values in browsers that support the required APIs. It returns an empty array when unsupported.

```ts
import { getIPs } from "@yukino.js/sentry";

const ips = await getIPs();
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

enablePlugin(new ScreenRecordPlugin());

// With custom options
enablePlugin(new ScreenRecordPlugin({ durationMs: 5000 }));
```

Screen recording is based on rrweb. The plugin keeps a rolling record window. When selected error or network events occur, the recent record window is reported as a `ScreenRecord` event.

Decode a record payload (async — pako is loaded on demand):

```ts
const events = await unzipScreenRecord(recordPayload);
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

Exposure events are reported when an observed element leaves the viewport after becoming visible. The payload contains threshold, observe time, show time, show end time, duration, and user params.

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
      {errorInfo.componentStack}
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

The plugin installs `app.config.errorHandler`, reports `Vue` events, and then calls the previous error handler if one existed.

## Node.js SDK

`@yukino.js/sentry/node` brings the same reporting pipeline to Node.js services, modeled after `@sentry/node`: `init` installs process-level capture automatically, manual APIs mirror the browser entry, and there are no browser-only dependencies.

```ts
import { init, traceError, flush } from "@yukino.js/sentry/node";

init({
  dsn: "http://127.0.0.1:3000/api/log",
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

| Capture              | Enabled by                 | Behavior                                                                                                                            |
| -------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Uncaught exceptions  | `enableError`              | Reports the error, flushes pending events (up to 2 seconds), then logs and exits with code 1.                                       |
| Unhandled rejections | `enableUnhandledRejection` | Reports the rejection reason, then applies `unhandledRejectionMode`.                                                                |
| Outbound `fetch`     | `enableFetch`              | Decorates global `fetch` (Node 18+). Requests with status >= 400 or network failures are reported; all requests become breadcrumbs. |

### Node-Specific Init Options

`init` accepts all core `InitOptions` (browser-only switches such as `enableClick` or `enableWhiteScreen` are ignored) plus:

| Option                    | Type                           | Default    | Description                                                                                                                                            |
| ------------------------- | ------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `exitOnUncaughtException` | `boolean`                      | `true`     | Exit with code 1 after an uncaught exception is reported. Set `false` to keep the process alive.                                                       |
| `unhandledRejectionMode`  | `"strict" \| "warn" \| "none"` | `"strict"` | `"strict"` flushes reports (up to 2 seconds) and exits with code 1, independently of `enableError` and `exitOnUncaughtException`; `"warn"` logs a warning and continues; `"none"` only reports. |

### Available APIs

`init`, `destroy`, `isInitialized`, `enablePlugin`, `setUserId`, `setVisitorId`, `getIdentity`, `beforeSend`, `beforeSendBatch`, `afterSend`, `flush`, `flushOfflineCache`, `traceError`, `tracePerformance`, `traceCustomEvent`, `reportFrameworkError`, `continueTrace`, `getActiveTraceContext`, `getTraceparent`, all shared types and enums (`EventType`, `Status`, `BreadcrumbType`, `SentryPlugin`, hook types), and the `NodeInitOptions` and `TraceparentSource` types. `tracePageView` is browser-only and not exported.

### Node Runtime Notes

- Call `await flush()` before intentional exits (script end, `SIGTERM` handlers). It waits for asynchronous `beforeSend` hooks, in-flight requests, and all queued batches; it stops when the transport fails and retains unsent events for recovery. Batch timers are unref'd and never keep a process alive on their own.
- Crash paths (`uncaughtException`, strict-mode rejections) keep the event loop alive until the report is flushed or a 2-second timeout elapses.
- Device and session ids are stable per process (in-memory) instead of `localStorage`-backed, and the offline cache is disabled; failed batches stay in the in-memory queue (capped by `maxQueueLength`) with exponential-backoff retries.
- Reported events carry an empty `url` because Node.js events have no page URL.
- Repeated `init()` calls preserve the active configuration. `destroy()` cancels pending fatal handling and discards pending reports; a later `init()` starts with fresh hooks. Node-specific options are validated at initialization.
- Rejection reasons and event context support circular references and `bigint` values. Throwing or rejected reporter hooks are logged in debug mode and do not trigger recursive process crash capture.
- Node declarations work without TypeScript's `DOM` library. Verify the built ESM/CJS entry, subprocess crash behavior, and declarations with `pnpm --filter @yukino.js/sentry test:package`.

## Vite Dev-Server Plugin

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

The plugin creates a `logs/` directory in `process.cwd()`, writes a timestamped JSONL log file (`sentry_YYYYMMDDHHMMSS.jsonl`), parses each request body as JSON, and returns `{ code: 0, message: "success" }`.

## Browser Compatibility

- `sendBeacon` is preferred for batches up to 60 KB; `fetch` POST is the fallback, using `keepalive` only for bodies up to 60 KB.
- `PerformanceObserver` powers Web Vitals, long task, and resource timing when available.
- `MutationObserver` is used as a fallback for dynamically inserted resources.
- `IntersectionObserver` is required by `ExposurePlugin`.
- `performance.measureUserAgentSpecificMemory` is optional.
- `@rrweb/record` is used only by the screen record plugin.

## Quality Gates

```bash
pnpm exec eslint ./sentry --quiet --ext .js,.jsx,.ts,.tsx
pnpm --filter @yukino.js/sentry typecheck
pnpm --filter @yukino.js/sentry test
pnpm test:coverage
pnpm build
```

Coverage thresholds are 70 for lines, functions, branches, and statements.

## Build and Publish

```bash
pnpm build
```

Publish after npm login. `prepublishOnly` reruns the build automatically:

```bash
cd sentry
npm publish --registry https://registry.npmjs.org/
```

Published npm files are limited to `dist`, `skills`, and package metadata. Source files, tests, sourcemaps, and temporary tarballs are not published.
