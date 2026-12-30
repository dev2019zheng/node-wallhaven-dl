import { useUiShellStore } from "@/features/shell/ui-shell-store";
import { useState } from "react";

import type { SearchWallpaper } from "@/application/search/search.types";

import { SearchPreviewLightbox } from "./SearchPreviewLightbox";
import { WallpaperCard } from "./WallpaperCard";

const emptyDownloadingWallpaperIds = new Set<string>();

type WallpaperGridProps = {
  wallpapers: SearchWallpaper[];
  onFavorite?: (wallpaper: SearchWallpaper) => void;
  onDownload?: (wallpaper: SearchWallpaper, favorite: boolean) => void;
  onToggleSelection?: (wallpaperId: string, checked: boolean) => void;
  downloadingWallpaperIds?: ReadonlySet<string>;
  selectedWallpaperIds?: ReadonlySet<string>;
  selectionDisabled?: boolean;
};

export function WallpaperGrid({
  wallpapers,
  onDownload,
  onFavorite,
  onToggleSelection,
  downloadingWallpaperIds = emptyDownloadingWallpaperIds,
  selectedWallpaperIds = emptyDownloadingWallpaperIds,
  selectionDisabled = false,
}: WallpaperGridProps) {
  const view = useUiShellStore((s) => s.searchView);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);

  return (
    <>
      <div className={view === "grid" ? "wh-grid" : "wh-list"}>
        {wallpapers.map((wallpaper, index) => (
          <WallpaperCard
            isDownloading={downloadingWallpaperIds.has(wallpaper.id)}
            isSelected={selectedWallpaperIds.has(wallpaper.id)}
            isSelectionDisabled={selectionDisabled}
            key={wallpaper.id}
            onFavorite={onFavorite && (() => onFavorite(wallpaper))}
            onDownload={
              onDownload
                ? (favorite) => {
                    onDownload(wallpaper, favorite);
                  }
                : undefined
            }
            onPreview={() => {
              setPreviewIndex(index);
              setPreviewOpen(true);
            }}
            onToggleSelection={
              onToggleSelection
                ? (checked) => {
                    onToggleSelection(wallpaper.id, checked);
                  }
                : undefined
            }
            wallpaper={wallpaper}
          />
        ))}
      </div>

      <SearchPreviewLightbox
        index={previewIndex}
        onClose={() => setPreviewOpen(false)}
        onView={setPreviewIndex}
        open={previewOpen}
        wallpapers={wallpapers}
      />
    </>
  );
}
