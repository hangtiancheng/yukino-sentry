import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  ArrowUpRight,
  Bug,
  Eye,
  Globe,
  Monitor,
  Server,
  Users,
} from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { ProbeControls } from "@/components/probe-controls";
import { SourceBadge } from "@/components/source-badge";
import { StatCard } from "@/components/stat-card";
import { useExposure } from "@/lib/exposure";
import { eventSource, type ReportEvent } from "@/lib/log-types";
import {
  buildTimeline,
  countByCategory,
  formatDateTime,
  isErrorEvent,
  isFailedHttp,
  isHttpEvent,
  isPageViewEvent,
  uniqueCount,
  type EventCategory,
} from "@/lib/stats";
import { useLogs } from "@/lib/use-logs";

const timelineConfig = {
  error: { label: "Errors", color: "var(--chart-1)" },
  http: { label: "Network", color: "var(--chart-2)" },
  performance: { label: "Performance", color: "var(--chart-3)" },
  pv: { label: "Page views", color: "var(--chart-4)" },
  record: { label: "Recordings", color: "var(--signal)" },
  other: { label: "Other", color: "var(--muted-foreground)" },
  behavior: { label: "Behavior", color: "var(--chart-5)" },
} satisfies ChartConfig;
const timelineKeys = [
  "error",
  "http",
  "performance",
  "pv",
  "behavior",
  "record",
  "other",
] as const;
const categoryColors: Record<EventCategory, string> = {
  error: "var(--chart-1)",
  http: "var(--chart-2)",
  performance: "var(--chart-3)",
  pv: "var(--chart-4)",
  behavior: "var(--chart-5)",
  record: "var(--signal)",
  other: "var(--muted-foreground)",
};
const numberFormat = new Intl.NumberFormat();

function getIngestSignal(events: ReportEvent[]) {
  const windowSize = 24;
  const latest = Math.floor((events.at(-1)?.timestamp ?? Date.now()) / 60_000);
  const histogram = Array.from({ length: windowSize }, () => ({
    browser: 0,
    node: 0,
  }));
  let browser = 0;
  let node = 0;
  for (const event of events) {
    const source = eventSource(event);
    if (source === "node") node++;
    else browser++;
    const index =
      Math.floor(event.timestamp / 60_000) - latest + windowSize - 1;
    const bin = histogram[index];
    if (bin) bin[source]++;
  }
  const peak = Math.max(1, ...histogram.map((bin) => bin.browser + bin.node));
  return { browser, node, histogram, peak };
}

function OverviewHero({ events }: { events: ReportEvent[] }) {
  const signal = useMemo(() => getIngestSignal(events), [events]);
  return (
    <section className="signal-hero" aria-labelledby="overview-title">
      <div className="signal-copy">
        <div className="signal-mark" aria-hidden="true">
          <Activity size={23} />
        </div>
        <h1 id="overview-title">Monitoring overview</h1>
        <p>
          Follow errors, performance, and analytics from the browser and Node.js
          in one place.
        </p>
      </div>
      <div className="signal-pane">
        <div className="signal-heading">
          <span>Ingest activity</span>
          <span>24 one-minute buckets</span>
        </div>
        <div className="signal-bars" aria-hidden="true">
          {signal.histogram.map((bin, index) => (
            <div key={index}>
              <i
                className="signal-node"
                style={{ height: `${(bin.node / signal.peak) * 100}%` }}
              />
              <i
                className="signal-browser"
                style={{ height: `${(bin.browser / signal.peak) * 100}%` }}
              />
            </div>
          ))}
        </div>
        <div className="signal-summary">
          <span>
            <Monitor size={15} /> Browser{" "}
            <strong>{numberFormat.format(signal.browser)}</strong>
          </span>
          <span>
            <Server size={15} /> Node.js{" "}
            <strong>{numberFormat.format(signal.node)}</strong>
          </span>
        </div>
      </div>
    </section>
  );
}

export default function OverviewPage() {
  const { events, allEvents, loading, error, refresh } = useLogs();
  const timeline = useMemo(() => buildTimeline(events), [events]);
  const categories = useMemo(
    () =>
      countByCategory(events).map((item) => ({
        ...item,
        fill: categoryColors[item.key],
      })),
    [events],
  );
  const stats = useMemo(
    () => ({
      errors: events.filter(isErrorEvent).length,
      requests: events.filter(isHttpEvent).length,
      failed: events.filter(isFailedHttp).length,
      views: events.filter(isPageViewEvent).length,
      sessions: uniqueCount(events, (event) => event.sessionId),
    }),
    [events],
  );
  const latest = useMemo(() => events.slice(-7).reverse(), [events]);
  const trendRef = useExposure({ card: "ingest-trend", page: "/" });
  const eventRef = useExposure({ card: "recent-events", page: "/" });

  return (
    <div className="overview-stack">
      <OverviewHero events={allEvents} />
      <div className="overview-metrics" aria-busy={loading}>
        <StatCard
          label="Total events"
          value={loading ? "…" : numberFormat.format(events.length)}
          icon={Activity}
        />
        <StatCard
          label="Errors"
          value={numberFormat.format(stats.errors)}
          icon={Bug}
          accent="error"
        />
        <StatCard
          label="HTTP requests"
          value={numberFormat.format(stats.requests)}
          icon={Globe}
          hint={`${stats.failed} failed`}
        />
        <StatCard
          label="Page views"
          value={numberFormat.format(stats.views)}
          icon={Eye}
          accent="cyan"
        />
        <StatCard
          label="Sessions"
          value={numberFormat.format(stats.sessions)}
          icon={Users}
        />
      </div>

      {__SENTRY_DEMO__ && <ProbeControls refresh={refresh} />}

      <div className="overview-charts">
        <Card ref={trendRef} className="min-w-0">
          <CardHeader>
            <CardTitle>Event volume</CardTitle>
            <CardDescription>
              Events by category and capture time
            </CardDescription>
          </CardHeader>
          <CardContent>
            {timeline.length ? (
              <ChartContainer config={timelineConfig} className="h-66 w-full">
                <AreaChart
                  data={timeline}
                  margin={{ left: -20, right: 12, top: 10 }}
                >
                  <CartesianGrid vertical={false} strokeDasharray="4 5" />
                  <XAxis
                    dataKey="time"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={9}
                    minTickGap={24}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    tickMargin={8}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  {timelineKeys.map((key) => (
                    <Area
                      key={key}
                      dataKey={key}
                      type="monotone"
                      stackId="events"
                      stroke={`var(--color-${key})`}
                      fill={`var(--color-${key})`}
                      strokeWidth={2}
                      fillOpacity={0.16}
                      isAnimationActive={false}
                    />
                  ))}
                  <ChartLegend
                    content={
                      <ChartLegendContent className="flex-wrap gap-x-3 gap-y-1" />
                    }
                  />
                </AreaChart>
              </ChartContainer>
            ) : (
              <div className="chart-empty">
                <Activity size={25} />
                <strong>
                  {loading
                    ? "Loading telemetry"
                    : error
                      ? "Collector unavailable"
                      : "Waiting for telemetry"}
                </strong>
                <span>
                  {error
                    ? "Check the collector connection and refresh."
                    : "Events will appear here after the collector receives them."}
                </span>
              </div>
            )}
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Event mix</CardTitle>
            <CardDescription>
              Distribution for the selected source
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="mix-chart">
              {categories.length > 0 ? (
                <ChartContainer config={timelineConfig} className="h-42 w-full">
                  <PieChart>
                    <ChartTooltip
                      content={
                        <ChartTooltipContent nameKey="label" hideLabel />
                      }
                    />
                    <Pie
                      data={categories}
                      dataKey="count"
                      nameKey="label"
                      innerRadius={53}
                      outerRadius={74}
                      stroke="var(--card)"
                      strokeWidth={3}
                      paddingAngle={2}
                      isAnimationActive={false}
                    />
                  </PieChart>
                </ChartContainer>
              ) : (
                <div className="mix-empty" />
              )}
              <div className="mix-total">
                <strong>{numberFormat.format(events.length)}</strong>
                <span>events</span>
              </div>
            </div>
            <ul className="mix-legend">
              {categories.map((category) => (
                <li key={category.key}>
                  <i style={{ background: category.fill }} />
                  <span>{category.label}</span>
                  <strong>{category.count}</strong>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card ref={eventRef}>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>Recent events</CardTitle>
              <CardDescription>
                The latest signals written to the collector
              </CardDescription>
            </div>
            <Link className="table-link" to="/errors">
              Inspect errors <ArrowUpRight size={15} />
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          {latest.length === 0 ? (
            <div className="recent-empty">
              No events match the current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="recent-table">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Source</th>
                    <th>Type</th>
                    <th>Captured</th>
                  </tr>
                </thead>
                <tbody>
                  {latest.map((event) => (
                    <tr key={JSON.stringify([event.projectId, event.id])}>
                      <td>
                        <span title={event.message || event.name}>
                          {event.message || event.name}
                        </span>
                        <small>{event.projectId}</small>
                        <small className="recent-mobile-meta">
                          {event.type} · {formatDateTime(event.timestamp)}
                        </small>
                      </td>
                      <td>
                        <SourceBadge event={event} />
                      </td>
                      <td>
                        <span
                          className={
                            event.status === "Error" ? "event-error" : undefined
                          }
                        >
                          {event.type}
                        </span>
                      </td>
                      <td>{formatDateTime(event.timestamp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
