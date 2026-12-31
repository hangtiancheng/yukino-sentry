import { generateUUID } from "./uuid.js";
import { isBrowserRuntime } from "./runtime.js";

const DEVICE_ID_KEY = "yukino_sentry_device_id";
const SESSION_ID_KEY = "yukino_sentry_session_id";

let memoryDeviceId: string | undefined;
let memorySessionId: string | undefined;

function loadId(
  storage: "localStorage" | "sessionStorage",
  key: string,
): string {
  const id = generateUUID();
  if (isBrowserRuntime()) {
    try {
      const store = globalThis[storage];
      const persisted = store.getItem(key);
      if (persisted) return persisted;
      store.setItem(key, id);
    } catch {
      // Retain an in-memory ID when browser storage is unavailable.
    }
  }
  return id;
}

export function getDeviceId(): string {
  memoryDeviceId ??= loadId("localStorage", DEVICE_ID_KEY);
  return memoryDeviceId;
}

export function getSessionId(): string {
  memorySessionId ??= loadId("sessionStorage", SESSION_ID_KEY);
  return memorySessionId;
}
