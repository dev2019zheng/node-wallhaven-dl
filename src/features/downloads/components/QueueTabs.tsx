import type { DownloadQueueFilter, DownloadsSummary } from "@/application/downloads/downloads-service";

type QueueTabConfig = {
  filter: DownloadQueueFilter;
  label: string;
  count: (summary: DownloadsSummary) => number;
};

const queueTabs: QueueTabConfig[] = [
  {
    filter: "all",
    label: "All",
    count: (summary) => summary.totalCount,
  },
  {
    filter: "running",
    label: "Downloading",
    count: (summary) => summary.runningCount,
  },
  {
    filter: "queued",
    label: "Queued",
    count: (summary) => summary.queuedCount,
  },
  {
    filter: "completed",
    label: "Completed",
    count: (summary) => summary.completedCount,
  },
  {
    filter: "failed",
    label: "Failed",
    count: (summary) => summary.failedCount,
  },
];

type QueueTabsProps = {
  activeFilter: DownloadQueueFilter;
  summary: DownloadsSummary;
  onChange: (filter: DownloadQueueFilter) => void;
};

export function QueueTabs({ activeFilter, summary, onChange }: QueueTabsProps) {
  return (
    <div aria-label="Download queue filters" className="flex flex-wrap gap-1 border-b pb-3" role="tablist">
      {queueTabs.map((tab) => {
        const isActive = tab.filter === activeFilter;

        return (
          <button
            aria-controls="download-tasks"
            id={`queue-${tab.filter}`}
            aria-selected={isActive}
            className="wh-chip"
            tabIndex={isActive ? 0 : -1}
            onKeyDown={(event) => {
              const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (!step) return;
              event.preventDefault();
              const index = (queueTabs.indexOf(tab) + step + queueTabs.length) % queueTabs.length;
              onChange(queueTabs[index].filter);
              event.currentTarget.parentElement?.querySelectorAll("button")[index].focus();
            }}
            key={tab.filter}
            onClick={() => {
              onChange(tab.filter);
            }}
            role="tab"
            type="button"
          >
            <span>{tab.label}</span>
            <span className="text-xs text-muted-foreground">{tab.count(summary)}</span>
          </button>
        );
      })}
    </div>
  );
}
