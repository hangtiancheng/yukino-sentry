import {
  EventType,
  Status,
  type BaseDataWithEvent,
  type EventHandler,
} from "../types";
import {
  event2breadcrumb,
  getDeclarativeClickData,
  isErrorEvent,
  sentryLogger,
} from "../utils";
import reporter from "../reporter";
import breadcrumb from "./breadcrumb.js";
import { handleCodeError } from "./handle-code-error.js";
import { handleError } from "./handle-error.js";

function extractRejectionReason(extra: unknown): unknown {
  if (
    typeof Event !== "undefined" &&
    extra instanceof Event &&
    "reason" in extra
  ) {
    return Reflect.get(extra, "reason");
  }
  return extra;
}

export const handleUnhandledRejection: EventHandler<BaseDataWithEvent> = (
  data: BaseDataWithEvent,
) => {
  const reason = extractRejectionReason(data.extra);
  sentryLogger.error("Unhandled rejection captured", reason);
  if (isErrorEvent(reason)) {
    handleCodeError(reason, EventType.UnhandledRejection);
    return;
  }
  handleError({ ...data, extra: reason });
};

export const handleClick: EventHandler<BaseDataWithEvent> = ({
  extra,
  ...rest
}: BaseDataWithEvent) => {
  if (!(extra instanceof MouseEvent)) return;
  const clickData = getDeclarativeClickData(extra);
  if (!clickData) return;
  const { ev, msg, ...details } = clickData;
  const data: BaseDataWithEvent = {
    ...rest,
    type: EventType.Click,
    name: ev,
    message: msg,
    status: Status.OK,
    extra: details,
  };
  breadcrumb.push({ ...data, userAction: event2breadcrumb(EventType.Click) });
  reporter.send(data);
};
