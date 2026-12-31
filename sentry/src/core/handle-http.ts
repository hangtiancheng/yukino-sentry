import { Status, type HttpData, type EventHandler } from "../types";
import {
  event2breadcrumb,
  sentryLogger,
  sentry,
  transformHttpData,
} from "../utils";
import reporter from "../reporter";
import breadcrumb from "./breadcrumb.js";

export const handleHttp: EventHandler<HttpData> = (data: HttpData) => {
  const transformedData = transformHttpData(data);
  const { name, timestamp, message, status, type } = transformedData;

  if (status === Status.Error) {
    sentryLogger.error(`Request error: ${name}`, data);
  } else {
    sentryLogger.info(`Request complete: ${name}`, data);
  }

  if (status === Status.Error || sentry.options.enableHttpPerformance) {
    reporter.send(transformedData);
  }
  breadcrumb.push({
    name: `${transformedData.method} ${transformedData.api}`,
    timestamp,
    message,
    status,
    type,
    userAction: event2breadcrumb(type),
  });
};
