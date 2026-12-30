import { describe, expect, it, vi } from "vitest"
import { downloadWallpaper, listDownloads } from "./download-repository"

describe("web download repository", () => {
  it("records failed downloads with an explicit reason", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("cors")))
    vi.stubGlobal("navigator", { onLine: true })
    vi.stubGlobal("open", vi.fn())
    const result = await downloadWallpaper({
      wallpaperId: "abc123", imageUrl: "https://w.wallhaven.cc/full/ab/wallhaven-abc123.jpg",
      fileName: "wallhaven-abc123.jpg", metadata: { resolution: "1920x1080", thumbnailUrl: "https://th.wallhaven.cc/lg/ab/abc123.jpg", totalBytes: 10 },
    })
    expect(result.status).toBe("failed")
    expect(result.failureReason).toMatch(/新标签页|跨域/)
    expect((await listDownloads())[0]?.wallpaperId).toBe("abc123")
    vi.unstubAllGlobals()
  })
})
