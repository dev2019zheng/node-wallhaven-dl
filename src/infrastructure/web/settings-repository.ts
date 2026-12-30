import type { DownloadDirectorySettings, SettingsPreferences } from "@/application/settings/settings.types"
import { readLocal, writeLocal } from "./storage"
import { searchWallpapers } from "./search-repository"

export const defaultSettingsPreferences: SettingsPreferences = {
  launchAtLogin: false, confirmBeforeDelete: true, telemetryEnabled: false, cacheSizeBytes: 0,
}

export async function loadDownloadDirectorySettings(): Promise<DownloadDirectorySettings> {
  return {
    managedByBrowser: true,
    customDirectoryPath: "",
    defaultDirectoryPath: "浏览器下载目录",
    effectiveDirectoryPath: "浏览器下载目录",
    isUsingDefaultDirectory: true,
  }
}
export const saveDownloadDirectorySettings = loadDownloadDirectorySettings
export const loadNetworkProxySettings = async () => null
export const saveNetworkProxySettings = loadNetworkProxySettings

export async function loadUserPreferences() {
  return readLocal("preferences", defaultSettingsPreferences)
}

export async function saveUserPreferences(value: SettingsPreferences) {
  writeLocal("preferences", value)
  return value
}

export async function loadStoredWallhavenKey() {
  return readLocal("apiKey", "")
}

export async function saveStoredWallhavenKey(key: string) {
  writeLocal("apiKey", key.trim())
}

export async function diagnoseWallhavenAccess({ apiKey }: { apiKey?: string }) {
  const { meta } = await searchWallpapers({ page: 1 }, apiKey)
  return { usesProxy: false, authenticated: Boolean(apiKey), total: meta.total }
}
