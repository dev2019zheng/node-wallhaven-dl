import { z } from "zod"
import { SearchCommandError, type SearchWallpapersResponse } from "@/application/search/search.types"
import type { SearchQuery } from "@/domain/wallhaven/models"
import { buildWallhavenQueryParams } from "@/domain/wallhaven/query-mappers"
import { checkStatus, networkError } from "./http"

export const colors = [
  "660000", "990000", "cc0000", "cc3333", "ea4c88", "993399", "663399", "333399",
  "0066cc", "0099cc", "66cccc", "77cc33", "669900", "336600", "666600", "999900",
  "cccc33", "ffff00", "ffcc33", "ff9900", "ff6600", "cc6633", "996633", "663300",
  "000000", "999999", "cccccc", "ffffff", "424153",
]

export function searchParams(filters: SearchQuery, key = "") {
  const apiKey = key.trim()
  if (filters.purity?.nsfw && !apiKey) {
    throw new SearchCommandError({ kind: "invalidRequest", message: "搜索 NSFW 需要 API Key，请在设置中填写后重试。" })
  }
  const base = filters.sorting === "toplist" ? filters : { ...filters, sorting: undefined }
  const params = new URLSearchParams(Object.entries(buildWallhavenQueryParams(base)))
  if (filters.sorting) params.set("sorting", filters.sorting)
  if (filters.sorting === "random" && filters.seed) params.set("seed", filters.seed)
  if (filters.colors) params.set("colors", filters.colors.replace(/^#/, "").toLowerCase())
  if (apiKey) params.set("apikey", apiKey)
  return params
}

const wallpaper = z.object({
  id: z.string(), url: z.url(), short_url: z.url(), views: z.number(), favorites: z.number(),
  source: z.string().nullish(), purity: z.enum(["sfw", "sketchy", "nsfw"]),
  category: z.enum(["general", "anime", "people"]),
  dimension_x: z.number(), dimension_y: z.number(), resolution: z.string(), ratio: z.string(),
  file_size: z.number(), file_type: z.string(), created_at: z.string(), colors: z.array(z.string()),
  path: z.string().startsWith("https://w.wallhaven.cc/full/"),
  thumbs: z.object({ large: z.url(), original: z.url(), small: z.url() }),
}).transform(({ short_url, dimension_x, dimension_y, file_size, file_type, created_at, source, ...rest }) => ({
  ...rest, source: source ?? "", shortUrl: short_url, dimensionX: dimension_x, dimensionY: dimension_y,
  fileSize: file_size, fileType: file_type, createdAt: created_at,
  metadata: { resolution: rest.resolution, totalBytes: file_size, thumbnailUrl: rest.thumbs.large },
}))

const responseSchema = z.object({
  data: z.array(wallpaper),
  meta: z.object({
    current_page: z.number(), last_page: z.number(), total: z.number(), per_page: z.coerce.string(),
    query: z.string().nullable().catch(null), seed: z.string().nullish(),
  }).transform(m => ({
    currentPage: m.current_page, lastPage: m.last_page, total: m.total, perPage: m.per_page,
    query: m.query, seed: m.seed ?? null,
  })),
})

// Some Wallhaven responses omit Access-Control-Allow-Origin. Avoid spending two
// requests per page once the same-origin endpoint has proved necessary.
let useRelay = false
async function request(params: URLSearchParams) {
  const options = { cache: "no-store", credentials: "omit", redirect: "error" } as const
  if (!useRelay) {
    try {
      return await fetch(`https://wallhaven.cc/api/v1/search?${params}`, {
        ...options, signal: AbortSignal.timeout(20000),
      })
    } catch (error) {
      if (!(error instanceof TypeError) || !navigator.onLine) throw error
    }
  }
  const response = await fetch("/api/wallhaven/search", {
    ...options, method: "POST", body: params, signal: AbortSignal.timeout(20000),
  })
  if (response.ok && response.headers.get("content-type")?.includes("application/json")) useRelay = true
  return response
}

export async function searchWallpapers(filters: SearchQuery, key?: string): Promise<SearchWallpapersResponse> {
  const params = searchParams(filters, key)
  try {
    const response = await request(params)
    checkStatus(response)
    return responseSchema.parse(await response.json())
  } catch (error) {
    if (error instanceof SearchCommandError) throw error
    if (error instanceof SyntaxError || error instanceof z.ZodError) {
      throw new SearchCommandError({ kind: "decode", message: "Wallhaven 返回的数据格式异常，请稍后重试。" })
    }
    throw networkError(error)
  }
}
