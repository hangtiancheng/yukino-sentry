import { sentry } from "../utils";

const windowMs = 10_000;
const maxFingerprints = 1000;
const recent = new Map<string, number>();

export function clearErrorDedup(): void {
  recent.clear();
}

export function reportOncePerError(errorId: string, report: () => void): void {
  if (!sentry.options.repeatCodeError) {
    const now = performance.now();
    const previous = recent.get(errorId);
    if (previous !== undefined && now - previous < windowMs) return;
    recent.delete(errorId);
    recent.set(errorId, now);
    if (recent.size > maxFingerprints) {
      const oldest = recent.keys().next().value;
      if (oldest !== undefined) recent.delete(oldest);
    }
  }
  report();
}
