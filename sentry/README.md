# @yukino.js/sentry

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
| `projectId`                 | `string`                             | `"unknown"`                                         | Frontend project identifier.                           |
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
| `maxBreadcrumbs`            | `number`                             | `30`                                                | Breadcrumb capacity.                                   |
| `repeatCodeError`           | `boolean`                            | `false`                                             | Report duplicate code errors.                          |
| `enableHttpPerformance`     | `boolean`                            | `false`                                             | Report successful HTTP requests as performance events. |
| `ignoreErrors`              | `(string \| RegExp)[]`               | `[]`                                                | Runtime error ignore rules.                            |
| `excludeAPIs`               | `(string \| RegExp)[]`               | `[]`                                                | HTTP request ignore rules.                             |
| `cacheMaxLength`            | `number`                             | `10`                                                | Maximum batch size.                                    |
| `cacheWaitingTime`          | `number`                             | `2000`                                              | Batch wait time in milliseconds.                       |
| `maxQueueLength`            | `number`                             | `200`                                               | Maximum queued events while offline or retrying.       |
| `retryIntervalMilliseconds` | `number`                             | `60000`                                             | Server recovery probe interval.                        |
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

The reporter sends batches of `ReportData` objects to the configured `dsn`. Each report's `payload` uses the `ReportPayloadAll` union.

| Field         | Description                           |
| ------------- | ------------------------------------- |
| `id`          | Reporter instance id.                 |
| `type`        | Event type.                           |
| `name`        | Event name.                           |
| `message`     | Event message.                        |
| `status`      | `OK` or `Error`.                      |
| `time`        | Formatted time.                       |
| `timestamp`   | Numeric timestamp.                    |
| `url`         | Current page URL.                     |
| `userId`      | User identifier.                      |
| `anonymousId` | FingerprintJS anonymous visitor id.   |
| `visitorId`   | Backend-bound visitor id.             |
| `projectId`   | Project identifier.                   |
| `sdkVersion`  | SDK version.                          |
| `deviceInfo`  | Device, browser, OS, and screen data. |
| `payload`     | Original event payload.               |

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

## Page Views and Dwell Time

The SDK reports an initial `PageLoad` PV event during initialization.

On hash or history route changes, it:

- Deduplicates unchanged URLs.
- Reports `PageDwell` for the previous page.
- Reports a new PV for the next page.
- Flushes current dwell time on `pagehide` when possible.

Dwell time less than or equal to 100 ms is ignored to reduce noise.

Both records retain `type: "PV"` for compatibility. New events include `pageViewKind: "visit"` or `"dwell"` in both the report envelope and its `payload`. Count visits using this discriminator, rather than counting every PV record. For historical records without it, use `name === "PageDwell"` to identify dwell records:

```ts
const visitCount = reports.filter(
  (event) =>
    event.type === "PV" &&
    (event.pageViewKind ?? (event.name === "PageDwell" ? "dwell" : "visit")) ===
      "visit",
).length;
```

For A → B after more than 100 ms, the SDK sends A's visit, A's dwell, and B's visit: **two visits**. Repeated notifications for the current URL add no automatic visit; flushing dwell adds no visit. Historical manual events named `PageDwell` cannot be reliably distinguished from dwell records; the new discriminator removes that ambiguity.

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
- Applies `eventSampleRates[type]`, falling back to `tracesSampleRate`.
- Persists offline events to localStorage.
- Flushes cached events after network recovery.
- Probes server recovery with HEAD requests after failed fetch reports.
- Avoids concurrent flush races with an `isFlushing` guard.
- Supports `sendBeacon` and fetch transports.

Transport priority:

1. Use `navigator.sendBeacon` for batches up to 60 KB.
2. Use fetch POST as the fallback, with `keepalive` enabled for bodies up to 60 KB.

Flush offline cache manually:

```ts
import { flushOfflineCache } from "@yukino.js/sentry";

await flushOfflineCache();
```

### Event sampling

`tracesSampleRate` retains its existing role as a **global event sampling fallback**, including PV, errors, custom events, performance and recording. To control them independently, configure `eventSampleRates` with `EventType` keys:

```ts
import { init, EventType } from "@yukino.js/sentry";

init({
  dsn: "/api/log",
  tracesSampleRate: 1,
  eventSampleRates: {
    [EventType.PV]: 1, // visits and dwell records
    [EventType.Performance]: 0.1,
    [EventType.ScreenRecord]: 0.05,
    [EventType.Error]: 1,
  },
});
```

Omitted event types use `tracesSampleRate`; overrides replace it rather than multiply it. Each event is sampled independently before hooks and queueing. Rates must be finite numbers from 0 to 1: `0` always drops, `1` always admits. This also fixes the former zero-rate boundary where a random value of exactly zero could admit an event. Recording triggers still require admission of the triggering event, and generated `ScreenRecord` reports have their own sampling decision.

New report envelopes include `sampleRate`, the effective admission probability at collection time. It is preserved across offline storage and retries; queued events are not sampled again. Historical events may lack this field. Hooks that replace reports should preserve this metadata.

Raw PV counts are received visit records under the aggregation rule above. Under independent event sampling, summing `1 / sampleRate` over received visits can estimate the number generated before sampling, assuming no other losses; it is not an exact visit count. Do not divide observed UV by the event rate: users generate different numbers of events. Define UV using distinct stable identities and a time window, and treat sampled UV as observed users rather than a corrected total. A rate of `1` means full admission, not guaranteed delivery: hooks, network failures, shutdown, and queue limits can still remove events.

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

Equivalent initialization form:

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
  message: location.href,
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

enablePlugin(new ScreenRecordPlugin());

// With custom options
enablePlugin(new ScreenRecordPlugin({ durationMs: 5000 }));

// Pass rrweb privacy controls through recordOptions.
enablePlugin(
  new ScreenRecordPlugin({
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

Screen recording is based on rrweb. The plugin keeps a rolling record window. When selected error or network events occur, the recent record window is reported as a `ScreenRecord` event.

`recordOptions` accepts rrweb's `maskAllInputs`, `maskInputOptions`, `maskInputFn`, `maskTextClass`, `maskTextSelector`, `maskTextFn`, `blockClass`, `blockSelector`, `ignoreClass`, `ignoreSelector`, `recordCanvas`, and `inlineImages`, with types derived from the installed recorder. Custom masking callbacks are passed through unchanged. The plugin owns `emit` and `checkoutEveryNms`; use `durationMs` to configure the recording window.

Defaults now mask all inputs (`maskAllInputs: true`) and DOM text (`maskTextSelector: "*"`), disable canvas recording (`recordCanvas: false`), and disable image inlining (`inlineImages: false`). This changes earlier versions, which retained input/text values and enabled canvas and image capture. Existing integrations that need readable text should explicitly narrow `maskTextSelector` (use `""` for rrweb's class-based masking only); canvas capture and image inlining require explicit opt-in. With rrweb, `maskAllInputs: true` takes precedence over `maskInputOptions`; set it to `false` when choosing input types individually, and include `password: true` in that custom map.

Masking text and input values does not redact every DOM attribute, URL, or external asset. Disabling image inlining still records image URLs. Block sensitive regions with `blockSelector`/`blockClass`, and inspect decoded events as well as replay output for your application. Compression is not redaction. See the [rrweb privacy guide](https://github.com/rrweb-io/rrweb/blob/main/docs/recipes/privacy.md) for the underlying controls.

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

| Option                    | Type                           | Default    | Description                                                                                                                                                                                     |
| ------------------------- | ------------------------------ | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exitOnUncaughtException` | `boolean`                      | `true`     | Exit with code 1 after an uncaught exception is reported. Set `false` to keep the process alive.                                                                                                |
| `unhandledRejectionMode`  | `"strict" \| "warn" \| "none"` | `"strict"` | `"strict"` flushes reports (up to 2 seconds) and exits with code 1, independently of `enableError` and `exitOnUncaughtException`; `"warn"` logs a warning and continues; `"none"` only reports. |

### Available APIs

`init`, `destroy`, `isInitialized`, `enablePlugin`, `setUserId`, `setVisitorId`, `getIdentity`, `beforeSend`, `beforeSendBatch`, `afterSend`, `flush`, `flushOfflineCache`, `traceError`, `tracePerformance`, `traceCustomEvent`, `reportFrameworkError`, all shared types and enums (`EventType`, `Status`, `BreadcrumbType`, `SentryPlugin`, hook types), and the `NodeInitOptions` type. `tracePageView` is browser-only and not exported.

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

The plugin only activates for the dev server (`apply: "serve"`), creates a `logs/` directory in `process.cwd()`, writes a timestamped JSONL log file (`sentry_YYYYMMDDHHMMSS.jsonl`), enriches error records with original source positions resolved from the dev server's module graph source maps, and returns `{ code: 0, message: "success" }`.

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
