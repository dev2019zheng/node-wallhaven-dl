import { isTauri } from "./runtime"
import * as nativeDownloads from "./tauri/download-repository"
import * as nativeEvents from "./tauri/download-events"
import * as nativeGallery from "./tauri/gallery-repository"
import * as nativeMedia from "./tauri/media-repository"
import * as nativeSearch from "./tauri/search-repository"
import * as nativeSettings from "./tauri/settings-repository"
import * as webDownloads from "./web/download-repository"
import * as webGallery from "./web/gallery-repository"
import * as webSearch from "./web/search-repository"
import * as webSettings from "./web/settings-repository"
import { SEARCH_SORTINGS, VALID_SORTINGS, type SearchQuery } from "@/domain/wallhaven/models"

const desktop = isTauri()
export const downloads = desktop ? nativeDownloads : webDownloads
export const gallery = desktop ? nativeGallery : webGallery
export const settings = desktop ? nativeSettings : webSettings
export const media = desktop ? nativeMedia : { loadRemoteImageObjectUrl: async (url: string) => url }

// Browser transfers resolve in the queue provider and have no native event stream.
const noEvents = async () => () => {}
export const downloadEvents = desktop ? nativeEvents : {
  listenForDownloadStatusEvents: noEvents,
  listenForDownloadProgressEvents: noEvents,
}

export const searchOptions = {
  sorts: desktop ? VALID_SORTINGS : SEARCH_SORTINGS,
  colors: desktop ? [] : webSearch.colors,
  canFavoriteDirectly: !desktop,
}

export async function searchWallpapers(filters: SearchQuery) {
  if (!desktop) return webSearch.searchWallpapers(filters, await webSettings.loadStoredWallhavenKey())
  const key = await nativeSettings.loadStoredWallhavenKey().catch(() => "")
  if (filters.sorting === "toplist") return nativeSearch.searchWallpapers(filters, key)
  if (filters.sorting && filters.sorting !== "date_added") throw new Error("Unsupported sorting")
  return nativeSearch.searchWallpapers({ ...filters, sorting: filters.sorting }, key)
}
