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

const allFilesLabel = "All log files";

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
    { value: "all", label: allFilesLabel },
    ...files.map((file) => ({ value: file.name, label: file.name })),
  ];
  const selectedName = selectedFile.slice(selectedFile.lastIndexOf("/") + 1);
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
      <div className="log-toolbar-fields max-[760px]:w-full max-sm:*:min-h-10">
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
            title={selectedFile === "all" ? undefined : selectedFile}
            className="w-48 max-w-48 min-w-0 flex-1 max-[430px]:w-full max-[430px]:max-w-full max-[430px]:basis-full min-[761px]:flex-none"
          >
            <SelectValue className="min-w-0">
              {selectedFile === "all" ? (
                <span className="truncate">{allFilesLabel}</span>
              ) : (
                <>
                  <span className="sr-only">{selectedFile}</span>
                  <span
                    aria-hidden="true"
                    className="flex min-w-0 font-mono text-xs"
                  >
                    <span className="truncate">
                      {selectedName.slice(0, -10)}
                    </span>
                    <span className="shrink-0">{selectedName.slice(-10)}</span>
                  </span>
                </>
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent
            align="end"
            alignItemWithTrigger={false}
            className="w-md max-w-[min(var(--available-width),calc(100dvw-1.5rem))] min-w-0"
          >
            <SelectGroup>
              <SelectItem value="all">{allFilesLabel}</SelectItem>
              {files.map(({ name }) => {
                const separator = name.lastIndexOf("/");
                return (
                  <SelectItem
                    key={name}
                    value={name}
                    label={name}
                    aria-label={name}
                    className="py-1.5"
                  >
                    <span className="min-w-0 wrap-anywhere whitespace-normal">
                      <span className="block font-mono text-xs/5">
                        {name.slice(separator + 1)}
                      </span>
                      {separator >= 0 && (
                        <span className="block text-[11px] text-muted-foreground">
                          {name.slice(0, separator)}
                        </span>
                      )}
                    </span>
                  </SelectItem>
                );
              })}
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
