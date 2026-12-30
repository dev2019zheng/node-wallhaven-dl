import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react"
import { useEffect, type MouseEvent } from "react"

import type { SearchWallpaper } from "@/application/search/search.types"
import { useModal } from "@/components/use-modal"
import { ProxiedImage } from "@/components/proxied-image"

type SearchPreviewLightboxProps = {
  wallpapers: SearchWallpaper[]
  index: number
  open: boolean
  onClose: () => void
  onView: (index: number) => void
}

export function SearchPreviewLightbox({
  wallpapers,
  index,
  open,
  onClose,
  onView,
}: SearchPreviewLightboxProps) {
  const dialog = useModal(open)
  const wallpaper = wallpapers[index]
  const canGoPrevious = index > 0
  const canGoNext = index < wallpapers.length - 1
  const handleBackdropMouseDown = (event: MouseEvent<HTMLElement>) => {
    if (event.target === event.currentTarget) {
      onClose()
    }
  }

  useEffect(() => {
    if (!open) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose()
      }

      if (event.key === "ArrowLeft" && canGoPrevious) {
        onView(index - 1)
      }

      if (event.key === "ArrowRight" && canGoNext) {
        onView(index + 1)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [canGoNext, canGoPrevious, index, onClose, onView, open])

  if (!open || !wallpaper) {
    return null
  }

  return (
    <dialog
      ref={dialog}
      aria-label={`Preview wallpaper ${wallpaper.id}`}
      aria-modal="true"
      className="wh-dialog wh-preview"
      data-testid="lightbox"
      role="dialog"
    >
      <div className="flex items-center justify-between px-4">
        <div className="min-w-0">
          <p title={wallpaper.id} className="truncate font-semibold">
            {wallpaper.id}
          </p>
          <p className="mt-1 text-xs font-medium ">
            {wallpaper.resolution} · {(wallpaper.fileSize / 1024 / 1024).toFixed(1)} MB ·{" "}
            {wallpaper.purity.toUpperCase()}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <a
            aria-label={`Open Wallhaven page for wallpaper ${wallpaper.id}`}
            className="wh-icon-button h-10 w-10"
            href={wallpaper.url}
            rel="noreferrer"
            target="_blank"
            title="Open Wallhaven page"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
          <button
            data-initial-focus
            title="Close preview"
            aria-label="Close preview"
            className="wh-icon-button h-10 w-10"
            onClick={onClose}
            type="button"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        className="grid min-h-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-2 py-4"
        data-testid="lightbox-stage"
        onMouseDown={handleBackdropMouseDown}
      >
        <button
          title="Previous wallpaper"
          aria-label="Previous wallpaper"
          className="wh-icon-button h-12 w-12 justify-self-center disabled:cursor-not-allowed disabled:opacity-40"
          disabled={!canGoPrevious}
          onClick={() => onView(index - 1)}
          type="button"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <div
          className="flex h-full min-h-0 items-center justify-center relative overflow-hidden rounded-lg"
          data-testid="lightbox-image-backdrop"
          onMouseDown={handleBackdropMouseDown}
        >
          <ProxiedImage
            key={wallpaper.id}
            alt={`Wallpaper ${wallpaper.id}, ${wallpaper.category}, ${wallpaper.resolution}`}
            className="max-h-full max-w-full object-contain"
            src={wallpaper.path}
          />
        </div>

        <button
          title="Next wallpaper"
          aria-label="Next wallpaper"
          className="wh-icon-button h-12 w-12 justify-self-center disabled:cursor-not-allowed disabled:opacity-40"
          disabled={!canGoNext}
          onClick={() => onView(index + 1)}
          type="button"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className="flex items-center justify-between gap-4 px-4">
        <p title={wallpaper.path} className="min-w-0 truncate text-xs font-medium">
          {wallpaper.path}
        </p>
        <p className="shrink-0 text-xs font-semibold">
          {index + 1} / {wallpapers.length}
        </p>
      </div>
    </dialog>
  )
}
