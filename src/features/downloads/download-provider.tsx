import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import {
  applyDownloadProgressEvent,
  applyDownloadStatusEvent,
  downloadWallpaper,
  listDownloads,
  mergeLoadedDownloads,
  summarizeDownloads,
} from "@/application/downloads/downloads-service"
import type { DownloadListItem, DownloadWallpaperInput } from "@/application/downloads/downloads.types"
import { useUiShellStore } from "@/features/shell/ui-shell-store"
import { downloadEvents } from "@/infrastructure/repositories"

type LiveEventTone = "info" | "ok" | "bad"

type LiveEventItem = {
  id: string
  tone: LiveEventTone
  message: string
  timestamp: string
}

function getErrorMessage(error: unknown, fallbackMessage: string): string {
  if (error instanceof Error && error.message) {
    return error.message
  }

  return fallbackMessage
}

function appendLiveEvent(currentEvents: LiveEventItem[], nextEvent: LiveEventItem): LiveEventItem[] {
  return [nextEvent, ...currentEvents].slice(0, 300)
}

const timeFormat = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
})

function getEventTimestamp(): string {
  return timeFormat.format(new Date())
}

function useQueueState() {
  const [downloads, setDownloads] = useState<DownloadListItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [liveEvents, setLiveEvents] = useState<LiveEventItem[]>([])
  const [warning, setWarning] = useState<string | null>(null)
  const setDownloadSummary = useUiShellStore((s) => s.setDownloadSummary)

  // Replace provisional rows as soon as the native task ID is available.
  const enqueue = useCallback(async (input: DownloadWallpaperInput) => {
    const id = "pending:" + crypto.randomUUID()
    const row: DownloadListItem = {
      ...input,
      id,
      sourceUrl: input.imageUrl,
      relativeFilePath: "",
      status: "queued",
      downloadedBytes: 0,
    }
    setDownloads((rows) => [row, ...rows])
    try {
      const task = await downloadWallpaper(input)
      setDownloads((rows) =>
        mergeLoadedDownloads(
          rows.filter((r) => r.id !== id),
          [task],
        ),
      )
      if (task.status === "succeeded" || task.status === "skipped_existing") {
        useUiShellStore.getState().invalidateArchive()
      }
      return task
    } catch (error) {
      setDownloads((rows) => rows.filter((r) => r.id !== id))
      throw error
    }
  }, [])

  useEffect(() => {
    let isActive = true
    let unlistenStatus: (() => void) | undefined
    let unlistenProgress: (() => void) | undefined

    const start = async () => {
      setIsLoading(true)

      try {
        const listenerErrors: string[] = []
        let nextUnlistenStatus: (() => void) | undefined
        let nextUnlistenProgress: (() => void) | undefined

        try {
          nextUnlistenStatus = await downloadEvents.listenForDownloadStatusEvents((event) => {
            if (!isActive) {
              return
            }

            setDownloads((currentDownloads) =>
              applyDownloadStatusEvent(reconcile(currentDownloads, event.payload), event.payload),
            )
            setLiveEvents((currentEvents) =>
              appendLiveEvent(currentEvents, {
                id: crypto.randomUUID(),
                tone:
                  event.payload.status === "failed"
                    ? "bad"
                    : event.payload.status === "succeeded" || event.payload.status === "skipped_existing"
                      ? "ok"
                      : "info",
                message:
                  event.payload.status === "queued"
                    ? `Queued · ${event.payload.fileName}`
                    : event.payload.status === "running"
                      ? `Started · ${event.payload.fileName}`
                      : event.payload.status === "succeeded"
                        ? `Completed · ${event.payload.fileName}`
                        : event.payload.status === "skipped_existing"
                          ? `Skipped duplicate · ${event.payload.fileName}`
                          : `Failed · ${event.payload.fileName}`,
                timestamp: getEventTimestamp(),
              }),
            )
          })
        } catch (error) {
          listenerErrors.push(getErrorMessage(error, "Unable to subscribe to download status events."))
        }

        if (!isActive) {
          nextUnlistenStatus?.()
          return
        }
        try {
          nextUnlistenProgress = await downloadEvents.listenForDownloadProgressEvents((event) => {
            if (!isActive) {
              return
            }

            setDownloads((currentDownloads) =>
              applyDownloadProgressEvent(reconcile(currentDownloads, event.payload), event.payload),
            )
            const progressPercent =
              event.payload.totalBytes && event.payload.totalBytes > 0
                ? Math.min(100, Math.round((event.payload.downloadedBytes / event.payload.totalBytes) * 100))
                : null
            setLiveEvents((currentEvents) =>
              appendLiveEvent(currentEvents, {
                id: crypto.randomUUID(),
                tone: "info",
                message:
                  progressPercent === null
                    ? `Progress · ${event.payload.fileName}`
                    : `Progress · ${event.payload.fileName} · ${progressPercent}%`,
                timestamp: getEventTimestamp(),
              }),
            )
          })
        } catch (error) {
          listenerErrors.push(getErrorMessage(error, "Unable to subscribe to download progress events."))
        }

        if (!isActive) {
          nextUnlistenStatus?.()
          nextUnlistenProgress?.()
          return
        }

        unlistenStatus = nextUnlistenStatus
        unlistenProgress = nextUnlistenProgress

        if (listenerErrors.length > 0) {
          setWarning(
            listenerErrors.length > 1
              ? "Live event stream unavailable. Use Refresh to reload task snapshots."
              : "Live event stream partially unavailable. Use Refresh to reload task snapshots.",
          )
        }

        const loadedDownloads = await listDownloads()
        if (!isActive) {
          return
        }

        setDownloads((currentDownloads) => mergeLoadedDownloads(currentDownloads, loadedDownloads))
        setLoadError(null)
      } catch (error) {
        if (!isActive) {
          return
        }

        setLoadError(getErrorMessage(error, "Failed to initialize downloads."))
      } finally {
        if (isActive) {
          setIsLoading(false)
        }
      }
    }

    void start()
    return () => {
      isActive = false
      unlistenStatus?.()
      unlistenProgress?.()
    }
  }, [])

  const summary = useMemo(() => summarizeDownloads(downloads), [downloads])
  useEffect(() => {
    setDownloadSummary({
      activeCount: summary.activeCount,
      completedCount: summary.completedCount,
      failedCount: summary.failedCount,
    })
  }, [setDownloadSummary, summary.activeCount, summary.completedCount, summary.failedCount])

  return {
    downloads,
    setDownloads,
    summary,
    liveEvents,
    warning,
    isLoading,
    setIsLoading,
    loadError,
    setLoadError,
    enqueue,
  }
}

function reconcile(rows: DownloadListItem[], event: { taskId: string; wallpaperId: string }) {
  if (rows.some((row) => row.id === event.taskId)) return rows
  const pending = rows.find((row) => row.wallpaperId === event.wallpaperId && row.id.startsWith("pending:"))
  return pending ? rows.map((row) => (row === pending ? { ...row, id: event.taskId } : row)) : rows
}

export const QueueContext = createContext<ReturnType<typeof useQueueState> | null>(null)
const EnqueueContext = createContext(downloadWallpaper)

export function useEnqueueDownload() {
  return useContext(EnqueueContext)
}

export function DownloadProvider({ children }: { children: ReactNode }) {
  const queue = useQueueState()
  return (
    <EnqueueContext.Provider value={queue.enqueue}>
      <QueueContext.Provider value={queue}>{children}</QueueContext.Provider>
    </EnqueueContext.Provider>
  )
}
