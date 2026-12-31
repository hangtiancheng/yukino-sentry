import {
  EventType,
  Status,
  type BaseDataWithEvent,
  type ExtendedErrorEvent,
  type ResourceError,
  type EventHandler,
} from "../types";
import {
  event2breadcrumb,
  isError,
  isErrorEvent,
  isIExtendedErrorEvent,
  isIgnoredError,
  sentryLogger,
} from "../utils";
import reporter from "../reporter";
import breadcrumb from "./breadcrumb.js";
import { reportOncePerError } from "./error-dedup.js";
import { handleCodeError } from "./handle-code-error.js";
import { normalizeTelemetry } from "../utils/normalize.js";
import { sanitizeUrl } from "../utils/telemetry-url.js";

export const handleError: EventHandler<BaseDataWithEvent> = ({
  extra: err,
  ...rest
}) => {
  sentryLogger.error("Error captured", err);
  try {
    if (isErrorEvent(err)) {
      handleCodeError(err, rest.type);
      return;
    }
    if (isIExtendedErrorEvent(err)) {
      reportResourceError(err, rest);
      return;
    }
    if (isError(err)) {
      reportRuntimeError(err, rest);
      return;
    }
    reportUnknownError(err, rest);
  } catch {
    reportUnknownError("[Unserializable]", rest);
  }
};

function reportResourceError(
  err: ExtendedErrorEvent,
  rest: Omit<BaseDataWithEvent, "extra">,
): void {
  const { localName } = err.target;
  const src = sanitizeUrl(err.target.src ?? "");
  const href = sanitizeUrl(err.target.href ?? "");
  const resourceError: ResourceError = {
    ...rest,
    type: EventType.Resource,
    status: Status.Error,
    name: localName,
    src,
    href,
    message: `Failed to load ${localName}: ${src || href}`,
  };
  reportOncePerError(
    `${EventType.Resource}-${localName}-${src || href}`,
    () => {
      reporter.send(resourceError);
    },
  );
  breadcrumb.push({
    ...resourceError,
    userAction: event2breadcrumb(EventType.Resource),
  });
}

function reportRuntimeError(
  err: Error,
  rest: Omit<BaseDataWithEvent, "extra">,
): void {
  const { name, message, stack } = err;
  if (isIgnoredError(message)) return;
  reportBaseError({
    ...rest,
    name,
    message,
    extra: stack || undefined,
  });
}

function reportUnknownError(
  err: unknown,
  rest: Omit<BaseDataWithEvent, "extra">,
): void {
  const normalized = normalizeTelemetry(err);
  const fields =
    normalized && typeof normalized === "object" && !Array.isArray(normalized)
      ? normalized
      : undefined;
  const name =
    fields && "name" in fields && typeof fields.name === "string"
      ? fields.name
      : "Unknown Error";
  const stack =
    fields && "stack" in fields && typeof fields.stack === "string"
      ? fields.stack
      : undefined;
  const message =
    fields && "message" in fields && typeof fields.message === "string"
      ? fields.message
      : describeUnknownError(err, normalized);
  if (isIgnoredError(message)) return;
  reportBaseError({
    ...rest,
    name,
    message,
    extra: stack,
  });
}

function describeUnknownError(error: unknown, normalized: unknown): string {
  if (typeof normalized === "string") return normalized;
  if (normalized && typeof normalized === "object")
    return JSON.stringify(normalized).slice(0, 8192);
  return String(error);
}

function reportBaseError(data: BaseDataWithEvent): void {
  const payload: BaseDataWithEvent = { ...data, status: Status.Error };
  reportOncePerError(
    JSON.stringify([
      payload.type,
      payload.name.slice(0, 256),
      payload.message.slice(0, 1024),
      typeof payload.extra === "string" ? payload.extra.slice(0, 512) : "",
    ]),
    () => {
      reporter.send(payload);
    },
  );
  breadcrumb.push({
    ...payload,
    userAction: event2breadcrumb(data.type),
  });
}
