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
import { describeTelemetry } from "../utils/normalize.js";
import { sanitizeUrl } from "../utils/telemetry-url.js";

export const handleError: EventHandler<BaseDataWithEvent> = ({
  extra: err,
  ...rest
}) => {
  sentryLogger.error("Error captured", err);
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
    extra: stack || err,
  });
}

function reportUnknownError(
  err: unknown,
  rest: Omit<BaseDataWithEvent, "extra">,
): void {
  const message =
    typeof err === "object" && err !== null
      ? describeTelemetry(err)
      : String(err);
  if (isIgnoredError(message)) return;
  reportBaseError({
    ...rest,
    name: "Unknown Error",
    message,
    extra: err,
  });
}

function reportBaseError(data: BaseDataWithEvent): void {
  const payload: BaseDataWithEvent = { ...data, status: Status.Error };
  reportOncePerError(
    `${data.type}-${payload.name}-${payload.message}-${typeof payload.extra === "string" ? payload.extra.slice(0, 512) : ""}`,
    () => {
      reporter.send(payload);
    },
  );
  breadcrumb.push({
    ...payload,
    userAction: event2breadcrumb(data.type),
  });
}
