import { eventSource, type ReportEvent } from "@/lib/log-types";

export function SourceBadge({ event }: { event: ReportEvent }) {
  const source = eventSource(event);
  return (
    <span className={`source-badge source-${source}`}>
      {source === "node" ? "Node.js" : "Browser"}
    </span>
  );
}
