import type { ReportData } from "../types";

type TriggerEvent = Pick<ReportData, "id" | "traceId" | "url">;
type Listener = (event: TriggerEvent) => void;

const listeners = new Set<Listener>();

export function onScreenRecord(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function requestScreenRecord(report: TriggerEvent): void {
  for (const listener of listeners) listener(report);
}
