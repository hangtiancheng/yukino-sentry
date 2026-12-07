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

# @yukino.js/sentry — Integration and Usage Guide

Guide for `@yukino.js/sentry` version `0.0.3`. Check `sentry/package.json` for the SDK version and `sentry/src/`, `server/`, and `client/` for the SDK, ingest server, and demo app.

## Package Exports

Eight entry points, each published as ESM, CJS, and TypeScript declarations (`sentry/package.json` `exports`):

| Subpath                     | Purpose                                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `@yukino.js/sentry`         | Core SDK, all types, enums, and the `SentryPlugin` base class                                                      |
| `@yukino.js/sentry/node`    | Node.js server SDK: `init` with process-level crash capture, manual trace APIs, `flush`, identity, and hooks       |
| `@yukino.js/sentry/plugins` | `PerformancePlugin`, `ScreenRecordPlugin`, `ExposurePlugin`, `unzipScreenRecord`, `ScreenRecordPluginOptions` type |
| `@yukino.js/sentry/react`   | `ReactErrorBoundary` component                                                                                     |
| `@yukino.js/sentry/vue`     | Vue 3 plugin `vuePlugin`                                                                                           |
| `@yukino.js/sentry/vite`    | Vite dev-server mock plugin with source map resolution (`sentryPlugin`)                                            |
| `@yukino.js/sentry/webpack` | Webpack dev-server mock plugin (`sentryPlugin` / `SentryWebpackPlugin` / `sentryMiddleware`)                       |
| `@yukino.js/sentry/protocol` | Versioned telemetry encoder and decoder |

Both `@yukino.js/sentry` and `@yukino.js/sentry/node` re-export `sentry/src/types`. This includes `EventType`, `Status`, `BreadcrumbType`, the abstract `SentryPlugin` class, the hook types (`BeforeSendHook`, `BeforeSendBatchHook`, `AfterSendHook`, `BeforeBreadcrumbHook`), and shared types such as `Options`, `ReportData`, `ReportPayload`, `ReportPayloadAll`, `BreadcrumbItem`, and `TraceContext`. Use `ReportPayload` for the common payload fields and `ReportPayloadAll` for the union of event payload types. The browser entry also exports `init`, `destroy`, `isInitialized`, `enablePlugin`, `setUserId`, `setVisitorId`, `getIdentity`, `beforeSend`, `beforeSendBatch`, `afterSend`, `flush`, `flushOfflineCache`, `traceError`, `tracePerformance`, `traceCustomEvent`, `tracePageView`, `reportFrameworkError`, `getTraceContext`, and the `InitOptions` type.

## Installation

`npm install @yukino.js/sentry`. React (`^16 || ^17 || ^18 || ^19`), Vue (`^3`), Vite (`^7 || ^8`), webpack (`^4 || ^5`) are optional peer dependencies; install only what the matching integration needs. `@yukino.js/sentry/webpack` also needs `webpack-dev-server` in dev.

## Quick Start

The minimum viable integration is `init` with a non-empty `dsn`. Plugins are instantiated by the caller and passed to `enablePlugin`. If `dsn` is `""` or `disabled` is `true`, `init` returns without installing listeners (the reason is logged when `debug` is enabled).

```ts
import { init, enablePlugin } from "@yukino.js/sentry";
import {
  PerformancePlugin,
  ScreenRecordPlugin,
  ExposurePlugin,
} from "@yukino.js/sentry/plugins";

init({ dsn: "/api/log", projectId: "checkout-web", userId: "user-001" });

const exposure = new ExposurePlugin();
enablePlugin(new PerformancePlugin(), new ScreenRecordPlugin(), exposure);
```

### init

Behavior, in source order (`sentry/src/core/sdk-lifecycle.ts`):

1. If `isInitialized()` is already `true`, return. One init per lifecycle.
2. Validate `{ ...DEFAULT_OPTIONS, ...provided }` with zod (`optionsSchema`, `sentry/src/core/options-schema.ts`); `undefined` fields are dropped before merging. A schema violation **throws** a `ZodError`. The result is written via `sentry.setOptions`.
3. Return early if `disabled` or `dsn === ""` (options are still applied).
4. Set the breadcrumb buffer capacity from `maxBreadcrumbs`, then call `setup()` (`sentry/src/core/setup.ts`): subscribes handlers on the internal event bus and installs capture decorators for every enabled event type, starts white-screen detection when `enableWhiteScreen` is `true`, runs `initPageView()`, and registers the `pagehide` dwell flush.
5. Kick off `initIdentity()` (FingerprintJS) without awaiting it.

The event bus isolates handler exceptions: one throwing handler does not stop the others (`sentry/src/core/bus.ts`).

### destroy / isInitialized

`destroy()` calls `plugin.destroy?.()` on every registered plugin and clears the registry; runs the `setup()` cleanup in reverse order (reverses all capture decorators, stops white-screen sampling, removes the `pagehide` listener); resets page-view state and bus subscriptions; destroys the batch-error manager; resets the `DataReporter` singleton (clearing timers, removing online/offline listeners, dropping queued events); and clears per-session state (breadcrumb buffer and error-dedup set). Use it when resetting tests, unloading a micro-frontend, or dynamically disabling monitoring; a later `init` starts clean. `isInitialized()` returns `true` only after `init` completed `setup()`; a `disabled: true` or empty-`dsn` init leaves it `false`, and `destroy` resets it.

### enablePlugin

`enablePlugin(...plugins: SentryPlugin[]): void` calls `plugin.init()` on each argument and adds the instance to an internal `Set<SentryPlugin>`. It returns `void`, so keep your own reference to any plugin whose instance methods you need later (e.g. `ExposurePlugin.observe`). Call it after `init` so plugin initialization sees the parsed options.

## Configuration Options

`init` accepts `InitOptions`: every field of `Options` is optional except `dsn`. Omitted fields use `DEFAULT_OPTIONS` (`sentry/src/constants/index.ts`). Hook options `beforeBreadcrumb`, `beforeSend`, `beforeSendBatch`, `afterSend` are documented under "Reporter Hooks".

| Option                      | Type                   | Default                                             | Description                                                     |
| --------------------------- | ---------------------- | --------------------------------------------------- | --------------------------------------------------------------- |
| `dsn`                       | `string`               | `""`                                                | Report endpoint URL. Required; must be non-empty to initialize. |
| `projectId`                 | `string`               | `"unknown"`                                         | Frontend project identifier.                                    |
| `userId`                    | `string`               | `"unknown"`                                         | Current user identifier.                                        |
| `disabled`                  | `boolean`              | `false`                                             | Disable the SDK entirely.                                       |
| `enableXhr`                 | `boolean`              | `true`                                              | Capture XMLHttpRequest requests.                                |
| `enableFetch`               | `boolean`              | `true`                                              | Capture fetch requests.                                         |
| `enableClick`               | `boolean`              | `true`                                              | Capture declarative click events.                               |
| `enableError`               | `boolean`              | `true`                                              | Capture runtime, `console.error`, and resource errors.          |
| `enableUnhandledRejection`  | `boolean`              | `true`                                              | Capture unhandled promise rejections.                           |
| `enableHashChange`          | `boolean`              | `true`                                              | Capture hash navigation.                                        |
| `enableHistory`             | `boolean`              | `true`                                              | Capture history (pushState/replaceState/popstate) navigation.   |
| `enableWhiteScreen`         | `boolean`              | `true`                                              | Enable white-screen detection.                                  |
| `enableFingerprint`         | `boolean`              | `false`                                             | Enable FingerprintJS anonymous visitor identity.                |
| `enableHttpPerformance`     | `boolean`              | `false`                                             | Report successful Fetch and XHR requests.          |
| `repeatCodeError`           | `boolean`              | `false`                                             | Report duplicate errors (deduplication is on by default).       |
| `debug`                     | `boolean`              | `false`                                             | Enable SDK debug logging in the browser console.                |
| `anonymousId`               | `string`               | `"unknown"`                                         | SDK-generated anonymous visitor id.                             |
| `visitorId`                 | `string`               | `"unknown"`                                         | Backend-bound visitor id.                                       |
| `screenRecordDurationMs`    | `number`               | `3000`                                              | Rolling screen record window length in ms.                      |
| `screenRecordEventTypes`    | `EventType[]`          | `[Error, Xhr, Fetch, Resource, UnhandledRejection]` | Event types that trigger screen record reporting.               |
| `hasSkeleton`               | `boolean`              | `false`                                             | Whether the page has a skeleton screen.                         |
| `rootCssSelectors`          | `string[]`             | `["html", "body", "#app", "#root"]`                 | Root selectors used by white-screen detection.                  |
| `clickThrottleDelay`        | `number`               | `0`                                                 | Click capture throttle delay in milliseconds.                   |
| `maxBreadcrumbs`            | `number`               | `30`                                                | Breadcrumb capacity (FIFO buffer of the newest items).          |
| `ignoreErrors`              | `(string \| RegExp)[]` | `[]`                                                | Runtime error ignore rules.                                     |
| `excludeAPIs`               | `(string \| RegExp)[]` | `[]`                                                | HTTP request ignore rules.                                      |
| `cacheMaxLength`            | `number`               | `10`                                                | Maximum batch size before flush.                                |
| `cacheWaitingTime`          | `number`               | `2000`                                              | Batch wait time in milliseconds.                                |
| `maxQueueLength`            | `number`               | `200`                                               | Maximum queued events while offline or retrying.                |
| `retryIntervalMilliseconds` | `number`               | `60000`                                             | Maximum automatic delivery backoff.               |
| `offlineCacheKey`           | `string`               | `"yukino_sentry_offline_cache"`                     | localStorage key for offline cache.                             |
| `tracesSampleRate`          | `number`               | `1`                                                 | Sampling rate from 0 to 1.                                      |

Zod constraints: `maxBreadcrumbs`, `cacheMaxLength`, `maxQueueLength` are positive integers; `screenRecordDurationMs`, `clickThrottleDelay`, `cacheWaitingTime`, `retryIntervalMilliseconds` are non-negative; `tracesSampleRate` is between 0 and 1; hooks must be functions.

## Event Types

`EventType` (`sentry/src/types/enums.ts`) — enum member = string value: `Xhr` = `"XMLHttpRequest"`, `Fetch` = `"fetch"`, `Click` = `"Click"`, `HashChange` = `"Event hashchange"`, `History` = `"History"`, `Resource` = `"Resource"`, `UnhandledRejection` = `"Event unhandledrejection"`, `Error` = `"Error"`, `Vue` = `"Vue"`, `React` = `"React"`, `OtherFrameworks` = `"OtherFrameworks"`, `Performance` = `"Performance"`, `ScreenRecord` = `"ScreenRecord"`, `Exposure` = `"Exposure"`, `WhiteScreen` = `"WhiteScreen"`, `Custom` = `"Custom"`, `PV` = `"PV"` (page view and dwell-time).

## Error Capture

Sources, all routed through `handleError` (`sentry/src/core/handle-error.ts`):

1. **`window` `error` events** — `globalThis.addEventListener("error", listener, true)`. `ErrorEvent` instances go to `handleCodeError`; plain `Event`s whose target exposes `localName` plus `src` or `href` go to the resource-error path.
2. **Resource load errors** — a failed `<img>`/`<script>` (exposes `src`) or `<link>` (exposes `href`) dispatches a plain `Event`. Reported as `EventType.Resource` with `name` = `localName`, `src`/`href` fields, and `message` `"Failed to load <localName>: <src|href>"`.
3. **`console.error`** — the SDK decorates `console.error`, publishing the first `Error` argument or, if none, all arguments stringified and joined by a space. A reentrancy flag prevents self-capture; the original `console.error` is always called afterwards; the debug logger uses a native `console.error` captured before decoration.
4. **Unhandled promise rejections** — the `unhandledrejection` listener unwraps `reason`: an `ErrorEvent` reason goes to `handleCodeError`, anything else through `handleError` with the reason as `extra`.
5. **React ErrorBoundary errors** — `EventType.React` via `reportFrameworkError`, `context: errorInfo`. **Vue `app.config.errorHandler` errors** — `EventType.Vue` via `reportFrameworkError`, `context: { vueInstance, info }`.

Classification dispatches on `extra`: `ErrorEvent` → `handleCodeError` (reported as `Error` with `line`/`column`; `extra` = the underlying `Error`'s stack when present); resource-like `Event` → `reportResourceError` (`Resource`); `Error` → `reportRuntimeError` (`Error`, `extra` = `stack || error`); anything else → `reportUnknownError` (`Error` with `name: "Unknown Error"`).

### Deduplication and Batching

A bounded fingerprint map suppresses recurrence for ten seconds. Browser code errors aggregate in a fixed two-second window, with an early flush at 100 entries. Groups of at least five carry an occurrence count. Unhandled rejections retain their own event type. The original code and framework paths remain available for source-map resolution.

## HTTP Capture

The SDK captures the method, sanitized URL, status code, monotonic elapsed time, span ID, and any available `Server-Timing` values. Set `enableHttpPerformance: true` to include successful requests alongside failures with the same Fetch or XHR schema.

Request bodies are excluded. Setting `captureHttpResponseBody: true` enables a bounded preview of failed textual responses. Fetch reads at most 4 KiB from a cloned stream with a 500 ms timeout. XHR captures at most 4,096 characters from text responses. Fetch telemetry leaves the original response stream available to the application.

The SDK skips its ingest endpoint and caller-aborted Fetch requests. Configure `excludeAPIs` with exact strings or regular expressions. Automatic telemetry URLs remove user credentials and query parameters and preserve hash-router paths.

## Page Views and Dwell Time

All PV events use `EventType.PV`, distinguished by `name` (`sentry/src/core/pv-lifecycle.ts`).

1. **`PageLoad`** — reported immediately (`immediate: true`) from `setup()`; the page URL is on the event and details carry `referrer`.
2. **Route changes** — on hash/history navigation, `recordRoutePageView` normalizes URLs against `location.href`, skips when the target URL equals the current page, reports **`PageDwell`** for the previous page (`extra: { duration }`; durations ≤ 100 ms are dropped), then reports a new PV named `"HistoryChange"` or `"HashChange"`.
3. **`pagehide`** — flushes the current dwell time with `immediate: true` (fires reliably on mobile where `beforeunload` does not).

Manual: `tracePageView({ name?, message?, extra? })` — defaults `name` `"ManualPageView"`, `message` `location.href`, `extra` `{ referrer }`.

## Declarative Click Tracking

Declarative clicks use `yukino-sentry-*` HTML attributes (`sentry/src/utils/click-data.ts`). Plain clicks are **not** reported: `getDeclarativeClickData` walks the composed path (falling back to a `parentElement` walk when `composedPath()` yields no `HTMLElement`) and returns `null` unless some element carries `yukino-sentry-view`, `yukino-sentry-ev`, or `yukino-sentry-msg`.

| Attribute            | Description                                                               |
| -------------------- | ------------------------------------------------------------------------- |
| `yukino-sentry-ev`   | Explicit event ID. First priority for event identification.               |
| `yukino-sentry-msg`  | Human-readable message. Highest priority for the reported `msg` field.    |
| `yukino-sentry-view` | View/container ID. Fallback for event ID if `yukino-sentry-ev` is absent. |

Any other `yukino-sentry-*` attribute becomes a param. Params come from the **nearest single element in the path** that has any `yukino-sentry-*` attribute — not merged across ancestors; empty values become `null`. So a click on `<article yukino-sentry-view="product-list" yukino-sentry-ev="product-click" yukino-sentry-sku="SKU-001">` reports `params: { sku: "SKU-001" }`; duplicate any attribute you need on the element that is actually clicked.

The event ID `ev` resolves by searching the path in order: `yukino-sentry-ev` → `title` → `yukino-sentry-view` → the nearest element's lowercased tag name → `"unknown"`. The `msg` field resolves from the nearest element carrying a tracking attribute: `yukino-sentry-msg` → `title` → trimmed `textContent` → `aria-label` → lowercased tag name.

A click uses the event root for its name, message, page URL, and timestamp. Its details carry `x`, `y`, `params`, and `elementPath`. The fallback message comes from the tracked element's title, ARIA label, or tag.

`handleClick` sets `name` to `clickData.ev || clickData.msg`, `message` to `clickData.msg || clickData.ev`, pushes a breadcrumb, and reports. The pipeline is installed only when `enableClick` is `true`. `clickThrottleDelay > 0` throttles capture; the throttle is bound once when the listener is installed, so changing the option after `init` has no effect.

## White-Screen Detection

Started directly by `setup()` when `enableWhiteScreen` is `true` (not via the event bus) and stopped by `destroy()` (`sentry/src/core/white-screen.ts`).

1. Waits for `document.readyState === "complete"` or the `load` event, then samples on a `setInterval` at `WHITE_SCREEN_SAMPLE_INTERVAL` (1000 ms), each sample wrapped in `requestIdleCallback` (1000 ms timeout) when available.
2. Each sample probes a 3 × 6 grid of 18 points (x-ratios 0.1/0.5/0.9, y-ratios 0.1/0.26/0.42/0.58/0.74/0.9 of the viewport) with `document.elementFromPoint`. A point is "empty" when it resolves to `null` or to an element whose id, class+attribute, or tag selector (per `getCssSelectors`) is in `rootCssSelectors`. A sample is "white" when all 18 points are empty.
3. Sampling stops as soon as a non-white sample is observed. A white screen is reported when the page stays white for `MAX_WHITE_SCREEN_SAMPLE_COUNT` (10) consecutive samples, then sampling stops.

The event is `EventType.WhiteScreen`, `Status.Error`, `name: "WhiteScreen"`, `message: "sample count <n>"`, `extra: { sampleCount }`. When `hasSkeleton: true`, the first sample records the CSS selectors it encountered as a baseline; later samples whose selector set differs stop sampling (content rendered); if the set is still identical at the 10th sample, a white screen is reported.

## Visitor Identity

| Field         | Source                                                                                |
| ------------- | ------------------------------------------------------------------------------------- |
| `anonymousId` | FingerprintJS visitor id, persisted in localStorage key `yukino_sentry_anonymous_id`. |
| `visitorId`   | Backend-bound visitor id, set via `setVisitorId()`.                                   |
| `userId`      | Current user id, set via `setUserId()` or `init({ userId })`.                         |

All three are attached to every report envelope. With `enableFingerprint: true`, `initIdentity()` reuses the stored value if present, otherwise dynamically imports `@fingerprintjs/fingerprintjs`, generates a visitor id, and persists it; failures are logged and never block initialization. When disabled, `anonymousId` stays `"unknown"` (`sentry/src/core/browser-identity.ts`). `getIdentity()` returns `{ anonymousId, visitorId, userId, hasAnonymousId, hasVisitorId }`, where the `has*` flags are `value !== "unknown"`.

## Manual APIs

- `traceError(error: unknown)` — routes a manual error through the full `handleError` classification pipeline.
- `tracePerformance({ name, message, value })` — `EventType.Performance`, `Status.OK`.
- `traceCustomEvent({ name, message, extra? })` — `EventType.Custom`, `Status.OK`.
- `tracePageView({ name?, message?, extra? })` — see "Page Views and Dwell Time".
- `reportFrameworkError({ type, error, context })` — all three fields required; `type` must be `EventType.React`, `EventType.Vue`, or `EventType.OtherFrameworks`. Reports with `Status.Error`; `name` comes from `error.name`, `"null"`/`"undefined"`, the prototype constructor name (else `"Object"`), else `typeof`; `message` from `error.message`, the string itself, `"null"`/`"undefined"`, else JSON serialization (fallback `String(error)`); `extra` is `{ error, stack, context }`, where `stack` reads `error.stack` or a string `stack` property on plain objects (`sentry/src/core/framework-error.ts`). Use it to integrate any other framework.

## Reporter Hooks

Hooks can be passed in `init` options or registered programmatically via `beforeSend(hook)`, `beforeSendBatch(hook)`, `afterSend(hook)` — both write the same option fields, so the later call wins.

- `beforeSend` (`BeforeSendHook`) receives one `ReportData`. Return the report, optionally modified, or return `false` to drop it. The hook may return a promise.
- `beforeSendBatch` (`BeforeSendBatchHook`) receives `readonly ReportData[]` before transport. Return a batch, optionally filtered, or `false`. The hook may return a promise. An empty result or `false` skips transport and schedules the next flush.
- `afterSend` (`AfterSendHook`) receives `readonly ReportData[]` after successful transport. The SDK ignores its return value and continues immediately.
- `beforeBreadcrumb` (`BeforeBreadcrumbHook`) receives a `BreadcrumbItem` before it enters the bounded buffer and must return the item synchronously. `event2breadcrumb` (`sentry/src/utils/event2breadcrumb.ts`) sets `userAction` to `BreadcrumbType.CodeError` for `Error`, `Vue`, `React`, and `UnhandledRejection` events, `Http` for `Xhr` and `Fetch`, `Click` for clicks, `Route` for `HashChange` and `History`, `Resource` for resource errors, and `Custom` for all other events.

## Reporter

The SDK batches events by count, encoded bytes, and the time since the first queued event. One active drain sends batches using Fetch and waits for a successful HTTP response. Size errors split batches. Temporary failures retry with exponential backoff and jitter and honor `Retry-After`. Permanent responses drop the rejected events so the queue can keep moving.

Browser page exit uses Beacon within a shared 60 KiB budget and falls back to keepalive Fetch. A bounded localStorage cache is scoped to the endpoint, project, and browser session. Browser caches are restored on startup. Node.js queues events in memory.

`await flush()` settles pending event hooks and drains sendable events. A failed attempt can leave events queued for retry. `afterSend` runs after a successful response or browser acceptance of a page-exit Beacon. To redact custom data before it reaches offline storage, use `beforeSend`.

## Report Data

The SDK sends a versioned JSON envelope with a 100-event and 512 KiB limit per request. The batch stores SDK and runtime metadata, identities, page URLs, traces, and breadcrumbs in shared tables. Events carry their unique ID, timestamp in Unix milliseconds, event type, name, and event-specific `data`. They reference shared values by index. The encoder omits empty messages, the default `OK` status, and a sample rate of 1.

`beforeSend`, `beforeSendBatch`, and `afterSend` work with `ReportData`. It has a single set of common fields at the top level. `payload` contains only event-specific fields such as `statusCode`, `elapsedTime`, or custom `extra`. A receiver can use `decodeReportBatch` from `@yukino.js/sentry/protocol` to validate an envelope and recover this shape.

The browser sends browser and device metadata. Node.js sends `runtime` with the Node.js version, platform, and architecture and uses a process-local session ID. The bundled collector and dashboard use this protocol.

## Plugin System

A plugin extends the abstract `SentryPlugin` (exported from `@yukino.js/sentry`; `sentry/src/types/plugin.ts`), implements `init()`, and optionally `destroy()`. Enabled plugins live in an internal `Set<SentryPlugin>`; the SDK `destroy()` calls each plugin's `destroy()` when available and clears the set (`sentry/src/core/plugin-registry.ts`).

```ts
import { SentryPlugin, enablePlugin } from "@yukino.js/sentry";

class HeartbeatPlugin extends SentryPlugin {
  private timer: ReturnType<typeof setInterval> | null = null;
  init(): void {
    this.timer = setInterval(() => {
      /* traceCustomEvent(...) */
    }, 30_000);
  }
  override destroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}

enablePlugin(new HeartbeatPlugin());
```

## PerformancePlugin

```ts
import { enablePlugin } from "@yukino.js/sentry";
import { PerformancePlugin } from "@yukino.js/sentry/plugins";

enablePlugin(new PerformancePlugin()); // takes no constructor options
```

Every metric is an `EventType.Performance` event; `name` identifies it (`sentry/src/plugins/performance/`):

| Reported `name`                    | Source                                                                                                                                                                                                                                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `LCP`, `FCP`, `CLS`, `INP`, `TTFB` | Web Vitals via `web-vitals`, carrying `value` and `rating`; the metric's own `id` replaces the payload `id`.                                                                                                                                                                         |
| `FSP`                              | First Screen Paint — a `MutationObserver` watches inserted nodes (excluding `link`/`script`/`style`) and an `IntersectionObserver` records the latest intersection time; resolution is driven by a `requestAnimationFrame` loop that waits for `document.readyState === "complete"`. |
| `NavigationTiming`                 | Page-load metrics in `extra`: paintTime, domInteractive, domContentLoaded, loadEvent, firstByte, dnsLookup, tcpConnection, tlsHandshake, timeToFirstByte, contentTransfer, domProcessing, resourceLoad, redirect, unloadTime.                                        |
| `ResourceList`                     | Batches of up to 50 buffered or live resource entries in `resourceList`.                                                                                                                                                                                    |
| `ResourceTiming`                   | A single resource reported by the DOM fallback when buffered observation is unavailable.                                                                                                                                                                                |
| `LongTask`                         | `PerformanceObserver` for `longtask`, entries in `longTasks`.                                                                                                                                                                                                                        |
| `Memory`                           | `performance.measureUserAgentSpecificMemory()` result in `memory`, when supported.                                                                                                                                                                                                   |

Resource collection excludes `fetch`, `xmlhttprequest`, and `beacon` initiator types and the SDK's report endpoint. Cache hits use the browser's delivery type or a zero transfer size with a known nonzero decoded body size. When `PerformanceObserver` does not support the `resource` entry type, a `MutationObserver` fallback watches inserted `<img>`/`<script>`/`<link>` elements and reports on their `load`/`error` (once per URL), reusing real `PerformanceResourceTiming` data when present or a zero-duration fallback object otherwise. Capability checks go through `supportsPerformanceEntryType()` (reads `PerformanceObserver.supportedEntryTypes`); unsupported capabilities are skipped. `destroy()` runs registered cleanups in reverse order.

## ScreenRecordPlugin

```ts
import {
  ScreenRecordPlugin,
  unzipScreenRecord,
  type ScreenRecordPluginOptions,
} from "@yukino.js/sentry/plugins";

enablePlugin(new ScreenRecordPlugin({ durationMs: 5000 })); // or no options
```

Based on `@rrweb/record`; keeps a rolling record window and reports it when a matching event occurs (`sentry/src/plugins/screen-record/`). `ScreenRecordPluginOptions`: `durationMs` (default `3000`, `DEFAULT_OPTIONS.screenRecordDurationMs`) sets the rolling window length; `eventTypes` (default `[Error, Xhr, Fetch, Resource, UnhandledRejection]`) sets the trigger set.

1. `init()` writes `screenRecordDurationMs` and `screenRecordEventTypes` from the constructor options into SDK options via `sentry.setOptions` (arrays are copied, so plugin instances never share option array references).
2. `@rrweb/record` and `pako` are dynamically imported, then `record()` starts with masked input and text, canvas recording disabled, and checkout at the configured interval. A load failure is logged and the plugin degrades to a no-op.
3. Emitted events are validated (loose object with numeric `timestamp`) and kept in a rolling window pruned in place to the last `durationMs` milliseconds.
4. A matching event that passes sampling and `beforeSend` triggers capture if the window contains a full snapshot. The SDK reports each distinct window once as a `ScreenRecord`. The payload contains a gzipped, base64-encoded `event`, `eventCount`, and `triggerEventId`. The recording uses the triggering event's trace ID and page URL.
5. `destroy()` calls the `stopRecord` function returned by rrweb.

`await unzipScreenRecord(recordPayload)` base64-decodes, `pako.ungzip`-decompresses, then JSON-parses; returns `null` for empty input and dynamically imports `pako` when needed, so it works in any context.

## ExposurePlugin

```ts
import { ExposurePlugin } from "@yukino.js/sentry/plugins";

const exposure = new ExposurePlugin();
enablePlugin(exposure);
exposure.observe({
  target: element,
  threshold: 0.5,
  params: { bannerId: "spring-001" },
});
exposure.observe([
  { target: first, threshold: 0.5 },
  { target: second, threshold: 0.75 },
]); // arrays too
exposure.unobserve(element); // also accepts an array
```

Measures how long elements are visible using `IntersectionObserver` (`sentry/src/plugins/exposure/index.ts`). `observe` inputs are validated with zod (`exposureTargetSchema`), so an invalid `target` or out-of-range `threshold` throws.

| Parameter   | Type                      | Default  | Description                               |
| ----------- | ------------------------- | -------- | ----------------------------------------- |
| `target`    | `Element`                 | required | The DOM element to observe.               |
| `threshold` | `number` (0–1)            | `0.5`    | Intersection ratio threshold.             |
| `params`    | `Record<string, unknown>` | `{}`     | Custom parameters included in the report. |

An explicit `threshold` of `0` is respected (`item.threshold ?? 0.5`). Re-observing an element already in the internal map is a no-op, keeping its original `threshold`/`params`. One `IntersectionObserver` is created per unique threshold and reused; `unobserve` calls the matching observer and removes the element from the map; `destroy()` disconnects all observers and clears both maps.

An exposure event reports when an observed element leaves the viewport after having been visible: `name: "Exposure"`, `message: "Element Exposure"`, `Status.OK`, `extra` = `{ threshold, duration, params }` (`duration = the time between crossing the visibility threshold in and out`). Elements never made visible report nothing; elements still visible at teardown are not flushed.

## React Integration

```tsx
import { ReactErrorBoundary } from "@yukino.js/sentry/react";

<ReactErrorBoundary fallback={<div>Something went wrong</div>}>
  <Page />
</ReactErrorBoundary>;
```

`ReactErrorBoundaryProps` (`sentry/src/react.ts`): `children?: ReactNode`, `fallback?: ReactNode | ((error: Error, errorInfo?: ErrorInfo) => ReactNode)`.

- `static displayName = "ReactErrorBoundary"`; `getDerivedStateFromError(error)` sets `{ error }` in the render phase so the fallback appears immediately.
- `componentDidCatch(error, errorInfo)` merges `{ error, errorInfo }` into state and reports `EventType.React` via `reportFrameworkError` with `context: errorInfo`.
- `render()` returns the fallback (or `null` when absent) in the error state, otherwise `children ?? null`. With a render-function `fallback`, `errorInfo` is **optional**: the boundary renders during `getDerivedStateFromError`, before React delivers `ErrorInfo` in `componentDidCatch`, so the function may be called once without it and again once it is available.

React ErrorBoundary does not catch async callback errors, event-handler errors, or SSR errors — use `traceError` for those.

## Vue 3 Integration

```ts
import { createApp } from "vue";
import { vuePlugin } from "@yukino.js/sentry/vue";
import App from "./app.vue";

createApp(App)
  .use(vuePlugin, { dsn: "/api/log", projectId: "vue-app" })
  .mount("#app");
```

`vuePlugin` is a Vue `Plugin` (`sentry/src/vue.ts`) that captures the existing `app.config.errorHandler`, installs one that reports `EventType.Vue` via `reportFrameworkError` with `context: { component, info }` and chains the previous handler if any, then calls `init(options)`. It accepts the same `InitOptions` as `init()`.

## Node.js SDK

Server-side entry modeled after `@sentry/node` (`sentry/src/node/index.ts`; capture setup in `sentry/src/node/setup.ts`). Shares the core reporter pipeline, zod options schema, hooks, breadcrumb buffer, and event bus with the browser SDK; contains no DOM capture. Requires Node 18+ (global `fetch`); `dsn` must be an absolute URL (`init` prints a `console.warn` otherwise, since Node cannot resolve relative endpoints).

```ts
import { init, traceError, flush } from "@yukino.js/sentry/node";

init({ dsn: "http://127.0.0.1:3000/api/log", projectId: "node-service" });
traceError(new Error("job failed"));
await flush();
```

- `init` installs: `process.on("uncaughtException")` when `enableError`, `process.on("unhandledRejection")` when `enableUnhandledRejection`, and global `fetch` decoration when `enableFetch` (reuses `pubFetch` from `sentry/src/core/decorate-http.ts`, so status >= 400 or network-failed requests report as `fetch` events and all requests become breadcrumbs; `enableHttpPerformance` also reports successful requests). Browser-only switches (`enableClick`, `enableWhiteScreen`, screen record, etc.) are ignored.
- `NodeInitOptions` = `InitOptions` plus `exitOnUncaughtException?: boolean` (default `true`) and `unhandledRejectionMode?: "strict" | "warn" | "none"` (default `"strict"`). Uncaught exception flow: report, flush with a 2s cap (`CRASH_FLUSH_TIMEOUT_MS`, ref'd timers so a bare process survives until delivery), `console.error`, `process.exit(1)`; `exitOnUncaughtException: false` skips the exit. Strict rejection flow: report, flush with the same 2s cap, then exit with code 1 regardless of `enableError` or `exitOnUncaughtException` (no second capture); `"warn"` logs `console.warn` and continues; `"none"` only reports.
- The Node entry exports `init`, `destroy`, `isInitialized`, `enablePlugin`, `setUserId`, `setVisitorId`, `getIdentity`, `beforeSend`, `beforeSendBatch`, `afterSend`, `flush`, `flushOfflineCache`, `traceError`, `tracePerformance`, `traceCustomEvent`, `reportFrameworkError`, `continueTrace`, `getActiveTraceContext`, and `getTraceparent`. It also exports the shared types plus `NodeInitOptions`, `UnhandledRejectionMode`, `InitOptions`, and `TraceparentSource`.
- Lifecycle: `sentry/src/core/sdk-lifecycle.ts` exports a `createSdkLifecycle({ setup, onInitialized })` factory; the browser binding lives in `core/browser-lifecycle.ts` and uses `core/setup.ts` plus `core/browser-identity.ts`; the node entry binds `node/setup.ts` without loading browser setup or fingerprint identity. Capture options are validated and snapshotted per lifecycle; repeated init preserves them and destroy cancels pending fatal handling.
- Node adaptations in shared modules: `isBrowserRuntime()` (`sentry/src/utils/runtime.ts`, `typeof window !== "undefined"`) gates `sentry/src/utils/session.ts` (stable in-memory device/session ids per process) and `sentry/src/reporter/offline-cache.ts` (no-op outside browsers); `sentry/src/reporter/network-listener.ts` guards `navigator` and `globalThis.addEventListener` (always online in Node); `sentry/src/reporter/report-data.ts` sets the event `url` via `globalThis.location?.href ?? ""` (empty string in Node); `DataReporter.flush()` waits for pending asynchronous before-send hooks and in-flight requests, then drains all batches until empty or a transport failure. Both entries expose `flush()` via `sentry/src/core/api.ts`, which also drains debounced code errors first. Disposed reporters cannot revive pending reports, hooks reset on reinit, disabled SDKs suppress manual reports, and hook failures cannot recursively crash the process. Node declarations do not require lib.dom. `pnpm --filter @yukino.js/sentry test:package` verifies the built ESM/CJS exports, real subprocess crashes, dependency isolation, and declarations.

## Vite Dev-Server Plugin

The Vite plugin creates a mock report endpoint and writes reports to log files (`sentry/src/vite.ts`). `@yukino.js/sentry/vite` exports `sentryPlugin` as both a named and a default export for Vite 7 and 8. It accepts an optional `SentryPluginOptions` object. `dsn` is the URL path to intercept and defaults to `"/sentry"` (`DEFAULT_MOCK_DSN` in `sentry/src/node/dev-endpoint.ts`).

```ts
// vite.config.ts
import { sentryPlugin } from "@yukino.js/sentry/vite";
import { defineConfig } from "vite";

// intercepts POSTs to this exact path; match it to init({ dsn: "/api/log" })
export default defineConfig({ plugins: [sentryPlugin({ dsn: "/api/log" })] });
```

- Only active for the dev server (`apply: "serve"`); `vite build` is untouched and never creates a `logs/` directory.
- On `configureServer`, creates `logs/` in `process.cwd()` and appends to a timestamped `sentry_YYYYMMDDHHMMSS.jsonl` file. Intercepts POST requests whose `req.url` equals the resolved dsn exactly.
- Parses the body with `JSON.parse` and enriches error records with original source positions from the dev server's in-memory module graph (see "Dev-Time Source Map Resolution"); if parsing or enrichment throws, the raw body is written. Returns HTTP 204 after the write; closes the log stream in `closeBundle` when one was created.

## Webpack Dev-Server Plugin

The webpack-dev-server plugin creates a mock report endpoint with source map resolution from emitted `.map` assets (`sentry/src/webpack.ts`). It requires `webpack` and `webpack-dev-server` as dev dependencies. The factory, plugin constructor, and middleware accept an optional `SentryWebpackPluginOptions` object with a `dsn` that defaults to `"/sentry"`.

| Export                | Description                                                                   |
| --------------------- | ----------------------------------------------------------------------------- |
| `sentryPlugin`        | Factory returning a `SentryWebpackPlugin` instance. Named and default export. |
| `SentryWebpackPlugin` | Webpack plugin class (`WebpackPluginInstance`).                               |
| `sentryMiddleware`    | Connect/express-style middleware for manual mounting (no source map support). |
| `SentryDevMiddleware` | Type of the middleware function.                                              |

```ts
// webpack.config.mjs
import { sentryPlugin } from "@yukino.js/sentry/webpack";
export default { plugins: [sentryPlugin({ dsn: "/api/log" })] };
```

- No-op unless `compiler.options.devServer` exists, so production builds are untouched.
- Wraps `devServer.setupMiddlewares` (calling any user-provided setup first) and unshifts the mock middleware named `"sentry-mock"`; the entry deliberately omits `path` because webpack-dev-server's `{ name, path, middleware }` form delegates to `app.use(path, middleware)`, which strips the prefix from `req.url` and would break the `req.url === dsn` match.
- Taps `compiler.hooks.assetEmitted` to collect emitted `.map` assets (works with the in-memory dev-server file system). Reported script URLs resolve to `<path>.map`; unmatched URLs fall back to basename matching to tolerate unknown `publicPath` prefixes.
- Writes `logs/sentry_YYYYMMDDHHMMSS.jsonl` and responds with HTTP 204 after the write; closes the log stream on `compiler.hooks.shutdown`.
- `sentryMiddleware` can be mounted manually via `devServer.setupMiddlewares`; it writes raw reports without source map enrichment (no compiler asset access).

## Dev-Time Source Map Resolution

Both dev-server plugins enrich reported error records with original source positions before logging. The shared resolver lives in `sentry/src/source-map/` (Node-only, never bundled into the browser SDK) and uses the `source-map` library. For each record in a batch, the first matching rule applies (`sentry/src/source-map/source-map.ts`):

1. `type === "Error"` with a string `name` and numeric `payload.line`/`payload.column` — resolves one frame using the record `name`, which holds the script URL for code errors.
2. `payload.extra` is a stack-like string (matches `at url:line:col` or `fn@url:line:col`) — parses and resolves up to 30 frames (`MAX_FRAMES`).
3. `type` is `"React"`, `"Vue"`, or `"OtherFrameworks"` — reads a string `payload.stack` first, else the stack nested in `payload.extra.stack` (where `reportFrameworkError` puts it), and resolves up to 30 frames.

Records producing at least one frame gain a `sourcemap: { frames: ResolvedFrame[] }` field; other records pass through unchanged; a non-array batch body is returned as-is. `ResolvedFrame` carries `resolved` (`false` on raw-frame passthrough), raw `url`/`line`/`column`/`func` (Chrome and Firefox stack formats), `source`/`originalLine`/`originalColumn`/`name` (resolved original position), and `snippet` (`SnippetLine[]` — the error line plus 3 lines of context on each side, `highlight: true` on the error line, when `sourcesContent` is available).

- **Vite**: maps come from `server.moduleGraph.getModuleByUrl(...).transformResult.map`, trying `pathname + search` first, then `pathname` alone. **Webpack**: maps come from `.map` assets collected via the `assetEmitted` compiler hook.
- Candidate maps are validated with a zod schema (`version`, `sources`, `names`, `mappings`) before use. Browser stack line/column values are 1-based; the resolver converts columns to 0-based before querying. Resolution failures are silent: frames are kept with `resolved: false`, and a batch-level failure writes the raw body.

## Backend Server Endpoints

The companion ingest server (`server/`, Koa + TypeScript; default port 8088, configured in `server/config.yml` together with `server.body_limit`, CORS `allowed_origins`, `log.dir`/`log.file_prefix`/`log.max_size`/`log.rotate_daily`, and `sourcemap.enabled`/`sourcemap.dir`) is what production `dsn: "/api/log"` targets (`server/src/routes.ts`):

| Method & Path          | Behavior                                                                                                                                                                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/log`        | Accepts the versioned JSON envelope. Responds `204` on success; `400` on empty body; `413` over `body_limit`; `500` on log-write failure. Each batch is appended as one JSONL line under `logs/<YYYY-MM>/sentry_*.jsonl`. |
| `HEAD /api/log`        | Responds `204` for endpoint liveness.                                                                                                                                                                            |
| `GET /api/health`      | `{ status: "ok", timestamp, services: { disk } }` — writes and deletes a probe file in the log dir.                                                                                                                                |
| `GET /api/logs/files`  | Lists log files as `{ name, size, mtime, lines }[]`, newest first, `Cache-Control: no-store`.                                                                                                                                      |
| `GET /api/logs/events` | `?file=<YYYY-MM/name.jsonl>` or `all`; returns `{ files, count, events }` sorted by `timestamp` ascending; ETag + `If-None-Match` → `304`; invalid file name → `400`.                                                              |

CORS origins, methods (`POST`, `OPTIONS`, `GET`, `HEAD`), and headers (`Content-Type`, `Authorization`) come from `server/config.yml` (`server/src/index.ts`). When `sourcemap.enabled` is `true`, `POST /api/log` bodies are enriched with the same `sourcemap.frames` fields described above (resolved from `.map` files in `sourcemap.dir`) before being written (`server/src/source-map.ts`).

## MCP error search

Connect agents to the collector with Streamable HTTP at `/mcp` or legacy HTTP + SSE at `/mcp/sse`. Use `sentry_search_errors` for keyword, time, runtime, project, trace, and original location filters. Use `sentry_get_error` for stored stack and Source Map details. Configure `SENTRY_MCP_TOKEN` and `SENTRY_MCP_ALLOWED_HOSTS` for a remote deployment.

## Debug Logging

SDK console output is off by default. `debug: true` enables styled, collapsed console groups for all SDK activity (capture, queueing, transport results with elapsed time, plugin init). The logger reads `globalThis.__sentry__?.options.debug` on every call, so toggling at runtime takes effect immediately (`globalThis.__sentry__?.setOptions({ debug: false })`). The `sentry` singleton is assigned to `globalThis.__sentry__` when the SDK module loads (`sentry/src/utils/sentry.ts`), making it a debugging handle for live options and `deviceInfo`. The logger's error output uses a native `console.error` captured before decoration, so `debug` never makes the SDK report its own log lines.

## Browser Compatibility

- Fetch handles normal delivery. Browser page exit uses Beacon or keepalive Fetch within the 60 KiB budget.
- `PerformanceObserver` powers Web Vitals, long task, and resource timing; `MutationObserver` powers first-screen paint and the dynamic-resource fallback; `IntersectionObserver` is required by `ExposurePlugin` and used by FSP when available; `requestIdleCallback` is used opportunistically by white-screen sampling with a direct-call fallback; `performance.measureUserAgentSpecificMemory` is optional (Chrome-only).
- `@rrweb/record` and `pako` load dynamically only via `ScreenRecordPlugin`; `@fingerprintjs/fingerprintjs` only when `enableFingerprint: true`.
- UUIDs come from `generateUUID()` (`sentry/src/utils/uuid.ts`): `crypto.randomUUID` when available, else a `crypto.getRandomValues`-based v4, so the SDK works on insecure (plain-http) contexts. `localStorage`/`sessionStorage` access is wrapped in try/catch; blocked-storage browsers fall back to per-call UUIDs.

## Session and Device Identity

| Key                          | Storage        | Description                              |
| ---------------------------- | -------------- | ---------------------------------------- |
| `yukino_sentry_device_id`    | localStorage   | Persistent device identifier (UUID).     |
| `yukino_sentry_session_id`   | sessionStorage | Session identifier (UUID, per tab).      |
| `yukino_sentry_anonymous_id` | localStorage   | FingerprintJS visitor id (when enabled). |

Browser IDs are read once per runtime and included in the shared source metadata. The collector exposes them at the event root. Node.js has a process-local session ID.

## Production Configuration Example

The demo app (`client/src/main.tsx`) is a working reference: `init({ dsn: "/api/log", debug: true, enableHttpPerformance: true, excludeAPIs: [/\/api\/logs\//] })` with `PerformancePlugin`, `ScreenRecordPlugin`, and an `ExposurePlugin` instance; declarative `yukino-sentry-ev`/`yukino-sentry-msg` attributes on navigation; `ReactErrorBoundary` on a crash page; `traceError` from a dev error seeder; `unzipScreenRecord` to replay screen records in the dashboard.

```ts
import { init, enablePlugin, beforeSend } from "@yukino.js/sentry";
import {
  PerformancePlugin,
  ScreenRecordPlugin,
  ExposurePlugin,
} from "@yukino.js/sentry/plugins";

init({
  dsn: "https://example.com/api/log",
  projectId: "production-web",
  enableFingerprint: true,
  enableHttpPerformance: true,
  excludeAPIs: ["https://example.com/api/log"],
  ignoreErrors: [/ResizeObserver loop limit exceeded/],
});

const exposure = new ExposurePlugin();
enablePlugin(new PerformancePlugin(), new ScreenRecordPlugin(), exposure);

beforeSend((data) => data); // inspect or transform every report; return false to drop it
```
