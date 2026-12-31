import { UNKNOWN } from "../constants";
import { sentry } from "../utils";
import { flushBatchErrors } from "./handle-code-error.js";

export function setVisitorId(visitorId: string): void {
  if (sentry.options.visitorId === visitorId) return;
  flushBatchErrors();
  sentry.setOptions({ visitorId });
}

export function setUserId(userId: string): void {
  if (sentry.options.userId === userId) return;
  flushBatchErrors();
  sentry.setOptions({ userId });
}

export function getIdentity() {
  const { anonymousId, visitorId, userId } = sentry.options;
  return {
    anonymousId,
    visitorId,
    userId,
    hasAnonymousId: anonymousId !== UNKNOWN,
    hasVisitorId: visitorId !== UNKNOWN,
  };
}
