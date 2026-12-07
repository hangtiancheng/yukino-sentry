import { EventType, Status, type ReportPayload } from "../types";
import { getTraceContext } from "../core/trace.js";
import { getDeviceId, getSessionId } from "./session.js";
import { isBrowserRuntime } from "./runtime.js";
import { generateUUID } from "./uuid.js";

function getBaseData(): ReportPayload {
  return {
    id: generateUUID(),
    ...(isBrowserRuntime() ? { deviceId: getDeviceId() } : {}),
    sessionId: getSessionId(),
    traceId: getTraceContext().traceId,
    message: "",
    timestamp: Date.now(),
    name: "",
    status: Status.OK,
    type: EventType.Custom,
  };
}

export default getBaseData;
