const MAX_DEPTH = 6;
const MAX_ENTRIES = 100;
const MAX_NODES = 1200;
const MAX_TEXT = 48 * 1024;
const MAX_STRING = 8192;

const discardedKeys = new Set(["__proto__", "constructor", "prototype"]);

/** Copies telemetry into bounded JSON data without invoking getters or toJSON. */
export function normalizeTelemetry(
  input: unknown,
  countBytes?: (bytes: number) => void,
): unknown {
  const ancestors = new Set<object>();
  let remainingNodes = MAX_NODES;
  let remainingText = MAX_TEXT;

  function text(value: string, limit = MAX_STRING): string {
    const length = Math.min(value.length, limit, remainingText);
    remainingText -= length;
    return value.slice(0, length);
  }

  function visit(value: unknown, depth: number): unknown {
    if (--remainingNodes < 0) return undefined;
    if (typeof value === "string") return text(value);
    if (typeof value === "bigint") return text(String(value));
    if (typeof value !== "object" || value === null) {
      return typeof value === "function" || typeof value === "symbol"
        ? undefined
        : value;
    }
    if (ancestors.has(value)) return "[Circular]";
    if (depth >= MAX_DEPTH) return "[Truncated]";
    ancestors.add(value);
    try {
      if (value instanceof Date) {
        const timestamp = Date.prototype.getTime.call(value);
        return Number.isFinite(timestamp)
          ? new Date(timestamp).toISOString()
          : null;
      }
      if (Array.isArray(value)) {
        const result: unknown[] = [];
        for (
          let index = 0;
          index < Math.min(value.length, MAX_ENTRIES) && remainingNodes > 0;
          index++
        ) {
          result.push(
            visit(
              Object.getOwnPropertyDescriptor(value, index)?.value,
              depth + 1,
            ),
          );
        }
        return result;
      }
      if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer)
        return "[Binary]";
      if (value instanceof Error) {
        const fields: Record<string, unknown> = {};
        for (const key of ["name", "message", "stack", "cause", "errors"]) {
          const descriptor = Object.getOwnPropertyDescriptor(value, key);
          if (descriptor && "value" in descriptor) {
            const normalized = visit(descriptor.value, depth + 1);
            if (normalized !== undefined) fields[key] = normalized;
          }
        }
        return fields;
      }
      const result: Record<string, unknown> = {};
      let entries = 0;
      for (const key in value) {
        if (entries >= MAX_ENTRIES || remainingNodes <= 0 || remainingText <= 0)
          break;
        if (discardedKeys.has(key) || key.length > 128) continue;
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor || !("value" in descriptor)) continue;
        entries++;
        remainingText -= key.length;
        if (remainingText < 0) break;
        const normalized = visit(descriptor.value, depth + 1);
        if (normalized !== undefined) result[key] = normalized;
      }
      return result;
    } catch {
      return "[Unserializable]";
    } finally {
      ancestors.delete(value);
    }
  }

  const normalized = visit(input, 0);
  countBytes?.(
    (MAX_NODES - remainingNodes) * 32 + (MAX_TEXT - remainingText) * 2,
  );
  return normalized;
}

export function describeTelemetry(value: unknown): string {
  if (typeof value === "string") return value.slice(0, MAX_STRING);
  return (
    JSON.stringify(normalizeTelemetry(value))?.slice(0, MAX_STRING) ??
    typeof value
  );
}
