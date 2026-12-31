import { SourceBadge } from "@/components/source-badge";
import { useMemo, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { TableRow, TableHead } from "@/components/ui/table";
import { VirtualTable } from "@/components/virtual-table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { StatCard } from "@/components/stat-card";
import { PageSkeleton } from "@/components/page-skeleton";
import { ScreenRecordCard } from "@/components/screen-record-card";
import { Bug, CircleAlert, Layers, MonitorSmartphone } from "lucide-react";
import { useLogs } from "@/lib/use-logs";
import { cn } from "@/lib/utils";
import {
  formatClock,
  formatDateTime,
  isErrorEvent,
  shortUrl,
} from "@/lib/stats";
import type { ReportEvent, ResolvedFrame } from "@/lib/log-types";
import { z } from "zod";

const TYPE_TABS = [
  { value: "all", label: "All" },
  { value: "Error", label: "Runtime Errors" },
  { value: "Event unhandledrejection", label: "Promise Rejections" },
  { value: "React", label: "React Crashes" },
  { value: "Vue", label: "Vue" },
  { value: "OtherFrameworks", label: "Other frameworks" },
  { value: "Resource", label: "Resource Loading" },
  { value: "WhiteScreen", label: "White Screen" },
] as const;

function eventKey(event: ReportEvent, index: number): string {
  return JSON.stringify([
    event.projectId,
    event.id || `${event.timestamp}-${index}`,
  ]);
}

const stackExtraSchema = z.object({ stack: z.string() });

function stackOf(event: ReportEvent): string | null {
  const payload = event.payload;
  if (!payload) return null;
  if (typeof payload.stack === "string") return payload.stack;
  if (typeof payload.extra === "string") return payload.extra;
  const extra = stackExtraSchema.safeParse(payload.extra);
  if (extra.success) return extra.data.stack;
  return null;
}

function FrameSnippet({ frame }: { frame: ResolvedFrame }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border bg-muted/30 p-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge variant={frame.resolved ? "secondary" : "outline"}>
          {frame.resolved ? "Resolved" : "Unresolved"}
        </Badge>
        {frame.func ? (
          <code className="font-mono text-foreground">{frame.func}</code>
        ) : null}
        <span className="truncate font-mono text-muted-foreground">
          {frame.resolved
            ? `${frame.source}:${frame.originalLine}:${frame.originalColumn ?? 0}`
            : `${shortUrl(frame.url, 48)}:${frame.line}:${frame.column}`}
        </span>
      </div>
      {frame.snippet ? (
        <pre className="max-h-44 overflow-auto rounded bg-background p-2 font-mono text-xs leading-5">
          {frame.snippet.map((line) => (
            <div
              key={line.line}
              className={cn(
                "flex gap-3 whitespace-pre",
                line.highlight && "bg-destructive/15 text-destructive",
              )}
            >
              <span className="w-8 shrink-0 text-right text-muted-foreground select-none">
                {line.line}
              </span>
              <span>{line.code || " "}</span>
            </div>
          ))}
        </pre>
      ) : null}
    </div>
  );
}

function ErrorDetail({ event }: { event: ReportEvent }) {
  const stack = stackOf(event);
  const frames = event.sourcemap?.frames ?? [];
  const breadcrumbs = (event.breadcrumbs ?? []).slice(-20);
  const device = event.deviceInfo;
  const runtime = event.runtime;
  const payload = event.payload;

  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <SourceBadge event={event} />
        <Badge variant="destructive">{event.type}</Badge>
        <Badge variant="outline">{event.name}</Badge>
        {payload?.batchErrorLength ? (
          <Badge variant="secondary">Batch x{payload.batchErrorLength}</Badge>
        ) : null}
        <span className="text-xs text-muted-foreground tabular-nums">
          {formatDateTime(event.timestamp)}
        </span>
      </div>

      <p className="font-medium break-all">{event.message || "(No message)"}</p>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="truncate" title={event.url}>
          Page: {shortUrl(event.url, 40)}
        </span>
        {typeof payload?.line === "number" ? (
          <span>
            Position: {payload.line}:{payload.column}
          </span>
        ) : null}
        {payload?.src || payload?.href ? (
          <span
            className="col-span-2 truncate"
            title={payload.src || payload.href}
          >
            Resource: {shortUrl(payload.src || payload.href, 60)}
          </span>
        ) : null}
        {runtime && (
          <span className="truncate">
            Runtime: Node.js {runtime.version} ({runtime.platform}{" "}
            {runtime.arch})
          </span>
        )}
        <span className="truncate">Session: {event.sessionId ?? "-"}</span>
        <span className="truncate">Device: {event.deviceId ?? "-"}</span>
        {event.traceId ? (
          <span className="col-span-2 truncate font-mono" title={event.traceId}>
            Trace: {event.traceId}
          </span>
        ) : null}
        {typeof payload?.spanId === "string" ? (
          <span
            className="col-span-2 truncate font-mono"
            title={payload.spanId}
          >
            Span: {payload.spanId}
          </span>
        ) : null}
      </div>

      {frames.length > 0 ? (
        <>
          <Separator />
          <p className="text-xs font-medium text-muted-foreground">
            Sourcemap-resolved stack trace ({frames.length} frames)
          </p>
          <div className="flex max-h-96 flex-col gap-2 overflow-auto">
            {frames.map((frame, index) => (
              <FrameSnippet key={index} frame={frame} />
            ))}
          </div>
        </>
      ) : stack ? (
        <>
          <Separator />
          <p className="text-xs font-medium text-muted-foreground">
            Raw Stack Trace
          </p>
          <pre className="max-h-72 overflow-auto rounded-md border bg-muted/30 p-2 font-mono text-xs leading-5 whitespace-pre-wrap">
            {stack}
          </pre>
        </>
      ) : null}

      {breadcrumbs.length > 0 ? (
        <>
          <Separator />
          <p className="text-xs font-medium text-muted-foreground">
            Breadcrumb Trail (last {breadcrumbs.length} actions before the
            error)
          </p>
          <div className="flex max-h-56 flex-col gap-1 overflow-auto">
            {breadcrumbs.map((item, index) => (
              <div
                key={`${item.timestamp}-${index}`}
                className="flex items-center gap-2 text-xs"
              >
                <span className="w-14 shrink-0 text-muted-foreground tabular-nums">
                  {formatClock(item.timestamp)}
                </span>
                <Badge
                  variant={item.status === "Error" ? "destructive" : "outline"}
                >
                  {item.userAction || item.type}
                </Badge>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {item.message || item.name}
                </span>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {device ? (
        <>
          <Separator />
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>
              Browser: {device.browserName} {device.browserVersion}
            </span>
            <span>
              OS: {device.osName} {device.osVersion}
            </span>
            <span>Resolution: {device.screenResolution}</span>
            <span>Language: {device.language}</span>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function ErrorsPage() {
  const { events, loading } = useLogs();
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const errors = useMemo(() => events.filter(isErrorEvent).reverse(), [events]);
  const filtered = useMemo(
    () =>
      typeFilter === "all"
        ? errors
        : errors.filter((event) => event.type === typeFilter),
    [errors, typeFilter],
  );

  const batchCount = useMemo(
    () => errors.filter((event) => event.payload?.batchErrorLength).length,
    [errors],
  );
  const reactCount = useMemo(
    () => errors.filter((event) => event.type === "React").length,
    [errors],
  );
  const affectedSessions = useMemo(() => {
    const set = new Set<string>();
    for (const event of errors) {
      if (event.sessionId) set.add(event.sessionId);
    }
    return set.size;
  }, [errors]);

  const selected =
    filtered.find((event, index) => eventKey(event, index) === selectedKey) ??
    filtered[0];

  if (loading) return <PageSkeleton />;

  if (errors.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No Errors Reported</EmptyTitle>
          <EmptyDescription>
            No errors match the selected file and source. Check the filters or
            send an error from your application.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Total Errors" value={errors.length} icon={Bug} />
        <StatCard
          label="React Render Crashes"
          value={reactCount}
          icon={CircleAlert}
        />
        <StatCard label="Batched Errors" value={batchCount} icon={Layers} />
        <StatCard
          label="Affected Sessions"
          value={affectedSessions}
          icon={MonitorSmartphone}
        />
      </div>

      <Tabs
        value={typeFilter}
        onValueChange={(value) => {
          setTypeFilter(String(value));
          setSelectedKey(null);
        }}
      >
        <TabsList
          aria-label="Error type"
          className="max-w-full justify-start overflow-x-auto group-data-horizontal/tabs:h-11"
        >
          {TYPE_TABS.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <Card className="flex max-h-[70dvh] flex-col overflow-hidden xl:col-span-3 xl:h-145">
          <CardHeader>
            <CardTitle>Error List</CardTitle>
            <CardDescription>
              Click a row to view stack trace and sourcemap resolution details
            </CardDescription>
          </CardHeader>
          <CardContent className="min-h-0 flex-1 overflow-auto">
            <VirtualTable
              items={filtered}
              estimateRowHeight={41}
              maxHeight={480}
              header={
                <TableRow>
                  <TableHead className="w-28">Time</TableHead>
                  <TableHead className="w-32">Type</TableHead>
                  <TableHead>Message</TableHead>
                </TableRow>
              }
              renderRow={(event, index) => {
                const key = eventKey(event, index);
                return (
                  <TableRow
                    key={key}
                    className={cn(
                      "cursor-pointer",
                      selected === event && "bg-muted/60",
                    )}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedKey(key);
                      }
                    }}
                    onClick={() => setSelectedKey(key)}
                  >
                    <td className="p-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                      {formatDateTime(event.timestamp)}
                    </td>
                    <td className="p-2 align-middle whitespace-nowrap">
                      <SourceBadge event={event} />{" "}
                      <Badge variant="destructive">{event.type}</Badge>
                    </td>
                    <td className="max-w-0 p-2 align-middle whitespace-nowrap">
                      <span className="block truncate" title={event.message}>
                        {event.payload?.batchErrorLength ? (
                          <Badge variant="secondary" className="mr-1">
                            ×{event.payload.batchErrorLength}
                          </Badge>
                        ) : null}
                        {event.message || event.name}
                      </span>
                    </td>
                  </TableRow>
                );
              }}
            />
          </CardContent>
        </Card>

        <Card className="flex max-h-[70dvh] flex-col overflow-hidden xl:col-span-2 xl:h-145">
          <CardHeader>
            <CardTitle>Error Details</CardTitle>
          </CardHeader>
          <CardContent className="min-h-0 flex-1 overflow-y-auto">
            {selected ? (
              <ErrorDetail event={selected} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Select an error from the list to view details
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <ScreenRecordCard events={events} />
    </div>
  );
}
