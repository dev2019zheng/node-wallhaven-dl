import type { DownloadListItem, DownloadWallpaperInput } from "@/application/downloads/downloads.types"
import { archive } from "./gallery-repository"
import { checkStatus, networkError } from "./http"
import { readLocal, writeLocal } from "./storage"

function sessionKey() {
  try {
    const id = sessionStorage.getItem("wallhaven.session") ?? crypto.randomUUID()
    sessionStorage.setItem("wallhaven.session", id)
    return "downloads." + id
  } catch {
    throw new Error("无法读取下载会话，请检查浏览器存储权限后重试。")
  }
}

export async function listDownloads() {
  return readLocal<DownloadListItem[]>(sessionKey(), [])
}

export async function deleteDownloadTask(taskId: string) {
  const key = sessionKey()
  writeLocal(key, readLocal<DownloadListItem[]>(key, []).filter(row => row.id !== taskId))
}

async function fetchOriginal(url: string) {
  let response: Response
  try {
    response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(90000) })
  } catch (error) {
    // Fetch exposes CORS and transport failures as the same TypeError.
    if (!(error instanceof TypeError) || !navigator.onLine) throw networkError(error)
    const tab = window.open("about:blank", "_blank")
    if (!tab) throw new Error("跨域限制或网络异常，浏览器已拦截新标签页。请在 Downloads 打开原图手动保存。")
    tab.opener = null
    tab.location.replace(url)
    throw new Error("跨域限制或网络异常，未自动下载。已在新标签页打开原图，请手动另存为。")
  }
  checkStatus(response)
  const blob = await response.blob().catch(error => { throw networkError(error) })
  if (!blob.size || !blob.type.startsWith("image/")) {
    throw new Error("未收到有效的壁纸原图，请稍后重试。")
  }
  return blob
}

function saveBlob(blob: Blob, fileName: string) {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(blob)
  link.download = fileName
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  }
}

export async function downloadWallpaper(input: DownloadWallpaperInput): Promise<DownloadListItem> {
  const key = sessionKey()
  const { wallpaperId, imageUrl, fileName, metadata, category, purity } = input
  const row: DownloadListItem = {
    id: crypto.randomUUID(), wallpaperId, sourceUrl: imageUrl, fileName, relativeFilePath: "",
    category, purity, metadata, totalBytes: metadata?.totalBytes, downloadedBytes: 0,
    createdAt: new Date().toISOString(), status: "failed",
  }
  try {
    if (!imageUrl.startsWith("https://w.wallhaven.cc/full/")) throw new Error("壁纸原图地址无效。")
    const blob = await fetchOriginal(imageUrl)
    saveBlob(blob, fileName)
    row.downloadedBytes = row.totalBytes = blob.size
    row.status = "succeeded"
  } catch (error) {
    row.failureReason = error instanceof Error ? error.message : "下载失败，请重试。"
  }
  // Re-read after awaiting the transfer so concurrent downloads retain every row.
  writeLocal(key, [row, ...readLocal<DownloadListItem[]>(key, [])])
  if (row.status === "succeeded") archive(input, true)
  return row
}
