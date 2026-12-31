import { describeTelemetry } from "../utils/normalize.js";
import { isIgnoredError } from "../utils/index.js";
import reporter from "../reporter/index.js";
import { EventType, Status } from "../types/index.js";
import { getBaseData } from "../utils/index.js";

interface FrameworkErrorInput {
  readonly type: EventType.React | EventType.Vue | EventType.OtherFrameworks;
  readonly error: unknown;
  readonly context: unknown;
}

function getErrorName(error: unknown): string {
  if (error instanceof Error) return error.name;
  if (error === null) return "null";
  if (error === undefined) return "undefined";
  if (typeof error === "object") {
    const proto = Object.getPrototypeOf(error);
    const ctorName = proto?.constructor?.name;
    return ctorName ?? "Object";
  }
  return typeof error;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error === null) return "null";
  if (error === undefined) return "undefined";
  return describeTelemetry(error);
}

function getErrorStack(error: unknown): string | undefined {
  if (error instanceof Error) return error.stack;
  if (error !== null && typeof error === "object") {
    const stack = Reflect.get(error, "stack");
    return typeof stack === "string" ? stack : undefined;
  }
  return undefined;
}

export function reportFrameworkError(input: FrameworkErrorInput): void {
  let message = "[Unserializable]";
  let name = "Unknown Error";
  let stack: string | undefined;
  try {
    message = getErrorMessage(input.error);
    name = getErrorName(input.error);
    stack = getErrorStack(input.error);
  } catch {
    // Error-like objects can expose throwing getters.
  }
  if (isIgnoredError(message)) return;
  reporter.send({
    ...getBaseData(),
    type: input.type,
    name,
    message,
    status: Status.Error,
    extra: {
      stack,
      context: input.context,
    },
  });
}
