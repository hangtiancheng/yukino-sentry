import { isBrowserRuntime } from "../utils/runtime.js";

export const MAX_KEEPALIVE_BYTES = 60 * 1024;
export const REPORT_TIMEOUT_MS = 10_000;

const encoder = new TextEncoder();

export function getBodyByteLength(body: string): number {
  return encoder.encode(body).byteLength;
}

export function sendBeacon(dsn: string, body: string): boolean {
  try {
    return isBrowserRuntime() && navigator.sendBeacon?.(dsn, body) === true;
  } catch {
    return false;
  }
}

export type TransportResult =
  | { kind: "sent" | "split" | "drop" }
  | { kind: "retry"; delay?: number | undefined };

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;
  const delay = /^\d+$/.test(header)
    ? Number(header) * 1000
    : Date.parse(header) - Date.now();
  return Number.isFinite(delay) ? Math.max(0, delay) : undefined;
}

export async function reportByFetch(
  dsn: string,
  body: string,
  keepalive: boolean,
  controller: AbortController,
): Promise<TransportResult> {
  const timer = setTimeout(() => controller.abort(), REPORT_TIMEOUT_MS);
  try {
    const response = await fetch(dsn, {
      method: "POST",
      body,
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      credentials: "omit",
      redirect: "error",
      keepalive,
      signal: controller.signal,
    });
    const { status } = response;
    const delay = parseRetryAfter(response.headers.get("retry-after"));
    void response.body?.cancel().catch(() => undefined);
    if (response.ok) return { kind: "sent" };
    if (status === 413 || status === 400 || status === 422)
      return { kind: "split" };
    if (status === 408 || status === 425 || status === 429 || status >= 500) {
      return { kind: "retry", delay };
    }
    return { kind: "drop" };
  } catch {
    return { kind: "retry" };
  } finally {
    clearTimeout(timer);
  }
}
