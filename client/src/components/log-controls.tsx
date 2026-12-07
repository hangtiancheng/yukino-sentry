import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { REFRESH_CHOICES, useLogs, type SourceFilter } from "@/lib/use-logs";
import { formatClock } from "@/lib/stats";

const sources: { value: SourceFilter; label: string }[] = [
  { value: "all", label: "All sources" },
  { value: "browser", label: "Browser" },
  { value: "node", label: "Node.js" },
];

export function LogControls() {
  const {
    files,
    selectedFile,
    setSelectedFile,
    refreshMs,
    setRefreshMs,
    source,
    setSource,
    lastUpdated,
    refresh,
  } = useLogs();
  const fileItems = [
    { value: "all", label: "All log files" },
    ...files.map((file) => ({ value: file.name, label: file.name })),
  ];
  const refreshItems = REFRESH_CHOICES.map((choice) => ({ ...choice }));

  return (
    <div className="log-toolbar">
      <div className="source-filter" role="group" aria-label="Event source">
        {sources.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={source === item.value}
            onClick={() => setSource(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="log-toolbar-fields">
        {lastUpdated && (
          <span className="log-update-time">
            Updated {formatClock(lastUpdated)}
          </span>
        )}
        <Select
          items={fileItems}
          value={selectedFile}
          onValueChange={(value) => {
            if (typeof value === "string" && value !== selectedFile)
              setSelectedFile(value);
          }}
        >
          <SelectTrigger
            size="sm"
            aria-label="Log file"
            className="max-w-43 min-w-0 flex-1 sm:flex-none"
          >
            <SelectValue className="truncate" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {fileItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select
          items={refreshItems}
          value={String(refreshMs)}
          onValueChange={(value) => {
            if (typeof value === "string") setRefreshMs(Number(value));
          }}
        >
          <SelectTrigger size="sm" aria-label="Refresh interval">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {refreshItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Refresh now"
          onClick={refresh}
          yukino-sentry-ev="refresh-logs"
          yukino-sentry-msg="Manual log refresh"
        >
          <RefreshCw />
        </Button>
      </div>
    </div>
  );
}
