import { convertFileSrc } from "@tauri-apps/api/core"
import { Copy, Download, ExternalLink, FolderOpen, Heart, Search, Tag, Trash2 } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

import { useEnqueueDownload } from "@/features/downloads/download-provider"
import { LocalImage } from "@/components/local-image"
import { ViewSwitch } from "@/components/view-switch"
import {
  deleteGalleryItem as deleteGalleryItemInService,
  loadInitialGalleryItems,
  setGalleryFavorite as setGalleryFavoriteInService,
  updateGalleryTags as updateGalleryTagsInService,
} from "@/application/gallery/gallery-service"
import type { GalleryItem, GalleryListResponse } from "@/application/gallery/gallery.types"

import { EmptyState } from "@/components/empty-state"
import { ErrorState } from "@/components/error-state"
import { LoadingSkeleton } from "@/components/loading-skeleton"
import { PageHeading } from "@/components/page-heading"
import { Button } from "@/components/ui/button"
import { type GalleryCollectionShortcut, useUiShellStore } from "@/features/shell/ui-shell-store"
import { writeClipboardText } from "@/infrastructure/browser/clipboard"
import {
  DESKTOP_RUNTIME_UNAVAILABLE_MESSAGE,
  isNativeShellAvailable,
  revealPath,
} from "@/infrastructure/tauri/native-shell"

import { GalleryGrid, type GalleryGridItem } from "./components/GalleryGrid"

function getErrorMessage(error: unknown, fallbackMessage: string): string {
  if (error instanceof Error && error.message) {
    return error.message
  }

  return fallbackMessage
}

function matchesLocalQuery(item: GalleryGridItem, query: string): boolean {
  if (!query) {
    return true
  }

  return [
    item.fileName,
    item.wallpaperId,
    item.relativeFilePath,
    item.metadata?.resolution ?? "",
    ...item.tags,
    item.createdAt,
    item.sourceUrl,
  ].some((value) => value.toLowerCase().includes(query))
}

const filterChips = ["All", "Favorites", "SFW", "Sketchy", "NSFW", "Anime"] as const
type FilterChip = (typeof filterChips)[number]

const collectionChipByShortcut: Partial<Record<GalleryCollectionShortcut, FilterChip>> = {
  Favorites: "Favorites",
  Anime: "Anime",
}

function formatDisplayPath(path: string | null): string {
  if (!path) {
    return "Path: ~/Pictures/Wallhaven"
  }

  const normalizedPath = path.replace(/\\/g, "/")
  const segments = normalizedPath.split("/").filter(Boolean)

  if (segments.length <= 3) {
    return `Path: ${normalizedPath}`
  }

  return `Path: ~/${segments.slice(-2).join("/")}`
}

function getGalleryCountLabel(
  gallery: GalleryListResponse | null,
  visibleCount: number,
  loadedCount: number,
  hasQuery: boolean,
): string | null {
  if (!gallery || loadedCount === 0) {
    return null
  }

  if (hasQuery) {
    return `${visibleCount} of ${loadedCount} loaded`
  }

  return `${loadedCount} of ${gallery.total} wallpapers`
}

function getDetailTags(item: GalleryGridItem | null): string[] {
  if (!item) {
    return []
  }

  return Array.from(
    new Set([item.purity?.toUpperCase() ?? "SFW", ...(item.category ? [item.category] : []), ...item.tags]),
  )
}

function parseTagDraft(value: string): string[] {
  const tags = value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean)

  return Array.from(new Set(tags))
}

function areTagsEqual(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((tag, index) => tag === right[index])
}

function getFileExtension(fileName: string): string | null {
  const separatorIndex = fileName.lastIndexOf(".")

  if (separatorIndex < 0 || separatorIndex === fileName.length - 1) {
    return null
  }

  const extension = fileName
    .slice(separatorIndex + 1)
    .trim()
    .toLowerCase()

  return extension ? extension : null
}

function getGalleryDownloadImageUrl(item: GalleryGridItem): string {
  try {
    const sourceUrl = new URL(item.sourceUrl)
    const normalizedPath = sourceUrl.pathname.replace(/\/$/, "")
    const isWallhavenPageUrl =
      (sourceUrl.hostname === "wallhaven.cc" || sourceUrl.hostname === "www.wallhaven.cc") &&
      normalizedPath === `/w/${item.wallpaperId}`
    const extension = getFileExtension(item.fileName)

    if (isWallhavenPageUrl && item.wallpaperId.length >= 2 && extension) {
      return `https://w.wallhaven.cc/full/${item.wallpaperId.slice(0, 2)}/wallhaven-${item.wallpaperId}.${extension}`
    }
  } catch {
    // Keep the archived source URL when it is not parseable.
  }

  return item.sourceUrl
}

function matchesTermBucket(item: GalleryGridItem, terms: string[]): boolean {
  const searchableText = [
    item.fileName,
    item.relativeFilePath,
    item.metadata?.resolution ?? "",
    item.sourceUrl,
    item.category ?? "",
    item.purity ?? "",
    ...item.tags,
  ]
    .join(" ")
    .toLowerCase()

  return terms.some((term) => searchableText.includes(term))
}

function matchesCollectionShortcut(
  item: GalleryGridItem,
  shortcut: GalleryCollectionShortcut | null,
): boolean {
  if (!shortcut) {
    return true
  }

  switch (shortcut) {
    case "Favorites":
      return item.isFavorite
    case "Anime":
      return item.category === "anime" || matchesTermBucket(item, ["anime"])
    case "Nature":
      return matchesTermBucket(item, ["nature", "forest", "mountain", "landscape", "river", "sky"])
    case "Space":
      return matchesTermBucket(item, ["space", "star", "galaxy", "nebula", "planet"])
    case "4K Ultra":
      return matchesTermBucket(item, ["4k", "uhd", "3840", "2160"])
  }
}

type ImportGroupLabel = "Today" | "Yesterday" | "Last 7 days" | "This month"

const importGroupLabels: ImportGroupLabel[] = ["Today", "Yesterday", "Last 7 days", "This month"]

function parseCreatedAt(createdAt: string): Date | null {
  const createdDate = new Date(createdAt.replace(" ", "T"))

  if (Number.isNaN(createdDate.getTime())) {
    return null
  }

  return createdDate
}

function isInImportGroup(createdAt: string, group: string | null, now = new Date()): boolean {
  if (!group) {
    return true
  }

  const createdDate = parseCreatedAt(createdAt)
  if (!createdDate) {
    return group === "This month"
  }

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfTomorrow = new Date(startOfToday)
  startOfTomorrow.setDate(startOfTomorrow.getDate() + 1)
  const startOfYesterday = new Date(startOfToday)
  startOfYesterday.setDate(startOfYesterday.getDate() - 1)
  const startOfSevenDays = new Date(startOfToday)
  startOfSevenDays.setDate(startOfSevenDays.getDate() - 6)
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)

  switch (group) {
    case "Today":
      return createdDate >= startOfToday && createdDate < startOfTomorrow
    case "Yesterday":
      return createdDate >= startOfYesterday && createdDate < startOfToday
    case "Last 7 days":
      return createdDate >= startOfSevenDays && createdDate < startOfTomorrow
    case "This month":
      return createdDate >= startOfMonth && createdDate < startOfTomorrow
    default:
      return true
  }
}

export function GalleryPage({ active }: { active?: boolean }) {
  const downloadWallpaperInService = useEnqueueDownload()
  const revision = useUiShellStore((s) => (active === false ? null : s.archiveRevision))
  const [retry, setRetry] = useState(0)
  const [sort, setSort] = useState("archive")
  const loadedRevision = useRef<number | null>(null)
  const detail = useRef<HTMLElement>(null)
  const [gallery, setGallery] = useState<GalleryListResponse | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [localQuery, setLocalQuery] = useState("")
  const [activeChip, setActiveChip] = useState<(typeof filterChips)[number]>("SFW")
  const [activeCollectionShortcut, setActiveCollectionShortcut] = useState<GalleryCollectionShortcut | null>(
    null,
  )
  const [activeImportGroup, setActiveImportGroup] = useState<ImportGroupLabel | null>(null)
  const [selectedWallpaperId, setSelectedWallpaperId] = useState<string | null>(null)
  const [focusedTagWallpaperId, setFocusedTagWallpaperId] = useState<string | null>(null)
  const [tagDraft, setTagDraft] = useState("")
  const [tagDraftWallpaperId, setTagDraftWallpaperId] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<string | null>(null)
  const tagInputRef = useRef<HTMLInputElement | null>(null)
  const galleryView = useUiShellStore((state) => state.galleryView)
  const galleryCollectionRequest = useUiShellStore((state) => state.galleryCollectionRequest)
  const setActiveGalleryCollectionShortcut = useUiShellStore(
    (state) => state.setActiveGalleryCollectionShortcut,
  )
  const enqueueToast = useUiShellStore((state) => state.enqueueToast)
  const setConfirm = useUiShellStore((state) => state.setConfirm)
  const canUseNativeShell = isNativeShellAvailable()

  useEffect(() => {
    if (revision === null || loadedRevision.current === revision) return
    let isActive = true

    const start = async () => {
      setIsLoading(true)

      try {
        const response = await loadInitialGalleryItems()
        if (!isActive) {
          return
        }

        loadedRevision.current = revision
        setGallery(response)
        setLoadError(null)
      } catch (error) {
        if (!isActive) {
          return
        }

        setLoadError(getErrorMessage(error, "Failed to load gallery."))
      } finally {
        if (isActive) {
          setIsLoading(false)
        }
      }
    }

    void start()
    return () => {
      isActive = false
    }
  }, [retry, revision])

  useEffect(() => {
    if (!galleryCollectionRequest) {
      return
    }

    const chip = collectionChipByShortcut[galleryCollectionRequest.label]
    setActiveChip(chip ?? "All")
    document.getElementById("gallery-archive")?.closest("main")?.scrollTo?.(0, 0)
    setActiveCollectionShortcut(chip ? null : galleryCollectionRequest.label)
    setActiveImportGroup(null)
    setLocalQuery("")
    setSelectedWallpaperId(null)
  }, [galleryCollectionRequest])

  const activeSidebarCollectionShortcut = useMemo<GalleryCollectionShortcut | null>(() => {
    if (activeChip === "Favorites" || activeChip === "Anime") {
      return activeChip
    }

    return activeCollectionShortcut
  }, [activeChip, activeCollectionShortcut])

  const galleryItems = useMemo(
    () =>
      gallery?.items.map((item) => ({
        ...item,
        assetUrl: item.absolutePath ? convertFileSrc(item.absolutePath) : item.sourceUrl,
      })) ?? [],
    [gallery],
  )

  useEffect(() => {
    setActiveGalleryCollectionShortcut(activeSidebarCollectionShortcut)
  }, [activeSidebarCollectionShortcut, setActiveGalleryCollectionShortcut])
  const normalizedLocalQuery = useMemo(() => localQuery.trim().toLowerCase(), [localQuery])
  const filteredGalleryItems = useMemo(
    () =>
      galleryItems
        .filter((item) => {
          if (!matchesLocalQuery(item, normalizedLocalQuery)) {
            return false
          }

          if (activeChip === "Favorites") {
            return item.isFavorite
          }

          if (activeChip === "SFW" || activeChip === "Sketchy" || activeChip === "NSFW") {
            return item.purity === activeChip.toLowerCase()
          }

          if (activeChip === "Anime") {
            return item.category === "anime" || item.fileName.toLowerCase().includes("anime")
          }

          if (!matchesCollectionShortcut(item, activeCollectionShortcut)) {
            return false
          }

          if (!isInImportGroup(item.createdAt, activeImportGroup)) {
            return false
          }

          return true
        })
        .sort((a, b) => {
          if (sort === "archive") return 0
          if (sort === "name") return a.fileName.localeCompare(b.fileName)
          if (sort === "favorites") return Number(b.isFavorite) - Number(a.isFavorite)
          return sort === "oldest"
            ? a.createdAt.localeCompare(b.createdAt)
            : b.createdAt.localeCompare(a.createdAt)
        }),
    [activeChip, activeCollectionShortcut, activeImportGroup, galleryItems, normalizedLocalQuery, sort],
  )

  const selectedItem = useMemo(
    () =>
      filteredGalleryItems.find((item) => item.wallpaperId === selectedWallpaperId) ??
      filteredGalleryItems[0] ??
      null,
    [filteredGalleryItems, selectedWallpaperId],
  )
  const galleryCountLabel = useMemo(
    () =>
      getGalleryCountLabel(
        gallery,
        filteredGalleryItems.length,
        galleryItems.length,
        normalizedLocalQuery.length > 0 ||
          activeChip !== "All" ||
          activeCollectionShortcut !== null ||
          activeImportGroup !== null,
      ),
    [
      activeChip,
      activeCollectionShortcut,
      activeImportGroup,
      filteredGalleryItems.length,
      gallery,
      galleryItems.length,
      normalizedLocalQuery.length,
    ],
  )
  const galleryPathLabel = useMemo(
    () => formatDisplayPath(selectedItem?.absolutePath ?? galleryItems[0]?.absolutePath ?? null),
    [galleryItems, selectedItem],
  )
  const parsedTagDraft = useMemo(() => parseTagDraft(tagDraft), [tagDraft])
  const hasTagDraftChanges = useMemo(
    () =>
      Boolean(
        selectedItem &&
        tagDraftWallpaperId === selectedItem.wallpaperId &&
        !areTagsEqual(parsedTagDraft, selectedItem.tags),
      ),
    [parsedTagDraft, selectedItem, tagDraftWallpaperId],
  )
  const selectedTags = useMemo(() => getDetailTags(selectedItem), [selectedItem])
  const timelineGroups = useMemo(() => {
    return importGroupLabels.map((label) => ({
      label,
      count: galleryItems.filter((item) => isInImportGroup(item.createdAt, label)).length,
    }))
  }, [galleryItems])

  useEffect(() => {
    if (selectedItem && tagDraftWallpaperId === selectedItem.wallpaperId && hasTagDraftChanges) return
    setTagDraft(selectedItem?.tags.join(", ") ?? "")
    setTagDraftWallpaperId(selectedItem?.wallpaperId ?? null)
  }, [selectedItem?.wallpaperId, selectedItem?.tags])

  useEffect(() => {
    if (!focusedTagWallpaperId || selectedItem?.wallpaperId !== focusedTagWallpaperId) {
      return
    }

    tagInputRef.current?.focus()
    setFocusedTagWallpaperId(null)
  }, [focusedTagWallpaperId, selectedItem?.wallpaperId])

  const updateGalleryItem = (updatedItem: GalleryItem) => {
    setGallery((currentGallery) => {
      if (!currentGallery) {
        return currentGallery
      }

      return {
        ...currentGallery,
        items: currentGallery.items.map((item) =>
          item.wallpaperId === updatedItem.wallpaperId ? updatedItem : item,
        ),
      }
    })
  }

  const removeGalleryItem = (wallpaperId: string) => {
    setGallery((currentGallery) => {
      if (!currentGallery) {
        return currentGallery
      }

      const nextItems = currentGallery.items.filter((item) => item.wallpaperId !== wallpaperId)
      return {
        ...currentGallery,
        items: nextItems,
        total: Math.max(0, currentGallery.total - (nextItems.length === currentGallery.items.length ? 0 : 1)),
      }
    })
    setSelectedWallpaperId((currentWallpaperId) =>
      currentWallpaperId === wallpaperId ? null : currentWallpaperId,
    )
  }

  const showToast = (title: string, description: string, tone: "success" | "error" | "info" = "success") => {
    enqueueToast({
      id: `gallery-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      title,
      description,
      tone,
    })
  }

  const handleToggleFavorite = async (item: GalleryGridItem) => {
    const isFavorite = !item.isFavorite
    setPendingAction(`favorite:${item.wallpaperId}`)

    try {
      const updatedItem = await setGalleryFavoriteInService({
        wallpaperId: item.wallpaperId,
        isFavorite,
      })
      if (!isFavorite && updatedItem.downloaded === false) removeGalleryItem(item.wallpaperId)
      else updateGalleryItem(updatedItem)
      showToast(isFavorite ? "Added to favorites" : "Removed from favorites", item.fileName)
    } catch (error) {
      showToast("Favorite failed", getErrorMessage(error, "Unable to update favorite."), "error")
    } finally {
      setPendingAction(null)
    }
  }

  const handleSaveTags = async (item: GalleryGridItem) => {
    const nextTags = parseTagDraft(tagDraft)
    if (areTagsEqual(nextTags, item.tags)) {
      return
    }

    setPendingAction(`tags:${item.wallpaperId}`)

    try {
      const updatedItem = await updateGalleryTagsInService({
        wallpaperId: item.wallpaperId,
        tags: nextTags,
      })
      updateGalleryItem(updatedItem)
      showToast("Tags saved", updatedItem.tags.length > 0 ? updatedItem.tags.join(", ") : "No custom tags")
    } catch (error) {
      showToast("Tag update failed", getErrorMessage(error, "Unable to update tags."), "error")
    } finally {
      setPendingAction(null)
    }
  }

  const handleCopyPath = async (item: GalleryGridItem) => {
    try {
      await writeClipboardText(item.absolutePath || item.sourceUrl)
      showToast(item.absolutePath ? "Path copied" : "Link copied", item.absolutePath || item.sourceUrl)
    } catch (error) {
      showToast("Copy failed", getErrorMessage(error, "Clipboard is unavailable."), "error")
    }
  }

  const handleDownloadAgain = async (item: GalleryGridItem) => {
    setPendingAction(`download:${item.wallpaperId}`)
    showToast("Download queued", item.fileName, "info")

    try {
      const task = await downloadWallpaperInService({
        wallpaperId: item.wallpaperId,
        imageUrl: getGalleryDownloadImageUrl(item),
        ...(item.metadata && { metadata: item.metadata }),
        fileName: item.fileName,
        purity: item.purity ?? undefined,
        category: item.category ?? undefined,
      })
      if (task.status === "succeeded") showToast("Download complete", item.fileName)
      if (task.status === "skipped_existing") showToast("Already saved", item.fileName, "info")
    } catch (error) {
      showToast("Download failed", getErrorMessage(error, "Unable to queue download."), "error")
    } finally {
      setPendingAction(null)
    }
  }

  const handleRevealItem = async (item: GalleryGridItem) => {
    if (!canUseNativeShell) {
      showToast("Desktop runtime unavailable", DESKTOP_RUNTIME_UNAVAILABLE_MESSAGE, "info")
      return
    }

    setPendingAction(`reveal:${item.wallpaperId}`)

    try {
      await revealPath(item.absolutePath)
    } catch (error) {
      showToast("Reveal failed", getErrorMessage(error, "Unable to reveal the local file."), "error")
    } finally {
      setPendingAction(null)
    }
  }

  const deleteItem = async (item: GalleryGridItem) => {
    setPendingAction(`delete:${item.wallpaperId}`)

    try {
      await deleteGalleryItemInService({ wallpaperId: item.wallpaperId })
      removeGalleryItem(item.wallpaperId)
      showToast("Wallpaper deleted", item.fileName)
    } catch (error) {
      showToast("Delete failed", getErrorMessage(error, "Unable to delete the local wallpaper."), "error")
    } finally {
      setPendingAction(null)
    }
  }

  const handleDeleteItem = (item: GalleryGridItem) => {
    setConfirm({
      title: "Delete wallpaper?",
      description: item.absolutePath ? `This removes ${item.fileName} from disk and the local gallery archive.` : `仅从图库移除 ${item.fileName}，已保存的文件不受影响。`,
      confirmLabel: "Delete wallpaper",
      onConfirm: () => {
        void deleteItem(item)
      },
    })
  }
  const headingBadge =
    isLoading && !gallery
      ? { label: "Loading archive", tone: "info" as const }
      : loadError
        ? { label: "Archive unavailable", tone: "error" as const }
        : galleryItems.length > 0
          ? { label: "Archive loaded", tone: "success" as const }
          : { label: "Archive empty", tone: "info" as const }

  const resetFilters = () => {
    setActiveChip("All")
    setActiveCollectionShortcut(null)
    setActiveImportGroup(null)
    setLocalQuery("")
  }

  return (
    <section className="space-y-4" id="gallery-archive" aria-label="Gallery archive">
      <PageHeading badge={headingBadge.label} badgeTone={headingBadge.tone} title="Gallery">
        {active === undefined && <ViewSwitch gallery />}
        <select
          aria-label="Sort gallery"
          className="wh-control w-auto"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="archive">Archive order</option>
          <option value="recent">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="name">File name</option>
          <option value="favorites">Favorites first</option>
        </select>
      </PageHeading>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-[1_1_240px]">
          <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
          <input
            aria-label="Search local gallery"
            className="wh-control pl-10"
            type="search"
            value={localQuery}
            placeholder="Search files and tags"
            onChange={(e) => setLocalQuery(e.target.value)}
          />
        </label>
        {filterChips.map((chip) => (
          <button
            className="wh-chip"
            key={chip}
            aria-pressed={activeChip === chip && !activeCollectionShortcut && !activeImportGroup}
            onClick={() => {
              setActiveChip(chip)
              setActiveCollectionShortcut(null)
              setActiveImportGroup(null)
            }}
          >
            {chip}
          </button>
        ))}
      </div>
      {loadError && <ErrorState message={loadError} onRetry={() => setRetry((n) => n + 1)} />}
      {isLoading && !gallery && <LoadingSkeleton grid label="Loading archived wallpapers..." />}
      {!loadError && galleryCountLabel && (
        <div className="wh-timeline flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="mr-auto">{galleryCountLabel}</span>
          {activeCollectionShortcut && (
            <button className="wh-chip" onClick={resetFilters}>
              {activeCollectionShortcut} ×
            </button>
          )}
          {timelineGroups.map(({ label, count }) => (
            <button
              className="wh-chip"
              key={label}
              disabled={!count}
              aria-label={`Open group ${label} · ${count}`}
              aria-pressed={activeImportGroup === label}
              onClick={() => {
                resetFilters()
                setActiveImportGroup(activeImportGroup === label ? null : label)
                setSelectedWallpaperId(null)
              }}
            >
              {label} · {count}
            </button>
          ))}
        </div>
      )}
      {!loadError && !isLoading && !galleryItems.length && (
        <EmptyState
          title="No archived wallpapers yet."
          action={
            <a className="text-primary" href="#/search">
              Download wallpapers from Search
            </a>
          }
        />
      )}
      {!loadError && !isLoading && galleryItems.length > 0 && !filteredGalleryItems.length && (
        <EmptyState
          title="No archived wallpapers matched the current local search."
          action={
            <Button variant="outline" onClick={resetFilters}>
              Show all wallpapers
            </Button>
          }
        />
      )}
      {!loadError && selectedItem && (
        <div className="grid min-w-0 grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_288px]">
          <GalleryGrid
            items={filteredGalleryItems}
            view={galleryView}
            selectedWallpaperId={selectedWallpaperId}
            disabled={pendingAction !== null}
            onToggleFavorite={handleToggleFavorite}
            onDownload={handleDownloadAgain}
            onSelect={(item) => setSelectedWallpaperId(item.wallpaperId)}
            onDetails={(item) => {
              setSelectedWallpaperId(item.wallpaperId)
              detail.current?.scrollIntoView?.({ block: "nearest" })
            }}
            onTag={(item) => {
              setSelectedWallpaperId(item.wallpaperId)
              setFocusedTagWallpaperId(item.wallpaperId)
            }}
          />
          <aside
            ref={detail}
            aria-label="Wallpaper detail"
            className="app-panel wh-detail min-w-0 space-y-4 p-4 xl:sticky xl:top-0"
          >
            <LocalImage
              alt={`Selected wallpaper ${selectedItem.wallpaperId}`}
              className="wh-thumbnail max-h-48 w-full object-cover"
              src={selectedItem.metadata?.thumbnailUrl ?? selectedItem.assetUrl}
            />
            <div className="space-y-1">
              <h2 title={selectedItem.fileName} className="truncate font-medium">
                {selectedItem.fileName}
              </h2>
              <p className="text-xs text-muted-foreground">
                Local asset · {(selectedItem.purity ?? "sfw").toUpperCase()} ·{" "}
                {selectedItem.category ?? "general"}
              </p>
              <p className="truncate text-xs" title={selectedItem.metadata?.resolution ?? selectedItem.relativeFilePath}>
                {selectedItem.metadata?.resolution ?? selectedItem.relativeFilePath}
              </p>
              <button
                title={selectedItem.absolutePath}
                className="max-w-full truncate text-xs text-primary"
                disabled={!canUseNativeShell || !!pendingAction}
                onClick={() => handleRevealItem(selectedItem)}
              >
                {selectedItem.absolutePath ? galleryPathLabel : "浏览器本地图库"}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedTags.map((tag) => (
                <span
                  className="max-w-full truncate rounded-md bg-card px-2 py-1 text-xs"
                  key={tag}
                  title={tag}
                >
                  {tag}
                </span>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={!!pendingAction} onClick={() => handleDownloadAgain(selectedItem)}>
                <Download />
                Download
              </Button>
              <Button
                disabled={!!pendingAction}
                variant="outline"
                onClick={() => handleToggleFavorite(selectedItem)}
              >
                <Heart className={selectedItem.isFavorite ? "fill-current" : ""} />
                {selectedItem.isFavorite ? "Unfavorite" : "Favorite"}
              </Button>
            </div>
            <form
              className="space-y-2 border-y py-3"
              onSubmit={(e) => {
                e.preventDefault()
                if (!pendingAction && hasTagDraftChanges) void handleSaveTags(selectedItem)
              }}
            >
              <label className="text-xs text-muted-foreground" htmlFor="gallery-tags">
                Tags
              </label>
              <input
                aria-label="Edit gallery tags"
                className="wh-control"
                id="gallery-tags"
                ref={tagInputRef}
                placeholder="Comma-separated tags"
                value={tagDraft}
                onChange={(e) => {
                  setTagDraft(e.target.value)
                  setTagDraftWallpaperId(selectedItem.wallpaperId)
                }}
              />
              <Button
                variant="outline"
                type="submit"
                size="sm"
                disabled={!!pendingAction || !hasTagDraftChanges}
              >
                <Tag />
                Save tags
              </Button>
            </form>
            <div className="flex flex-wrap gap-1">
              <a className="wh-chip" target="_blank" rel="noreferrer" href={selectedItem.sourceUrl}>
                <ExternalLink />
                Open source
              </a>
              <Button variant="ghost" size="sm" onClick={() => handleCopyPath(selectedItem)}>
                <Copy />
                {selectedItem.absolutePath ? "Copy path" : "Copy link"}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={!!pendingAction || !canUseNativeShell}
                onClick={() => handleRevealItem(selectedItem)}
              >
                <FolderOpen />
                Reveal
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={!!pendingAction}
                className="text-destructive"
                onClick={() => handleDeleteItem(selectedItem)}
              >
                <Trash2 />
                Delete
              </Button>
            </div>
            {!canUseNativeShell && (
              <p className="text-xs text-muted-foreground">
                Revealing local files is available in the desktop app.
              </p>
            )}
          </aside>
        </div>
      )}
    </section>
  )
}
