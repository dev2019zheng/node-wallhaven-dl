import { Download, Heart, Maximize2 } from "lucide-react";
import type { SearchWallpaper } from "@/application/search/search.types";
import { ProxiedImage } from "@/components/proxied-image";

type WallpaperCardProps = {
  wallpaper: SearchWallpaper;
  onFavorite?: () => void;
  onDownload?: (favorite: boolean) => void;
  onPreview: () => void;
  onToggleSelection?: (checked: boolean) => void;
  isDownloading?: boolean;
  isSelected?: boolean;
  isSelectionDisabled?: boolean;
};

export function WallpaperCard({
  wallpaper,
  onDownload,
  onFavorite,
  onPreview,
  onToggleSelection,
  isDownloading,
  isSelected,
  isSelectionDisabled,
}: WallpaperCardProps) {
  const { id, category, resolution, ratio, views, favorites } = wallpaper;
  return (
    <article className="wh-tile" data-selected={isSelected}>
      <button
        className="wh-picture"
        aria-label={`Preview wallpaper ${id}`}
        onClick={onPreview}
        title="Preview"
      >
        <ProxiedImage
          alt={`Wallpaper ${id}, ${category}, ${resolution}`}
          loading="lazy"
          src={wallpaper.thumbs.large}
        />
        <Maximize2 className="wh-expand" />
      </button>
      {onToggleSelection && (
        <label className="wh-check" title="Select">
          <input
            type="checkbox"
            aria-label={`Select wallpaper ${id}`}
            checked={isSelected}
            disabled={isSelectionDisabled}
            onChange={(event) => onToggleSelection(event.target.checked)}
          />
        </label>
      )}
      <div className="wh-overlay">
        <button
          className="wh-caption"
          onClick={onPreview}
          title={`${id} · ${resolution} · ${ratio} · ${category}`}
        >
          <span className="sr-only">Open card details for wallpaper {id}</span>
          <span>{resolution}</span>
          <span>
            {ratio} · {category}
          </span>
          <span className="sr-only">
            <span>{favorites}</span> <span>Favorites</span> <span>{views}</span> <span>Views</span>
          </span>
        </button>
        {onDownload && (
          <div className="wh-actions">
            <button
              aria-label={onFavorite ? `Favorite wallpaper ${id}` : `Download and favorite wallpaper ${id}`}
              title={onFavorite ? "Add to Gallery favorites" : "Download and add to Gallery favorites"}
              disabled={isDownloading}
              onClick={onFavorite ?? (() => onDownload(true))}
            >
              <Heart />
            </button>
            <button
              aria-label={`Download wallpaper ${id}`}
              title={isDownloading ? "Downloading" : "Download"}
              disabled={isDownloading}
              onClick={() => onDownload(false)}
            >
              <Download />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
