import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { Copy, ExternalLink, FolderOpen, ImageIcon, RotateCcw, Trash2 } from "lucide-react";
import { convertFileSrc } from "@tauri-apps/api/core";

import type { DownloadListItem, DownloadTaskStatus } from "@/application/downloads/downloads.types";

type DownloadTaskCardProps = {
  canUseNativeShell: boolean;
  download: DownloadListItem;
  onCopyPath: (download: DownloadListItem) => void;
  onDelete: (download: DownloadListItem) => void;
  onPrimaryAction: (download: DownloadListItem) => void;
  pendingAction: "copy" | "delete" | "primary" | null;
};

const statusTextClasses: Record<DownloadTaskStatus, string> = {
  queued: "text-muted-foreground",
  running: "text-primary",
  succeeded: "text-success",
  failed: "text-destructive",
  skipped_existing: "text-warning",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const formatter = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: value >= 10 ? 0 : 1,
  });

  return `${formatter.format(value)} ${units[unitIndex]}`;
}

function formatStatus(status: DownloadTaskStatus): string {
  switch (status) {
    case "queued":
      return "Queued";
    case "running":
      return "Downloading";
    case "succeeded":
      return "Completed";
    case "failed":
      return "Failed";
    case "skipped_existing":
      return "Skipped";
  }
}

function getProgressLabel(download: DownloadListItem): string {
  if (download.downloadedBytes > 0 && download.totalBytes) {
    return `${formatBytes(download.downloadedBytes)} / ${formatBytes(download.totalBytes)}`;
  }

  if (download.downloadedBytes > 0) {
    return `${formatBytes(download.downloadedBytes)} downloaded`;
  }

  switch (download.status) {
    case "queued":
      return "Waiting to start";
    case "running":
      return "Connecting";
    case "succeeded":
    case "skipped_existing":
      return "Saved to disk";
    case "failed":
      return "Failed before transfer";
  }
}

function getProgressPercent(download: DownloadListItem): number | null {
  if (download.totalBytes && download.totalBytes > 0) {
    return Math.min(100, Math.round((download.downloadedBytes / download.totalBytes) * 100));
  }

  if (download.status === "succeeded" || download.status === "skipped_existing") {
    return 100;
  }

  return null;
}

function getTaskDetailLabel(download: DownloadListItem): string {
  switch (download.status) {
    case "queued":
      return "Waiting";
    case "running":
      return download.downloadedBytes > 0 ? "Byte progress" : "Connecting";
    case "succeeded":
      if (download.createdAt) return "已交给浏览器保存";
      return download.absolutePath ? "Ready to open" : "Path unavailable";
    case "skipped_existing":
      return download.absolutePath ? "Already saved" : "Path unavailable";
    case "failed":
      return download.sourceUrl ? "Retry available" : "Retry URL unavailable";
  }
}

function getProgressBarClass(status: DownloadTaskStatus): string {
  switch (status) {
    case "failed":
      return "bg-destructive";
    case "succeeded":
    case "skipped_existing":
      return "bg-success";
    case "queued":
      return "bg-muted-foreground";
    case "running":
      return "bg-primary";
  }
}

function getPrimaryActionMeta(download: DownloadListItem): {
  icon: ReactNode;
  label: string;
} {
  switch (download.status) {
    case "queued":
    case "running":
      return {
        icon: <FolderOpen className="h-4 w-4" />,
        label: download.absolutePath
          ? `Open folder for task ${download.id}`
          : `Open folder unavailable for task ${download.id}`,
      };
    case "succeeded":
    case "skipped_existing":
      return {
        icon: <ExternalLink className="h-4 w-4" />,
        label: download.absolutePath
          ? `Open file for task ${download.id}`
          : `Open file unavailable for task ${download.id}`,
      };
    case "failed":
      return {
        icon: <RotateCcw className="h-4 w-4" />,
        label: download.sourceUrl ? `Retry task ${download.id}` : `Retry unavailable for task ${download.id}`,
      };
  }
}

function isPrimaryActionDisabled(download: DownloadListItem, canUseNativeShell: boolean): boolean {
  if (download.status === "failed") {
    return !download.sourceUrl;
  }

  return !canUseNativeShell || !download.absolutePath;
}

function getCopyActionLabel(download: DownloadListItem): string {
  return download.absolutePath
    ? `Copy path for task ${download.id}`
    : `Copy path unavailable for task ${download.id}`;
}

function getPreviewSrc(download: DownloadListItem): string | null {
  if (download.metadata) return download.metadata.thumbnailUrl;
  if (!download.absolutePath || (download.status !== "succeeded" && download.status !== "skipped_existing")) {
    return null;
  }

  try {
    return convertFileSrc(download.absolutePath);
  } catch {
    return null;
  }
}

export function DownloadTaskCard({
  canUseNativeShell,
  download,
  onCopyPath,
  onDelete,
  onPrimaryAction,
  pendingAction,
}: DownloadTaskCardProps) {
  const progressLabel = getProgressLabel(download);
  const progressPercent = getProgressPercent(download);
  const primaryAction = getPrimaryActionMeta(download);
  const primaryActionDisabled =
    pendingAction === "primary" || isPrimaryActionDisabled(download, canUseNativeShell);
  const copyActionDisabled = pendingAction === "copy" || !download.absolutePath;
  const previewSrc = useMemo(() => getPreviewSrc(download), [download]);
  const [hasPreviewError, setHasPreviewError] = useState(false);
  const isDeleteDisabled =
    pendingAction === "delete" || download.status === "queued" || download.status === "running";

  useEffect(() => {
    setHasPreviewError(false);
  }, [previewSrc]);

  return (
    <article className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-4 border-b py-4 sm:grid-cols-[96px_minmax(0,1fr)_auto]">
      <div className="wh-thumbnail">
        {previewSrc && !hasPreviewError ? (
          <img
            alt={`Downloaded wallpaper ${download.wallpaperId}`}
            className="size-full object-cover"
            loading="lazy"
            onError={() => setHasPreviewError(true)}
            src={previewSrc}
          />
        ) : (
          <>
            <ImageIcon className="size-4" />
            <span className="sr-only">Preview unavailable for {download.fileName}</span>
          </>
        )}
      </div>
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="truncate font-medium" title={download.fileName}>
            {download.fileName}
          </h2>
          <span className={statusTextClasses[download.status]}>{formatStatus(download.status)}</span>
        </div>
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          <span>#{download.wallpaperId}</span>
          {download.metadata && <span>{download.metadata.resolution} · {formatBytes(download.metadata.totalBytes)}</span>}
          {download.createdAt && <time dateTime={download.createdAt}>{new Date(download.createdAt).toLocaleString()}</time>}
          <span className="truncate" title={download.absolutePath ?? download.relativeFilePath}>
            {download.relativeFilePath}
          </span>
        </div>
        {download.failureReason && (
          <p className="wrap-anywhere text-xs text-destructive">{download.failureReason}</p>
        )}
        <div
          className="wh-track"
          role="progressbar"
          aria-label={download.fileName}
          aria-valuenow={progressPercent ?? undefined}
        >
          <div
            className={getProgressBarClass(download.status)}
            style={{ transform: `scaleX(${(progressPercent ?? 0) / 100})` }}
          />
        </div>
        <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          <span>{progressLabel}</span>
          <span>{getTaskDetailLabel(download)}</span>
          {progressPercent !== null && <span className="ml-auto">{progressPercent}%</span>}
        </div>
      </div>
      <div className="col-span-2 flex justify-end gap-2 sm:col-span-1">
        {download.createdAt && download.sourceUrl && (
          <a href={download.sourceUrl} target="_blank" rel="noreferrer" className="wh-chip">
            <ExternalLink />打开原图
          </a>
        )}
        {(!download.createdAt || download.status === "failed") && <button
          title={primaryAction.label}
          aria-label={primaryAction.label}
          className="wh-icon-button h-8 w-8"
          disabled={primaryActionDisabled}
          onClick={() => onPrimaryAction(download)}
          type="button"
        >
          {primaryAction.icon}
        </button>}
        {!download.createdAt && <button
          title={getCopyActionLabel(download)}
          aria-label={getCopyActionLabel(download)}
          className="wh-icon-button h-8 w-8"
          disabled={copyActionDisabled}
          onClick={() => onCopyPath(download)}
          type="button"
        >
          <Copy className="h-4 w-4" />
        </button>}
        <button
          title="Delete task"
          aria-label={`Delete task ${download.id}`}
          className="wh-icon-button h-8 w-8"
          disabled={isDeleteDisabled}
          onClick={() => onDelete(download)}
          type="button"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </article>
  );
}
