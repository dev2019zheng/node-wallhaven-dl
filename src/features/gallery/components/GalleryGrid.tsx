import { useState } from "react"

import type { GalleryView } from "@/features/shell/ui-shell-store"

import { GalleryCard, type GalleryCardItem } from "./GalleryCard"
import { GalleryPreviewLightbox } from "./GalleryPreviewLightbox"

export type GalleryGridItem = GalleryCardItem

type GalleryGridProps = {
  items: GalleryGridItem[]
  view: GalleryView
  selectedWallpaperId?: string | null
  disabled?: boolean
  onDownload?: (item: GalleryGridItem) => void
  onDetails?: (item: GalleryGridItem) => void
  onSelect?: (item: GalleryGridItem) => void
  onTag?: (item: GalleryGridItem) => void
  onToggleFavorite?: (item: GalleryGridItem) => void
}

export function GalleryGrid({
  items,
  view,
  selectedWallpaperId,
  disabled,
  onDownload,
  onDetails,
  onSelect,
  onTag,
  onToggleFavorite,
}: GalleryGridProps) {
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewIndex, setPreviewIndex] = useState(0)

  const openPreview = (index: number) => {
    setPreviewIndex(index)
    setPreviewOpen(true)
  }
  const viewPreview = (index: number) => {
    setPreviewIndex(index)
    const item = items[index]
    if (item) {
      onSelect?.(item)
    }
  }

  return (
    <>
      <div className={view === "grid" ? "wh-grid" : "wh-list"}>
        {items.map((item, index) => (
          <GalleryCard
            disabled={disabled}
            onDownload={() => onDownload?.(item)}
            isSelected={item.wallpaperId === selectedWallpaperId}
            item={item}
            key={item.wallpaperId}
            onPreview={() => {
              onSelect?.(item)
              openPreview(index)
            }}
            onSelect={() => {
              onDetails?.(item)
            }}
            onTag={() => {
              onTag?.(item)
            }}
            onToggleFavorite={() => {
              onToggleFavorite?.(item)
            }}
            view={view}
          />
        ))}
      </div>

      <GalleryPreviewLightbox
        index={previewIndex}
        items={items}
        onClose={() => setPreviewOpen(false)}
        onView={viewPreview}
        open={previewOpen}
      />
    </>
  )
}
