import { createContext, useContext } from "react";
import type { EventSource, LogFileInfo, ReportEvent } from "./log-types";

export const REFRESH_CHOICES = [
  { value: "5000", label: "Every 5s" },
  { value: "15000", label: "Every 15s" },
  { value: "60000", label: "Every minute" },
  { value: "0", label: "Refresh paused" },
] as const;

export type SourceFilter = "all" | EventSource;

export interface LogsContextValue {
  files: LogFileInfo[];
  selectedFile: string;
  setSelectedFile: (file: string) => void;
  refreshMs: number;
  setRefreshMs: (ms: number) => void;
  events: ReportEvent[];
  allEvents: ReportEvent[];
  source: SourceFilter;
  setSource: (source: SourceFilter) => void;
  truncated: boolean;
  loading: boolean;
  error: string | null;
  lastUpdated: number | null;
  refresh: () => void;
}

export const LogsContext = createContext<LogsContextValue | null>(null);

export function useLogs(): LogsContextValue {
  const context = useContext(LogsContext);
  if (!context) throw new Error("useLogs must be used within <LogsProvider>");
  return context;
}
