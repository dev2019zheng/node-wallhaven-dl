import { FolderOpen, Radio, RefreshCcw } from "lucide-react"
import { DownloadProvider, QueueContext } from "./download-provider"
import { useContext, type ContextType, useEffect, useMemo, useState } from "react"

import {
  deleteDownloadTask as deleteDownloadTaskInService,
  filterDownloads,
  listDownloads as listDownloadsInService,
  mergeLoadedDownloads,
  summarizeDownloads,
  type DownloadQueueFilter,
} from "@/application/downloads/downloads-service"
import type { DownloadListItem } from "@/application/downloads/downloads.types"
import { loadDownloadDirectory, loadSettingsPreferences } from "@/application/settings/settings-service"
import { ErrorState } from "@/components/error-state"
import { PageHeading } from "@/components/page-heading"
import { Button } from "@/components/ui/button"
import { useUiShellStore } from "@/features/shell/ui-shell-store"
import { writeClipboardText } from "@/infrastructure/browser/clipboard"
import {
  DESKTOP_RUNTIME_UNAVAILABLE_MESSAGE,
  isNativeShellAvailable,
  openNativePath,
} from "@/infrastructure/tauri/native-shell"

import { DownloadQueue } from "./components/DownloadQueue"
import { QueueTabs } from "./components/QueueTabs"

type PendingTaskAction = "copy" | "delete" | "primary"
function getErrorMessage(error: unknown, fallbackMessage: string): string {
  if (error instanceof Error && error.message) {
    return error.message
  }

  return fallbackMessage
}

function getParentDirectory(path: string): string {
  const normalizedPath = path.replace(/\\/g, "/")
  const lastSeparatorIndex = normalizedPath.lastIndexOf("/")

  if (lastSeparatorIndex <= 0) {
    return path
  }

  return normalizedPath.slice(0, lastSeparatorIndex)
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  }

  const units = ["KB", "MB", "GB", "TB"]
  let value = bytes / 1024
  let unitIndex = 0

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }

  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`
}

function summarizeTransferProgress(
  downloads: DownloadListItem[],
  summary: ReturnType<typeof summarizeDownloads>,
): {
  primary: string
  secondary: string
  progressPercent: number
} {
  const downloadedBytes = downloads.reduce((total, download) => total + download.downloadedBytes, 0)
  const knownTotalBytes = downloads.reduce((total, download) => total + (download.totalBytes ?? 0), 0)
  const progressPercent =
    knownTotalBytes > 0 ? Math.min(100, Math.round((downloadedBytes / knownTotalBytes) * 100)) : 0
  const primary =
    knownTotalBytes > 0
      ? `${formatBytes(downloadedBytes)} / ${formatBytes(knownTotalBytes)}`
      : downloadedBytes > 0
        ? `${formatBytes(downloadedBytes)} received`
        : `${summary.activeCount} active transfers`
  const secondary =
    summary.activeCount > 0
      ? `${summary.runningCount} running · ${summary.queuedCount} queued`
      : summary.totalCount > 0
        ? `${summary.completedCount} complete · ${summary.failedCount} failed`
        : "No transfer activity yet"

  return {
    primary,
    secondary,
    progressPercent,
  }
}

export function DownloadsPage() {
  const queue = useContext(QueueContext)
  return queue ? (
    <QueueWorkspace queue={queue} />
  ) : (
    <DownloadProvider>
      <DownloadsPage />
    </DownloadProvider>
  )
}

function QueueWorkspace({ queue }: { queue: NonNullable<ContextType<typeof QueueContext>> }) {
  const {
    downloads,
    setDownloads,
    summary,
    liveEvents: events,
    warning,
    isLoading,
    setIsLoading,
    loadError,
    setLoadError,
    enqueue,
  } = queue
  const [activeFilter, setActiveFilter] = useState<DownloadQueueFilter>("all")
  const confirmPreference = useUiShellStore((s) => s.confirmFailedTaskRemoval)
  const [confirmBeforeDelete, setConfirmBeforeDelete] = useState(true)
  const [isOpeningFolder, setIsOpeningFolder] = useState(false)
  const [pendingActionByTaskId, setPendingActionByTaskId] = useState<
    Record<string, PendingTaskAction | null>
  >({})
  const enqueueToast = useUiShellStore((state) => state.enqueueToast)
  const setConfirm = useUiShellStore((state) => state.setConfirm)
  const canUseNativeShell = isNativeShellAvailable()

  useEffect(() => {
    let isActive = true
    void loadSettingsPreferences()
      .then((preferences) => {
        if (isActive) {
          setConfirmBeforeDelete(preferences.confirmBeforeDelete)
        }
      })
      .catch(() => {
        // Keep the safe default when preferences are unavailable.
      })

    return () => {
      isActive = false
    }
  }, [])

  const transferProgress = useMemo(
    () =>
      summarizeTransferProgress(
        downloads.filter((task) => task.status === "running" || task.status === "queued"),
        summary,
      ),
    [downloads, summary],
  )
  const filteredDownloads = useMemo(() => filterDownloads(downloads, activeFilter), [activeFilter, downloads])

  const showToast = (title: string, description: string, tone: "error" | "info" | "success" = "success") => {
    enqueueToast({
      id: `downloads-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      title,
      description,
      tone,
    })
  }

  const setPendingTaskAction = (taskId: string, action: PendingTaskAction | null) => {
    setPendingActionByTaskId((currentActions) => {
      if (action === null) {
        const nextActions = { ...currentActions }
        delete nextActions[taskId]
        return nextActions
      }

      return {
        ...currentActions,
        [taskId]: action,
      }
    })
  }

  const handleOpenFolder = async () => {
    if (!canUseNativeShell) {
      showToast("Desktop runtime unavailable", DESKTOP_RUNTIME_UNAVAILABLE_MESSAGE, "info")
      return
    }

    setIsOpeningFolder(true)

    try {
      const downloadDirectory = await loadDownloadDirectory()
      await openNativePath(downloadDirectory.effectiveDirectoryPath)
    } catch (error) {
      showToast(
        "Open folder failed",
        getErrorMessage(error, "Unable to open the download directory."),
        "error",
      )
    } finally {
      setIsOpeningFolder(false)
    }
  }

  const refreshDownloads = async () => {
    setIsLoading(true)
    setLoadError(null)

    try {
      const loadedDownloads = await listDownloadsInService()
      setDownloads((currentDownloads) => mergeLoadedDownloads(currentDownloads, loadedDownloads))
      showToast("Queue refreshed", `${loadedDownloads.length} tasks loaded.`, "info")
    } catch (error) {
      setLoadError(getErrorMessage(error, "Failed to refresh downloads."))
      showToast("Refresh failed", getErrorMessage(error, "Unable to reload download tasks."), "error")
    } finally {
      setIsLoading(false)
    }
  }

  const handlePrimaryAction = async (download: DownloadListItem) => {
    if (download.status !== "failed" && !canUseNativeShell) {
      showToast("Desktop runtime unavailable", DESKTOP_RUNTIME_UNAVAILABLE_MESSAGE, "info")
      return
    }

    setPendingTaskAction(download.id, "primary")

    try {
      if (download.status === "failed") {
        if (!download.sourceUrl) {
          throw new Error("Original download URL is not available for retry.")
        }

        showToast("Retry queued", download.fileName, "info")
        const task = await enqueue({
          wallpaperId: download.wallpaperId,
          imageUrl: download.sourceUrl,
          ...(download.metadata && { metadata: download.metadata }),
          fileName: download.fileName,
          purity: download.purity,
          category: download.category,
        })
        if (task.status === "succeeded") showToast("Download complete", download.fileName)
        if (task.status === "skipped_existing") showToast("Already saved", download.fileName, "info")
        return
      }

      if (!download.absolutePath) {
        throw new Error("Task path is not available yet.")
      }

      if (download.status === "succeeded" || download.status === "skipped_existing") {
        await openNativePath(download.absolutePath)
        return
      }

      await openNativePath(getParentDirectory(download.absolutePath))
    } catch (error) {
      showToast(
        "Task action failed",
        getErrorMessage(error, "Unable to open the selected download."),
        "error",
      )
    } finally {
      setPendingTaskAction(download.id, null)
    }
  }

  const handleCopyPath = async (download: DownloadListItem) => {
    setPendingTaskAction(download.id, "copy")

    try {
      if (!download.absolutePath) {
        throw new Error("Task path is not available yet.")
      }

      await writeClipboardText(download.absolutePath)
      showToast("Path copied", download.absolutePath)
    } catch (error) {
      showToast("Copy failed", getErrorMessage(error, "Clipboard is unavailable."), "error")
    } finally {
      setPendingTaskAction(download.id, null)
    }
  }

  const deleteTask = async (download: DownloadListItem) => {
    setPendingTaskAction(download.id, "delete")

    try {
      await deleteDownloadTaskInService(download.id)
      setDownloads((currentDownloads) =>
        currentDownloads.filter((currentDownload) => currentDownload.id !== download.id),
      )
      useUiShellStore.getState().invalidateArchive()
      showToast("Task deleted", download.fileName)
    } catch (error) {
      showToast("Delete failed", getErrorMessage(error, "Unable to delete the download task."), "error")
    } finally {
      setPendingTaskAction(download.id, null)
    }
  }

  const handleDelete = (download: DownloadListItem) => {
    if (download.status === "queued" || download.status === "running") {
      return
    }

    const description =
      download.createdAt ? `仅移除 ${download.fileName} 的下载记录，已保存的文件和图库不受影响。` :
      download.status === "failed"
        ? `This removes the failed task record for ${download.fileName}.`
        : `This removes ${download.fileName} from disk, task history, and the local gallery archive.`

    if (!(confirmPreference ?? confirmBeforeDelete) && download.status === "failed") {
      void deleteTask(download)
      return
    }

    setConfirm({
      title: "Delete download task?",
      description,
      confirmLabel: "Delete task",
      onConfirm: () => {
        void deleteTask(download)
      },
    })
  }
  const headingBadge = isLoading
    ? { label: "Loading queue", tone: "info" as const }
    : loadError
      ? { label: "Queue unavailable", tone: "error" as const }
      : summary.activeCount > 0
        ? { label: "Transfers active", tone: "success" as const }
        : { label: "Queue ready", tone: "info" as const }

  return (
    <section className="space-y-4">
      <PageHeading badge={headingBadge.label} badgeTone={headingBadge.tone} title="Downloads">
        <Button disabled={isOpeningFolder || !canUseNativeShell} onClick={handleOpenFolder} variant="outline">
          <FolderOpen />
          {isOpeningFolder ? "Opening..." : "Open folder"}
        </Button>
        <Button disabled={isLoading} onClick={refreshDownloads} variant="outline">
          <RefreshCcw />
          Refresh
        </Button>
      </PageHeading>
      {!canUseNativeShell && (
        <p className="text-xs text-muted-foreground">
          Local folder and file opening is available in the desktop app.
        </p>
      )}
      {loadError && <ErrorState message={loadError} title="Refresh to reload the queue." />}
      {!loadError && warning && <p className="text-xs text-warning">{warning}</p>}
      {summary.activeCount > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap justify-between gap-2">
            <span>{transferProgress.primary}</span>
            <span className="text-muted-foreground">{transferProgress.secondary}</span>
          </div>
          <div className="wh-track">
            <div style={{ transform: `scaleX(${transferProgress.progressPercent / 100})` }} />
          </div>
        </div>
      )}
      <QueueTabs activeFilter={activeFilter} onChange={setActiveFilter} summary={summary} />
      <div role="tabpanel" id="download-tasks" aria-labelledby={`queue-${activeFilter}`}>
        {(!loadError || filteredDownloads.length > 0) && (
          <DownloadQueue
            canUseNativeShell={canUseNativeShell}
            downloads={filteredDownloads}
            filter={activeFilter}
            isLoading={isLoading}
            onCopyPath={handleCopyPath}
            onDelete={handleDelete}
            onPrimaryAction={handlePrimaryAction}
            pendingActionByTaskId={pendingActionByTaskId}
          />
        )}
      </div>
      {events.length > 0 && (
        <details className="border-t pt-4">
          <summary className="font-medium">
            <Radio className="mx-2 inline size-4" />
            Live events ({events.length})
          </summary>
          <ol className="mt-3 space-y-2 text-xs text-muted-foreground">
            {events.map((event) => (
              <li className="flex gap-3" key={event.id}>
                <time>{event.timestamp}</time>
                <span
                  className="wrap-anywhere"
                  data-tone={event.tone === "bad" ? "error" : event.tone === "ok" ? "success" : event.tone}
                >
                  {event.message}
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  )
}
