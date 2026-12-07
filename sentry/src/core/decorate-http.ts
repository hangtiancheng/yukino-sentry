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
    spanId: generateSpanId(),
    elapsedTime: 0,
    statusCode: 0,
  };
}

function shouldIgnoreRequest(api: string, endpoint: string): boolean {
  return (
    (endpoint !== "" && resolveUrl(api) === endpoint) || isExcludedApi(api)
  );
}

export function pubXhr(): Cleanup {
  if (typeof XMLHttpRequest === "undefined") return noop;
  const endpoint = resolveUrl(sentry.options.dsn);
  const requests = new WeakMap<
    XMLHttpRequest,
    { method: string; url: string; hasTraceparent?: boolean }
  >();
  const xhrProto = XMLHttpRequest.prototype;
  let active = true;
  const restoreOpen = decorateProp(xhrProto, "open", (open: XhrOpen) => {
    return function (
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
      async?: boolean,
      username?: string | null,
      password?: string | null,
    ) {
      open.call(this, method, url, async ?? true, username, password);
      const api = String(url);
      if (shouldIgnoreRequest(api, endpoint)) requests.delete(this);
      else requests.set(this, { method: method.toUpperCase(), url: api });
    };
  });
  const restoreHeader = decorateProp(
    xhrProto,
    "setRequestHeader",
    (setHeader) => {
      return function (this: XMLHttpRequest, name: string, value: string) {
        setHeader.call(this, name, value);
        const request = requests.get(this);
        if (request && name.toLowerCase() === TRACEPARENT_HEADER)
          request.hasTraceparent = true;
      };
    },
  );
  const restoreSend = decorateProp(xhrProto, "send", (send) => {
    return function (
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null,
    ) {
      const request = requests.get(this);
      if (!request || this.readyState !== XMLHttpRequest.OPENED)
        return send.call(this, body);

      const data = makeHttpData(EventType.Xhr, request.method, request.url);
      const start = performance.now();
      if (!request.hasTraceparent && shouldPropagateTrace(request.url)) {
        try {
          this.setRequestHeader(
            TRACEPARENT_HEADER,
            formatTraceparent(data.traceId, data.spanId),
          );
        } catch {
          // The original send call still determines whether the request is valid.
        }
      }
      const onLoadEnd = () => {
        if (!active) return;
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
      this.addEventListener("loadend", onLoadEnd, { once: true });
      try {
        return send.call(this, body);
      } catch (error) {
        this.removeEventListener("loadend", onLoadEnd);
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
  const endpoint = resolveUrl(sentry.options.dsn);
  const restore = decorateProp(globalThis, "fetch", (fetch) => {
    return function (input: RequestInfo | URL, options?: RequestInit) {
      const request =
        typeof Request !== "undefined" && input instanceof Request
          ? input
          : undefined;
      const api = request?.url ?? String(input);
      if (shouldIgnoreRequest(api, endpoint))
        return fetch.call(globalThis, input, options);

      const data = makeHttpData(
        EventType.Fetch,
        (options?.method ?? request?.method ?? "GET").toUpperCase(),
        api,
      );
      const shouldReadBody = sentry.options.captureHttpResponseBody;
      let init = options;
      if (shouldPropagateTrace(api)) {
        try {
          const headers = new Headers(options?.headers ?? request?.headers);
          const existing = headers.get(TRACEPARENT_HEADER);
          if (existing === null) {
            headers.set(
              TRACEPARENT_HEADER,
              formatTraceparent(data.traceId, data.spanId),
            );
            init = { ...options, headers };
          } else {
            const context = parseTraceparent(existing);
            if (context) {
              data.traceId = context.traceId;
              data.spanId = context.spanId;
            }
          }
        } catch {
          // Preserve fetch's validation and rejection behavior.
        }
      }

      const start = performance.now();
      const report = () => {
        if (active) pub(EventType.Fetch, data);
      };
      return fetch.call(globalThis, input, init).then(
        (response) => {
          if (
            !active ||
            response.type === "opaque" ||
            response.type === "opaqueredirect"
          )
            return response;
          data.elapsedTime = Math.round(performance.now() - start);
          data.statusCode = response.status;
          const timing = parseServerTiming(
            response.headers.get("server-timing"),
          );
          if (timing?.length) data.serverTiming = timing;
          if (shouldReadBody && response.status >= 400) {
            void readErrorResponse(response)
              .then((body) => {
                if (body !== undefined) data.responseData = body;
              })
              .catch(noop)
              .then(report);
          } else {
            report();
          }
          return response;
        },
        (error: unknown) => {
          if (active && !(init?.signal ?? request?.signal)?.aborted) {
            data.elapsedTime = Math.round(performance.now() - start);
            data.message =
              error instanceof Error ? error.message : "Network error";
            report();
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
