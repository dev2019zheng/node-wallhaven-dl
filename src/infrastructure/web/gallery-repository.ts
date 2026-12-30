import type { DownloadWallpaperInput } from "@/application/downloads/downloads.types"
import type {
  DeleteGalleryItemInput, GalleryItem, GalleryListRequest, SetGalleryFavoriteInput, UpdateGalleryTagsInput,
} from "@/application/gallery/gallery.types"
import { readLocal, writeLocal } from "./storage"

function items() {
  return readLocal<GalleryItem[]>("gallery", [])
}

// The grid searches and sorts its loaded items locally, including records past page one.
export async function listGalleryItems({ pageSize }: GalleryListRequest) {
  const all = items()
  return { items: all, total: all.length, page: 1, pageSize: Math.max(pageSize, all.length) }
}

export function archive(input: DownloadWallpaperInput, downloaded: boolean) {
  const all = items()
  const previous = all.find(item => item.wallpaperId === input.wallpaperId)
  const item: GalleryItem = {
    wallpaperId: input.wallpaperId,
    fileName: input.fileName,
    sourceUrl: input.imageUrl,
    absolutePath: "",
    relativeFilePath: "",
    metadata: input.metadata,
    category: input.category ?? null,
    purity: input.purity ?? null,
    createdAt: previous?.createdAt ?? new Date().toISOString(),
    tags: previous?.tags ?? [],
    isFavorite: !downloaded || Boolean(previous?.isFavorite),
    downloaded: downloaded || Boolean(previous?.downloaded),
  }
  writeLocal("gallery", [item, ...all.filter(row => row.wallpaperId !== item.wallpaperId)])
  return item
}

function update(id: string, patch: Partial<GalleryItem>) {
  const all = items()
  const item = all.find(row => row.wallpaperId === id)
  if (!item) throw new Error("图库中找不到这张壁纸，请刷新后重试。")
  Object.assign(item, patch)
  writeLocal("gallery", all.filter(row => row.downloaded || row.isFavorite))
  return item
}

export async function setGalleryFavorite({ wallpaperId, isFavorite, wallpaper }: SetGalleryFavoriteInput) {
  if (wallpaper && isFavorite) return archive(wallpaper, false)
  return update(wallpaperId, { isFavorite })
}

export async function updateGalleryTags({ wallpaperId, tags }: UpdateGalleryTagsInput) {
  return update(wallpaperId, { tags })
}

export async function deleteGalleryItem({ wallpaperId }: DeleteGalleryItemInput) {
  writeLocal("gallery", items().filter(item => item.wallpaperId !== wallpaperId))
  return { wallpaperId }
}
