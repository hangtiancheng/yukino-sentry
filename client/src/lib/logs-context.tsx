import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { z } from "zod";
import {
  eventSource,
  eventsResponseSchema,
  logFilesSchema,
  type EventsResponse,
  type LogFileInfo,
  type ReportEvent,
} from "./log-types";
import {
  LogsContext,
  type LogsContextValue,
  type SourceFilter,
} from "./use-logs";

async function fetchJson<T>(
  url: string,
  schema: z.ZodType<T>,
  signal: AbortSignal,
): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return schema.parse(await res.json());
}

async function fetchEvents(
  url: string,
  etag: string | null,
  signal: AbortSignal,
): Promise<{ etag: string | null; response: EventsResponse | null }> {
  const res = await fetch(url, {
    signal,
    headers: etag ? { "If-None-Match": etag } : undefined,
  });
  if (res.status === 304) return { etag, response: null };
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return {
    etag: res.headers.get("etag"),
    response: eventsResponseSchema.parse(await res.json()),
  };
}

export function LogsProvider({ children }: { children: ReactNode }) {
  const [files, setFiles] = useState<LogFileInfo[]>([]);
  const [selectedFile, setSelectedFile] = useState("all");
  const [refreshMs, setRefreshMs] = useState(5000);
  const [allEvents, setEvents] = useState<ReportEvent[]>([]);
  const [source, setSource] = useState<SourceFilter>("all");
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  const etagsRef = useRef(new Map<string, string>());

  const refresh = useCallback(() => setTick((current) => current + 1), []);

  useEffect(() => {
    const controller = new AbortController();

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      const request = new AbortController();
      const signal = AbortSignal.any([controller.signal, request.signal]);
      const deadline = setTimeout(() => request.abort(), 30000);
      try {
        const [fileList, eventsResult] = await Promise.all([
          fetchJson("/api/logs/files", logFilesSchema, signal),
          fetchEvents(
            `/api/logs/events?file=${encodeURIComponent(selectedFile)}`,
            etagsRef.current.get(selectedFile) ?? null,
            signal,
          ),
        ]);
        if (cancelled) return;
        setFiles(fileList);
        if (eventsResult.response !== null) {
          if (eventsResult.etag) {
            etagsRef.current.set(selectedFile, eventsResult.etag);
          } else {
            etagsRef.current.delete(selectedFile);
          }
          setEvents(eventsResult.response.events);
          setTruncated(eventsResult.response.truncated);
        }
        setError(null);
        setLastUpdated(Date.now());
      } catch (cause) {
        if (cancelled || controller.signal.aborted) return;
        setError(
          request.signal.aborted
            ? "Collector request timed out"
            : cause instanceof Error
              ? cause.message
              : String(cause),
        );
      } finally {
        clearTimeout(deadline);
        request.abort();
        if (!cancelled) {
          setLoading(false);
          if (refreshMs > 0) timer = setTimeout(load, refreshMs);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [selectedFile, tick, refreshMs]);

  const events = useMemo(
    () =>
      source === "all"
        ? allEvents
        : allEvents.filter((event) => eventSource(event) === source),
    [allEvents, source],
  );

  const value = useMemo<LogsContextValue>(
    () => ({
      files,
      selectedFile,
      setSelectedFile: (file) => {
        if (file === selectedFile) return;
        setEvents([]);
        setError(null);
        setTruncated(false);
        setLastUpdated(null);
        setSelectedFile(file);
        setLoading(true);
        etagsRef.current.delete(file);
      },
      setSource,
      refreshMs,
      setRefreshMs,
      events,
      allEvents,
      source,
      truncated,
      loading,
      error,
      lastUpdated,
      refresh,
    }),
    [
      files,
      selectedFile,
      refreshMs,
      events,
      allEvents,
      source,
      truncated,
      loading,
      error,
      lastUpdated,
      refresh,
    ],
  );

  return <LogsContext.Provider value={value}>{children}</LogsContext.Provider>;
}
