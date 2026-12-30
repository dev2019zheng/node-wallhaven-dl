import { SearchCommandError } from "@/application/search/search.types"

export function checkStatus(response: Response) {
  if (response.ok) return
  const statusCode = response.status
  const message = statusCode === 401 ? "API Key 无效（401），请在设置中修改或清除后重试。"
    : statusCode === 429 ? "请求过于频繁（429），请稍后重试。"
    : statusCode === 502 || statusCode === 504 ? "连接 Wallhaven 失败，请检查网络后重试。"
    : `Wallhaven 请求失败（${statusCode}），请稍后重试。`
  throw new SearchCommandError({ kind: "upstreamStatus", statusCode, message })
}

export function networkError(error: unknown) {
  const timeout = error instanceof Error && error.name === "TimeoutError"
  return new SearchCommandError({
    kind: timeout ? "timeout" : "network",
    message: timeout ? "请求超时，请稍后重试。" : "网络连接失败，请检查网络或跨域限制后重试。",
  })
}
