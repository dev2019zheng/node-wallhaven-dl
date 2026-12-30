import { describe, expect, it, vi } from "vitest"
import { searchParams, searchWallpapers } from "./search-repository"

describe("web search repository", () => {
  it("maps Wallhaven parameters and key", () => {
    const params = searchParams({
      categories: "general",
      purity: { sfw: true, sketchy: false, nsfw: false },
      sorting: "toplist",
      topRange: "1M",
      q: "ocean",
      page: 2,
      atLeast: "1920x1080",
      ratios: "16x9",
      colors: "#0066cc",
    }, " local-key ")
    expect(Object.fromEntries(params)).toEqual({
      categories: "100", purity: "100", sorting: "toplist", topRange: "1M", order: "desc",
      q: "ocean", page: "2", atleast: "1920x1080", ratios: "16x9", colors: "0066cc", apikey: "local-key",
    })
  })

  it("requires a key for NSFW", () => {
    expect(() => searchParams({ purity: { sfw: false, sketchy: false, nsfw: true } })).toThrow(/API Key/)
  })

  it("maps upstream 429 into a Chinese retryable error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 429 })))
    await expect(searchWallpapers({ q: "ocean" })).rejects.toThrow(/429/)
    vi.unstubAllGlobals()
  })
})
