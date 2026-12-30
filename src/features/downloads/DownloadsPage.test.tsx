vi.mock("@/infrastructure/runtime", () => ({ isTauri: () => true }))
import type { DownloadRecord } from "@/application/downloads/downloads.types"
import { DownloadProvider, useEnqueueDownload } from "./download-provider"
const {
  deleteDownloadTask,
  downloadWallpaper,
  listDownloads,
  loadDownloadDirectory,
  loadSettingsPreferences,
  isNativeShellAvailable,
  listenForDownloadProgressEvents,
  listenForDownloadStatusEvents,
  openNativePath,
  writeClipboardText,
  convertFileSrc,
} = vi.hoisted(() => ({
  deleteDownloadTask: vi.fn(),
  downloadWallpaper: vi.fn(),
  listDownloads: vi.fn(),
  loadDownloadDirectory: vi.fn(),
  loadSettingsPreferences: vi.fn(),
  isNativeShellAvailable: vi.fn(),
  listenForDownloadProgressEvents: vi.fn(),
  listenForDownloadStatusEvents: vi.fn(),
  openNativePath: vi.fn(),
  writeClipboardText: vi.fn(),
  convertFileSrc: vi.fn(),
}))

vi.mock("@/infrastructure/tauri/download-repository", () => ({
  deleteDownloadTask,
  downloadWallpaper,
  listDownloads,
}))

vi.mock("@/infrastructure/tauri/download-events", () => ({
  listenForDownloadProgressEvents,
  listenForDownloadStatusEvents,
}))

vi.mock("@/application/settings/settings-service", () => ({
  loadDownloadDirectory,
  loadSettingsPreferences,
}))

vi.mock("@/infrastructure/tauri/native-shell", () => ({
  DESKTOP_RUNTIME_UNAVAILABLE_MESSAGE:
    "This action needs the Tauri desktop runtime and is unavailable in the web preview.",
  isNativeShellAvailable,
  openNativePath,
}))

vi.mock("@/infrastructure/browser/clipboard", () => ({
  writeClipboardText,
}))

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc,
}))

import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { useUiShellStore } from "@/features/shell/ui-shell-store"

import { DownloadsPage } from "./DownloadsPage"

function createDeferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error?: unknown) => void

  const promise = new Promise<T>((innerResolve, innerReject) => {
    resolve = innerResolve
    reject = innerReject
  })

  return { promise, resolve, reject }
}

describe("DownloadsPage", () => {
  let statusHandler:
    | ((event: {
        payload: {
          taskId: string
          wallpaperId: string
          fileName: string
          relativeFilePath: string
          status: string
          failureReason?: string
        }
      }) => void)
    | undefined
  let progressHandler:
    | ((event: {
        payload: {
          taskId: string
          wallpaperId: string
          fileName: string
          downloadedBytes: number
          totalBytes?: number
        }
      }) => void)
    | undefined

  beforeEach(() => {
    statusHandler = undefined
    progressHandler = undefined
    vi.resetAllMocks()
    vi.mocked(writeClipboardText).mockResolvedValue(undefined)
    vi.mocked(convertFileSrc).mockImplementation((path: string) => `asset://${path}`)
    useUiShellStore.setState({
      downloadSummary: {
        activeCount: 0,
        completedCount: 0,
        failedCount: 0,
      },
      confirm: null,
      toasts: [],
    })
    vi.mocked(loadSettingsPreferences).mockResolvedValue({
      launchAtLogin: false,
      confirmBeforeDelete: true,
      telemetryEnabled: false,
      cacheSizeBytes: 38_400_000,
    })
    vi.mocked(isNativeShellAvailable).mockReturnValue(true)
    vi.mocked(loadDownloadDirectory).mockResolvedValue({
      customDirectoryPath: "/Users/test/Pictures/Wallhaven",
      effectiveDirectoryPath: "/Users/test/Pictures/Wallhaven",
      defaultDirectoryPath: "/Users/test/Pictures/Wallhaven",
      isUsingDefaultDirectory: false,
    })
    vi.mocked(openNativePath).mockResolvedValue(undefined)
    vi.mocked(downloadWallpaper).mockResolvedValue({
      id: "download-retry",
      wallpaperId: "retry123",
      fileName: "retry.jpg",
      relativeFilePath: "wallpapers/retry.jpg",
      status: "queued",
    })
    vi.mocked(deleteDownloadTask).mockResolvedValue(undefined)

    vi.mocked(listenForDownloadStatusEvents).mockImplementation(async (handler) => {
      statusHandler = handler as typeof statusHandler
      return vi.fn()
    })

    vi.mocked(listenForDownloadProgressEvents).mockImplementation(async (handler) => {
      progressHandler = handler as typeof progressHandler
      return vi.fn()
    })
  })

  it("loads existing downloads and updates live task status and progress", async () => {
    vi.mocked(listDownloads).mockResolvedValue([
      {
        id: "download-000001",
        wallpaperId: "kxpkmm",
        fileName: "wallhaven-kxpkmm.jpg",
        relativeFilePath: "wallpapers/wallhaven-kxpkmm.jpg",
        status: "failed",
        failureReason: "503 Service Unavailable",
      },
    ])

    render(<DownloadsPage />)

    expect(await screen.findByText("wallhaven-kxpkmm.jpg")).toBeInTheDocument()
    expect(screen.getByText("wallpapers/wallhaven-kxpkmm.jpg")).toBeInTheDocument()
    expect(screen.getAllByText(/503 Service Unavailable/i).length).toBeGreaterThan(0)

    act(() => {
      statusHandler?.({
        payload: {
          taskId: "download-000002",
          wallpaperId: "ab1234",
          fileName: "wallhaven-ab1234.png",
          relativeFilePath: "wallpapers/wallhaven-ab1234.png",
          status: "running",
        },
      })
    })

    expect(screen.getByText("wallhaven-ab1234.png")).toBeInTheDocument()
    expect(screen.getAllByText(/Downloading/i).length).toBeGreaterThan(0)

    act(() => {
      progressHandler?.({
        payload: {
          taskId: "download-000002",
          wallpaperId: "ab1234",
          fileName: "wallhaven-ab1234.png",
          downloadedBytes: 1024,
          totalBytes: 2048,
        },
      })
    })

    expect(screen.getByText("1 KB / 2 KB")).toBeInTheDocument()
    expect(screen.getByText("Byte progress")).toBeInTheDocument()
    expect(screen.queryByText(/\/s$/)).not.toBeInTheDocument()

    act(() => {
      statusHandler?.({
        payload: {
          taskId: "download-000002",
          wallpaperId: "ab1234",
          fileName: "wallhaven-ab1234.png",
          relativeFilePath: "wallpapers/wallhaven-ab1234.png",
          status: "succeeded",
        },
      })
    })

    expect(screen.getAllByText(/Completed/i).length).toBeGreaterThan(0)
  })

  it("renders live events for queue, progress, and completion updates", async () => {
    vi.mocked(listDownloads).mockResolvedValue([])

    render(<DownloadsPage />)

    await screen.findByText(/No downloads yet/i)

    act(() => {
      statusHandler?.({
        payload: {
          taskId: "download-live-events",
          wallpaperId: "queue123",
          fileName: "wallhaven-queue123.jpg",
          relativeFilePath: "wallpapers/wallhaven-queue123.jpg",
          status: "queued",
        },
      })
    })

    act(() => {
      progressHandler?.({
        payload: {
          taskId: "download-live-events",
          wallpaperId: "queue123",
          fileName: "wallhaven-queue123.jpg",
          downloadedBytes: 1024,
          totalBytes: 4096,
        },
      })
    })

    act(() => {
      statusHandler?.({
        payload: {
          taskId: "download-live-events",
          wallpaperId: "queue123",
          fileName: "wallhaven-queue123.jpg",
          relativeFilePath: "wallpapers/wallhaven-queue123.jpg",
          status: "succeeded",
        },
      })
    })

    expect(screen.getByText(/Queued · wallhaven-queue123.jpg/i)).toBeInTheDocument()
    expect(screen.getByText(/Progress · wallhaven-queue123.jpg · 25%/i)).toBeInTheDocument()
    expect(screen.getByText(/Completed · wallhaven-queue123.jpg/i)).toBeInTheDocument()
  })

  it("filters the queue when switching tabs, including queued-only tasks", async () => {
    const user = userEvent.setup()

    vi.mocked(listDownloads).mockResolvedValue([
      {
        id: "download-queued",
        wallpaperId: "queue123",
        fileName: "wallhaven-queue123.jpg",
        relativeFilePath: "wallpapers/wallhaven-queue123.jpg",
        status: "queued",
      },
      {
        id: "download-running",
        wallpaperId: "run123",
        fileName: "wallhaven-run123.jpg",
        relativeFilePath: "wallpapers/wallhaven-run123.jpg",
        status: "running",
      },
      {
        id: "download-failed",
        wallpaperId: "fail123",
        fileName: "wallhaven-fail123.jpg",
        relativeFilePath: "wallpapers/wallhaven-fail123.jpg",
        status: "failed",
        failureReason: "Connection reset",
      },
    ])

    render(<DownloadsPage />)

    expect(await screen.findByText("wallhaven-queue123.jpg")).toBeInTheDocument()
    expect(screen.getByText("wallhaven-run123.jpg")).toBeInTheDocument()
    expect(screen.getByText("wallhaven-fail123.jpg")).toBeInTheDocument()

    await user.click(screen.getByRole("tab", { name: /Queued/i }))

    expect(screen.getByText("wallhaven-queue123.jpg")).toBeInTheDocument()
    expect(screen.queryByText("wallhaven-run123.jpg")).not.toBeInTheDocument()
    expect(screen.queryByText("wallhaven-fail123.jpg")).not.toBeInTheDocument()

    await user.click(screen.getByRole("tab", { name: /Failed/i }))

    expect(screen.getByText("wallhaven-fail123.jpg")).toBeInTheDocument()
    expect(screen.queryByText("wallhaven-run123.jpg")).not.toBeInTheDocument()
  })

  it("syncs the aggregated download summary into the shell store", async () => {
    vi.mocked(listDownloads).mockResolvedValue([
      {
        id: "download-running-summary",
        wallpaperId: "run999",
        fileName: "wallhaven-run999.jpg",
        relativeFilePath: "wallpapers/wallhaven-run999.jpg",
        status: "running",
      },
      {
        id: "download-succeeded-summary",
        wallpaperId: "done999",
        fileName: "wallhaven-done999.jpg",
        relativeFilePath: "wallpapers/wallhaven-done999.jpg",
        status: "succeeded",
      },
      {
        id: "download-failed-summary",
        wallpaperId: "fail999",
        fileName: "wallhaven-fail999.jpg",
        relativeFilePath: "wallpapers/wallhaven-fail999.jpg",
        status: "failed",
        failureReason: "timeout",
      },
    ])

    render(<DownloadsPage />)

    await screen.findByText("wallhaven-run999.jpg")

    await waitFor(() => {
      expect(useUiShellStore.getState().downloadSummary).toEqual({
        activeCount: 1,
        completedCount: 1,
        failedCount: 1,
      })
    })
  })

  it("keeps the last aggregated shell summary after the page unmounts", async () => {
    vi.mocked(listDownloads).mockResolvedValue([
      {
        id: "download-queued-summary",
        wallpaperId: "queue999",
        fileName: "wallhaven-queue999.jpg",
        relativeFilePath: "wallpapers/wallhaven-queue999.jpg",
        status: "queued",
      },
      {
        id: "download-skipped-summary",
        wallpaperId: "skip999",
        fileName: "wallhaven-skip999.jpg",
        relativeFilePath: "wallpapers/wallhaven-skip999.jpg",
        status: "skipped_existing",
      },
    ])

    const { unmount } = render(<DownloadsPage />)

    await screen.findByText("wallhaven-queue999.jpg")

    await waitFor(() => {
      expect(useUiShellStore.getState().downloadSummary).toEqual({
        activeCount: 1,
        completedCount: 1,
        failedCount: 0,
      })
    })

    unmount()

    expect(useUiShellStore.getState().downloadSummary).toEqual({
      activeCount: 1,
      completedCount: 1,
      failedCount: 0,
    })
  })

  it("renders an empty state when there are no downloads yet", async () => {
    vi.mocked(listDownloads).mockResolvedValue([])

    render(<DownloadsPage />)

    expect(await screen.findByText(/No downloads yet/i)).toBeInTheDocument()
    expect(screen.getByText("Queue ready")).toBeInTheDocument()
  })

  it("marks the queue unavailable when the initial download load fails", async () => {
    vi.mocked(listDownloads).mockRejectedValue(new Error("download store unavailable"))

    render(<DownloadsPage />)

    expect(await screen.findByRole("alert")).toHaveTextContent("download store unavailable")
    expect(screen.getByText("Queue unavailable")).toBeInTheDocument()
  })

  it("loads existing downloads when live event subscriptions are unavailable", async () => {
    vi.mocked(listenForDownloadStatusEvents).mockRejectedValue(new Error("status listener unavailable"))
    vi.mocked(listenForDownloadProgressEvents).mockRejectedValue(new Error("progress listener unavailable"))
    vi.mocked(listDownloads).mockResolvedValue([
      {
        id: "download-eventless",
        wallpaperId: "eventless",
        sourceUrl: "https://w.wallhaven.cc/full/eventless.jpg",
        fileName: "wallhaven-eventless.jpg",
        relativeFilePath: "wallpapers/wallhaven-eventless.jpg",
        absolutePath: "/Users/test/Pictures/Wallhaven/wallhaven-eventless.jpg",
        status: "succeeded",
      },
    ])

    render(<DownloadsPage />)

    expect(await screen.findByText("wallhaven-eventless.jpg")).toBeInTheDocument()
    expect(screen.getByText("Queue ready")).toBeInTheDocument()
    expect(screen.getByText(/Live event stream unavailable\. Use Refresh to reload task snapshots\./i)).toBeInTheDocument()
    expect(screen.queryByText("Queue unavailable")).not.toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("refreshes the download queue from the tasks header", async () => {
    vi.mocked(listDownloads)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "download-refresh",
          wallpaperId: "refresh123",
          fileName: "wallhaven-refresh123.jpg",
          relativeFilePath: "wallpapers/wallhaven-refresh123.jpg",
          status: "succeeded",
        },
      ])

    render(<DownloadsPage />)

    const user = userEvent.setup()
    await screen.findByText(/No downloads yet/i)
    await user.click(screen.getByRole("button", { name: /Refresh/i }))

    expect(await screen.findByText("wallhaven-refresh123.jpg")).toBeInTheDocument()
    await waitFor(() => {
      expect(useUiShellStore.getState().toasts[0]?.title).toBe("Queue refreshed")
    })
  })

  it("opens the effective download directory from the command center", async () => {
    vi.mocked(listDownloads).mockResolvedValue([])

    render(<DownloadsPage />)

    const user = userEvent.setup()
    await screen.findByText(/No downloads yet/i)
    await user.click(screen.getByRole("button", { name: /Open folder/i }))

    expect(loadDownloadDirectory).toHaveBeenCalledTimes(1)
    expect(openNativePath).toHaveBeenCalledWith("/Users/test/Pictures/Wallhaven")
  })

  it("opens completed files through the native shell", async () => {
    vi.mocked(listDownloads).mockResolvedValue([
      {
        id: "download-open",
        wallpaperId: "open123",
        sourceUrl: "https://w.wallhaven.cc/full/open123.jpg",
        fileName: "wallhaven-open123.jpg",
        relativeFilePath: "wallpapers/wallhaven-open123.jpg",
        absolutePath: "/Users/test/Pictures/Wallhaven/wallhaven-open123.jpg",
        status: "succeeded",
      },
    ])

    render(<DownloadsPage />)

    const user = userEvent.setup()
    await screen.findByText("wallhaven-open123.jpg")
    await user.click(screen.getByRole("button", { name: /Open file for task download-open/i }))

    expect(openNativePath).toHaveBeenCalledWith("/Users/test/Pictures/Wallhaven/wallhaven-open123.jpg")
  })

  it("uses real local file previews for completed downloads only", async () => {
    vi.mocked(listDownloads).mockResolvedValue([
      {
        id: "download-preview",
        wallpaperId: "preview123",
        sourceUrl: "https://w.wallhaven.cc/full/preview123.jpg",
        fileName: "wallhaven-preview123.jpg",
        relativeFilePath: "wallpapers/wallhaven-preview123.jpg",
        absolutePath: "/Users/test/Pictures/Wallhaven/wallhaven-preview123.jpg",
        status: "succeeded",
      },
      {
        id: "download-queued-preview",
        wallpaperId: "queued123",
        fileName: "wallhaven-queued123.jpg",
        relativeFilePath: "wallpapers/wallhaven-queued123.jpg",
        status: "queued",
      },
    ])

    render(<DownloadsPage />)

    const preview = await screen.findByRole("img", { name: /Downloaded wallpaper preview123/i })
    expect(preview).toHaveAttribute("src", "asset:///Users/test/Pictures/Wallhaven/wallhaven-preview123.jpg")
    expect(convertFileSrc).toHaveBeenCalledWith("/Users/test/Pictures/Wallhaven/wallhaven-preview123.jpg")
    expect(screen.getByText(/Preview unavailable for wallhaven-queued123.jpg/i)).toBeInTheDocument()
  })

  it("does not present failed tasks without source URLs as retryable", async () => {
    vi.mocked(listDownloads).mockResolvedValue([
      {
        id: "download-missing-source",
        wallpaperId: "missing123",
        fileName: "wallhaven-missing123.jpg",
        relativeFilePath: "wallpapers/wallhaven-missing123.jpg",
        status: "failed",
        failureReason: "Source URL was not recorded",
      },
    ])

    render(<DownloadsPage />)

    expect(await screen.findByText("wallhaven-missing123.jpg")).toBeInTheDocument()
    expect(screen.getByText("Retry URL unavailable")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: /Retry unavailable for task download-missing-source/i }),
    ).toBeDisabled()
    expect(
      screen.queryByRole("button", { name: /Retry task download-missing-source/i }),
    ).not.toBeInTheDocument()
  })

  it("disables native file opening in web preview while keeping retry actions available", async () => {
    vi.mocked(isNativeShellAvailable).mockReturnValue(false)
    vi.mocked(listDownloads).mockResolvedValue([
      {
        id: "download-open-disabled",
        wallpaperId: "open-disabled",
        sourceUrl: "https://w.wallhaven.cc/full/open-disabled.jpg",
        fileName: "wallhaven-open-disabled.jpg",
        relativeFilePath: "wallpapers/wallhaven-open-disabled.jpg",
        absolutePath: "/Users/test/Pictures/Wallhaven/wallhaven-open-disabled.jpg",
        status: "succeeded",
      },
      {
        id: "download-retry-enabled",
        wallpaperId: "retry-enabled",
        sourceUrl: "https://w.wallhaven.cc/full/retry-enabled.jpg",
        fileName: "wallhaven-retry-enabled.jpg",
        relativeFilePath: "wallpapers/wallhaven-retry-enabled.jpg",
        status: "failed",
        failureReason: "Connection reset",
      },
    ])

    render(<DownloadsPage />)

    const user = userEvent.setup()
    expect(await screen.findByRole("button", { name: /Open folder/i })).toBeDisabled()
    expect(screen.getByText(/Local folder and file opening is available in the desktop app/i)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Open file for task download-open-disabled/i })).toBeDisabled()

    const retryButton = screen.getByRole("button", { name: /Retry task download-retry-enabled/i })
    expect(retryButton).not.toBeDisabled()
    await user.click(retryButton)

    expect(openNativePath).not.toHaveBeenCalled()
    expect(downloadWallpaper).toHaveBeenCalledWith({
      wallpaperId: "retry-enabled",
      imageUrl: "https://w.wallhaven.cc/full/retry-enabled.jpg",
      fileName: "wallhaven-retry-enabled.jpg",
      purity: undefined,
      category: undefined,
    })
  })

  it("disables copy path controls for tasks without an absolute path", async () => {
    vi.mocked(listDownloads).mockResolvedValue([
      {
        id: "download-copy-unavailable",
        wallpaperId: "copy-unavailable",
        fileName: "wallhaven-copy-unavailable.jpg",
        relativeFilePath: "wallpapers/wallhaven-copy-unavailable.jpg",
        status: "queued",
      },
    ])

    render(<DownloadsPage />)

    expect(await screen.findByText("wallhaven-copy-unavailable.jpg")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: /Open folder unavailable for task download-copy-unavailable/i }),
    ).toBeDisabled()
    expect(
      screen.getByRole("button", { name: /Copy path unavailable for task download-copy-unavailable/i }),
    ).toBeDisabled()
    expect(openNativePath).not.toHaveBeenCalled()
  })

  it("does not present terminal downloads without absolute paths as openable", async () => {
    vi.mocked(listDownloads).mockResolvedValue([
      {
        id: "download-open-unavailable",
        wallpaperId: "open-unavailable",
        fileName: "wallhaven-open-unavailable.jpg",
        relativeFilePath: "wallpapers/wallhaven-open-unavailable.jpg",
        status: "succeeded",
      },
    ])

    render(<DownloadsPage />)

    expect(await screen.findByText("wallhaven-open-unavailable.jpg")).toBeInTheDocument()
    expect(screen.getByText("Path unavailable")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: /Open file unavailable for task download-open-unavailable/i }),
    ).toBeDisabled()
    expect(
      screen.getByRole("button", { name: /Copy path unavailable for task download-open-unavailable/i }),
    ).toBeDisabled()
    expect(openNativePath).not.toHaveBeenCalled()
  })

  it("copies completed download paths to the clipboard", async () => {
    vi.mocked(listDownloads).mockResolvedValue([
      {
        id: "download-copy",
        wallpaperId: "copy123",
        sourceUrl: "https://w.wallhaven.cc/full/copy123.jpg",
        fileName: "wallhaven-copy123.jpg",
        relativeFilePath: "wallpapers/wallhaven-copy123.jpg",
        absolutePath: "/Users/test/Pictures/Wallhaven/wallhaven-copy123.jpg",
        status: "succeeded",
      },
    ])

    render(<DownloadsPage />)

    const user = userEvent.setup()
    await screen.findByText("wallhaven-copy123.jpg")
    await user.click(screen.getByRole("button", { name: /Copy path for task download-copy/i }))

    expect(writeClipboardText).toHaveBeenCalledWith("/Users/test/Pictures/Wallhaven/wallhaven-copy123.jpg")
    await waitFor(() => {
      expect(useUiShellStore.getState().toasts[0]?.title).toBe("Path copied")
    })
  })

  it("retries failed downloads and deletes terminal tasks through the confirmation dialog", async () => {
    vi.mocked(listDownloads).mockResolvedValue([
      {
        id: "download-failed-action",
        wallpaperId: "fail123",
        sourceUrl: "https://w.wallhaven.cc/full/fail123.jpg",
        fileName: "wallhaven-fail123.jpg",
        relativeFilePath: "wallpapers/wallhaven-fail123.jpg",
        absolutePath: "/Users/test/Pictures/Wallhaven/wallhaven-fail123.jpg",
        status: "failed",
        failureReason: "Connection reset",
        purity: "sfw",
        category: "general",
      },
    ])

    render(
      <>
        <DownloadsPage />
        <ConfirmDialog />
      </>,
    )

    const user = userEvent.setup()
    await screen.findByText("wallhaven-fail123.jpg")
    await user.click(screen.getByRole("button", { name: /Retry task download-failed-action/i }))

    expect(downloadWallpaper).toHaveBeenCalledWith({
      wallpaperId: "fail123",
      imageUrl: "https://w.wallhaven.cc/full/fail123.jpg",
      fileName: "wallhaven-fail123.jpg",
      purity: "sfw",
      category: "general",
    })

    await user.click(screen.getByRole("button", { name: /Delete task download-failed-action/i }))
    expect(screen.getByRole("dialog", { name: /Delete download task/i })).toBeInTheDocument()
    await user.click(
      within(screen.getByRole("dialog", { name: /Delete download task/i })).getByRole("button", { name: /^Delete task$/i }),
    )

    expect(deleteDownloadTask).toHaveBeenCalledWith("download-failed-action")
    await waitFor(() => {
      expect(screen.queryByText("wallhaven-fail123.jpg")).not.toBeInTheDocument()
    })
  })

  it("keeps a newer status event when the loaded snapshot resolves later with stale data", async () => {
    const deferredDownloads = createDeferred<
      Array<{
        id: string
        wallpaperId: string
        fileName: string
        relativeFilePath: string
        status: "queued" | "running" | "succeeded" | "failed" | "skipped_existing"
        failureReason?: string
      }>
    >()
    vi.mocked(listDownloads).mockReturnValue(deferredDownloads.promise)

    render(<DownloadsPage />)

    act(() => {
      statusHandler?.({
        payload: {
          taskId: "download-live",
          wallpaperId: "wh-live",
          fileName: "wallhaven-live.jpg",
          relativeFilePath: "wallpapers/wallhaven-live.jpg",
          status: "succeeded",
        },
      })
    })

    deferredDownloads.resolve([
      {
        id: "download-live",
        wallpaperId: "wh-live",
        fileName: "wallhaven-live.jpg",
        relativeFilePath: "wallpapers/wallhaven-live.jpg",
        status: "running",
      },
    ])

    expect(await screen.findAllByText(/Completed/i)).not.toHaveLength(0)
    expect(screen.queryByText("Connecting...")).not.toBeInTheDocument()
  })

  it("reconciles optimistic queue entries with native updates and rolls back a rejected request", async () => {
    vi.mocked(listDownloads).mockResolvedValue([])
    const pending = createDeferred<DownloadRecord>()
    const input = { wallpaperId: "optimistic", fileName: "optimistic.jpg", imageUrl: "https://example.com/optimistic.jpg" }
    vi.mocked(downloadWallpaper).mockReturnValueOnce(pending.promise).mockRejectedValueOnce(new Error("Offline"))
    function Trigger() {
      const enqueue = useEnqueueDownload()
      return <button onClick={() => void enqueue(input).catch(() => undefined)}>Enqueue</button>
    }
    render(<DownloadProvider><Trigger /><DownloadsPage /></DownloadProvider>)
    const user = userEvent.setup()
    await screen.findByText("Queue ready")
    await user.click(screen.getByText("Enqueue"))
    expect(useUiShellStore.getState().downloadSummary.activeCount).toBe(1)
    expect(screen.getByText("optimistic.jpg")).toBeInTheDocument()
    const task = { ...input, id: "native", relativeFilePath: "wallpapers/optimistic.jpg" }
    act(() => statusHandler?.({ payload: { ...task, taskId: task.id, status: "running" } }))
    expect(screen.getAllByRole("article")).toHaveLength(1)
    expect(useUiShellStore.getState().downloadSummary.activeCount).toBe(1)
    await act(async () => pending.resolve({ ...task, status: "succeeded" }))
    expect(useUiShellStore.getState().downloadSummary).toEqual({ activeCount: 0, completedCount: 1, failedCount: 0 })
    await user.click(screen.getByText("Enqueue"))
    expect(useUiShellStore.getState().downloadSummary.activeCount).toBe(0)
    expect(screen.getAllByRole("article")).toHaveLength(1)
  })
})
