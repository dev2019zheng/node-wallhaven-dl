import { Download, Heart, Maximize2, Tag } from "lucide-react"
import { LocalImage } from "@/components/local-image"
import type { GalleryItem } from "@/application/gallery/gallery.types"
import type { GalleryView } from "@/features/shell/ui-shell-store"

export type GalleryCardItem = GalleryItem & { assetUrl: string }

type GalleryCardProps = {
  item: GalleryCardItem
  view: GalleryView
  isSelected?: boolean
  disabled?: boolean
  onPreview: () => void
  onSelect?: () => void
  onTag?: () => void
  onToggleFavorite?: () => void
  onDownload?: () => void
}

export function GalleryCard({
  item,
  view,
  isSelected,
  disabled,
  onPreview,
  onSelect,
  onTag,
  onToggleFavorite,
  onDownload,
}: GalleryCardProps) {
  const { wallpaperId, fileName, assetUrl, isFavorite, createdAt, purity } = item
  return (
    <article className="wh-tile" data-selected={isSelected} data-view={view}>
      <button
        aria-label={`Preview wallpaper ${wallpaperId}`}
        className="wh-picture"
        onClick={onPreview}
        title="Preview"
      >
        <LocalImage alt={`Wallpaper ${wallpaperId}, ${fileName}`} loading="lazy" src={item.metadata?.thumbnailUrl ?? assetUrl} />
        <Maximize2 className="wh-expand" />
      </button>
      <div className="wh-overlay">
        <button className="wh-caption" title={fileName} onClick={onSelect}>
          <span>{fileName}</span>
          <span title={createdAt}>
            {purity?.toUpperCase()} · {createdAt.split(/[ T]/)[0]}
          </span>
        </button>
        <div className="wh-actions">
          <button
            title={isFavorite ? "Remove from favorites" : "Add to favorites"}
            disabled={disabled}
            aria-pressed={isFavorite}
            aria-label={`Favorite wallpaper ${wallpaperId}`}
            onClick={onToggleFavorite}
          >
            <Heart className={isFavorite ? "fill-current" : ""} />
          </button>
          <button
            title="Edit tags"
            disabled={disabled}
            aria-label={`Tag wallpaper ${wallpaperId}`}
            onClick={onTag}
          >
            <Tag />
          </button>
          <button
            title="Download again"
            disabled={disabled}
            aria-label={`Download wallpaper ${wallpaperId}`}
            onClick={onDownload}
          >
            <Download />
          </button>
        </div>
      </div>
    </article>
  )
}
