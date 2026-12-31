import { TRACEPARENT_HEADER } from "../constants/index.js";
import { EventType, type HttpData } from "../types";
import {
  decorateProp,
  getBaseData,
  isExcludedApi,
  noop,
  parseServerTiming,
  sentry,
} from "../utils";
import type { Cleanup } from "../utils/decorate-prop.js";
import { resolveUrl, sanitizeUrl } from "../utils/telemetry-url.js";
import { pub } from "./bus.js";
import {
  formatTraceparent,
  generateSpanId,
  parseTraceparent,
  shouldPropagateTrace,
} from "./trace.js";

type XhrOpen = (
  method: string,
  url: string | URL,
  async?: boolean,
  username?: string | null,
  password?: string | null,
) => void;
const MAX_RESPONSE_BYTES = 4096;
const BODY_TIMEOUT_MS = 500;

function makeHttpData(
  type: EventType.Fetch | EventType.Xhr,
  method: string,
  url: string,
): HttpData {
  return {
    ...getBaseData(),
    type,
    name: type === EventType.Fetch ? "Fetch" : "XMLHttpRequest",
    api: sanitizeUrl(url),
    method,
    ...(globalThis.location ? { pageUrl: globalThis.location.href } : {}),
    spanId: generateSpanId(),
    elapsedTime: 0,
    statusCode: 0,
  };
}

function shouldIgnoreRequest(api: string, endpoint: string): boolean {
  return (
    (endpoint !== "" &&
      (api === endpoint || resolveUrl(api) === resolveUrl(endpoint))) ||
    isExcludedApi(api)
  );
}

function useTraceparent(data: HttpData, header: string): void {
  const context = parseTraceparent(header);
  if (!context) return;
  data.traceId = context.traceId;
  data.spanId = context.spanId;
}

export function pubXhr(): Cleanup {
  if (typeof XMLHttpRequest === "undefined") return noop;
  const endpoint = sentry.options.dsn;
  const requests = new WeakMap<
    XMLHttpRequest,
    { method: string; url: string; traceparent?: string; cleanup?: Cleanup }
  >();
  const xhrProto = XMLHttpRequest.prototype;
  let active = true;
  const restoreOpen = decorateProp(xhrProto, "open", (open: XhrOpen) => {
    return function (this: XMLHttpRequest, ...args: Parameters<XhrOpen>) {
      const [method, url] = args;
      const previous = requests.get(this);
      open.apply(this, args);
      previous?.cleanup?.();
      requests.delete(this);
      if (!active) return;
      try {
        const api = String(url);
        if (!shouldIgnoreRequest(api, endpoint))
          requests.set(this, {
            method: String(method).toUpperCase(),
            url: api,
          });
      } catch {
        // Native XHR has already opened the request.
      }
    };
  });
  const restoreHeader = decorateProp(
    xhrProto,
    "setRequestHeader",
    (setHeader) => {
      return function (this: XMLHttpRequest, name: string, value: string) {
        setHeader.call(this, name, value);
        const request = requests.get(this);
        if (
          request &&
          typeof name === "string" &&
          name.toLowerCase() === TRACEPARENT_HEADER
        )
          request.traceparent = request.traceparent === undefined ? value : "";
      };
    },
  );
  const restoreSend = decorateProp(xhrProto, "send", (send) => {
    return function (
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null,
    ) {
      const request = requests.get(this);
      if (
        !active ||
        !request ||
        request.cleanup ||
        this.readyState !== XMLHttpRequest.OPENED
      )
        return send.call(this, body);

      const data = makeHttpData(EventType.Xhr, request.method, request.url);
      const start = performance.now();
      if (request.traceparent !== undefined) {
        useTraceparent(data, request.traceparent);
      } else if (shouldPropagateTrace(request.url)) {
        try {
          this.setRequestHeader(
            TRACEPARENT_HEADER,
            formatTraceparent(data.traceId, data.spanId),
          );
        } catch {
          // The original send call still determines whether the request is valid.
        }
      }
      let aborted = false;
      const onAbort = () => {
        aborted = true;
      };
      const cleanup = () => {
        this.removeEventListener("abort", onAbort);
        this.removeEventListener("loadend", onLoadEnd);
        delete request.cleanup;
      };
      const onLoadEnd = () => {
        cleanup();
        if (!active || aborted) return;
        try {
          data.elapsedTime = Math.round(performance.now() - start);
          data.statusCode = this.status;
          const serverTiming = parseServerTiming(
            this.getResponseHeader("server-timing"),
          );
          if (serverTiming?.length) data.serverTiming = serverTiming;
          if (
            sentry.options.captureHttpResponseBody &&
            data.statusCode >= 400 &&
            (this.responseType === "" || this.responseType === "text")
          ) {
            data.responseData = this.responseText.slice(0, MAX_RESPONSE_BYTES);
          }
          pub(EventType.Xhr, data);
        } catch {
          // Telemetry must not alter XHR event delivery.
        }
      };
      request.cleanup = cleanup;
      this.addEventListener("abort", onAbort, { once: true });
      this.addEventListener("loadend", onLoadEnd, { once: true });
      try {
        return send.call(this, body);
      } catch (error) {
        cleanup();
        throw error;
      }
    };
  });
  return () => {
    active = false;
    restoreSend();
    restoreHeader();
    restoreOpen();
  };
}

async function readErrorResponse(
  response: Response,
): Promise<string | undefined> {
  const contentType = response.headers.get("content-type") ?? "";
  if (
    !/^(?:text\/|application\/(?:json|[\w.+-]+\+json)(?:\s*;|$))/i.test(
      contentType,
    )
  )
    return;
  const reader = response.clone().body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let remaining = MAX_RESPONSE_BYTES;
  let text = "";
  const timer = setTimeout(
    () => void reader.cancel().catch(noop),
    BODY_TIMEOUT_MS,
  );
  try {
    while (remaining > 0) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value.subarray(0, remaining), { stream: true });
      remaining -= value.byteLength;
    }
    return text + decoder.decode();
  } finally {
    clearTimeout(timer);
    void reader.cancel().catch(noop);
  }
}

export function pubFetch(): Cleanup {
  if (typeof globalThis.fetch !== "function") return noop;
  let active = true;
  const endpoint = sentry.options.dsn;
  const restore = decorateProp(globalThis, "fetch", (fetch) => {
    return function (input: RequestInfo | URL, options?: RequestInit) {
      if (!active) return fetch.call(globalThis, input, options);
      const request =
        typeof Request !== "undefined" && input instanceof Request
          ? input
          : undefined;
      let init = options;
      let data: HttpData | undefined;
      let api = "";
      try {
        api = request?.url ?? String(input);
        if (!shouldIgnoreRequest(api, endpoint)) {
          data = makeHttpData(
            EventType.Fetch,
            String(options?.method ?? request?.method ?? "GET").toUpperCase(),
            api,
          );
        }
      } catch {
        // Leave input conversion and validation to native fetch.
      }
      if (!data) return fetch.call(globalThis, input, options);
      const event = data;
      const shouldReadBody = sentry.options.captureHttpResponseBody;
      try {
        if (
          shouldPropagateTrace(api) &&
          (options?.mode ?? request?.mode) !== "no-cors"
        ) {
          const headers = new Headers(options?.headers ?? request?.headers);
          const existing = headers.get(TRACEPARENT_HEADER);
          if (existing !== null) {
            useTraceparent(data, existing);
          } else {
            headers.set(
              TRACEPARENT_HEADER,
              formatTraceparent(data.traceId, data.spanId),
            );
            init = { headers };
            Object.setPrototypeOf(init, options ?? null);
          }
        }
      } catch {
        // Preserve fetch's validation and rejection behavior.
      }

      const start = performance.now();
      const report = () => {
        if (active) pub(EventType.Fetch, event);
      };
      return fetch.call(globalThis, input, init).then(
        (response) => {
          if (
            !active ||
            response.type === "opaque" ||
            response.type === "opaqueredirect"
          )
            return response;
          try {
            event.elapsedTime = Math.round(performance.now() - start);
            event.statusCode = response.status;
            const timing = parseServerTiming(
              response.headers.get("server-timing"),
            );
            if (timing?.length) event.serverTiming = timing;
            if (shouldReadBody && response.status >= 400) {
              void readErrorResponse(response)
                .then((body) => {
                  if (body !== undefined) event.responseData = body;
                })
                .catch(noop)
                .then(report);
            } else {
              report();
            }
          } catch {
            // Preserve the application's response if instrumentation fails.
          }
          return response;
        },
        (error: unknown) => {
          try {
            const signal = init?.signal;
            if (
              active &&
              !(signal === undefined ? request?.signal : signal)?.aborted
            ) {
              event.elapsedTime = Math.round(performance.now() - start);
              event.message =
                error instanceof Error ? error.message : "Network error";
              report();
            }
          } catch {
            // Preserve the original rejection.
          }
          throw error;
        },
      );
    };
  });
  return () => {
    active = false;
    restore();
  };
}
