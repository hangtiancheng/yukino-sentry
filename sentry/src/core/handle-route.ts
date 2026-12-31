import {
  EventType,
  type BaseDataWithEvent,
  type RouteData,
  type EventHandler,
} from "../types";
import { sanitizeUrl } from "../utils/telemetry-url.js";
import { UNKNOWN } from "../constants";
import { event2breadcrumb } from "../utils";
import breadcrumb from "./breadcrumb.js";
import { recordRoutePageView } from "./pv-lifecycle.js";

function isHashChangeEvent(value: unknown): value is HashChangeEvent {
  return value instanceof HashChangeEvent;
}

export const handleHistory: EventHandler<RouteData> = ({
  from,
  to,
  ...rest
}: RouteData) => {
  const routeChange = `${sanitizeUrl(from)} => ${sanitizeUrl(to)}`;
  const routeData: RouteData = {
    ...rest,
    name: routeChange,
    message: "",
    type: EventType.History,
    from,
    to,
  };
  breadcrumb.push({
    ...routeData,
    userAction: event2breadcrumb(EventType.History),
  });
  recordRoutePageView(to, from, "HistoryChange");
};

export const handleHashChange: EventHandler<BaseDataWithEvent> = ({
  extra,
  ...rest
}: BaseDataWithEvent) => {
  const from = isHashChangeEvent(extra) ? extra.oldURL : UNKNOWN;
  const to = isHashChangeEvent(extra) ? extra.newURL : UNKNOWN;
  const pathChange = `${sanitizeUrl(from)} => ${sanitizeUrl(to)}`;
  const routeData: RouteData = {
    ...rest,
    name: pathChange,
    message: "",
    type: EventType.HashChange,
    from,
    to,
  };
  breadcrumb.push({
    ...routeData,
    userAction: event2breadcrumb(EventType.HashChange),
  });
  recordRoutePageView(to, from, "HashChange");
};
