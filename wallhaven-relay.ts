import type { Connect, Plugin } from "vite"

// Only the search endpoint needs a CORS fallback. Keep keys out of access
// logs, reject redirects and never forward browser cookies or other headers.
const relay: Connect.NextHandleFunction = async (req, res, next) => {
  if (req.url !== "/api/wallhaven/search") return next()
  res.setHeader("Cache-Control", "no-store")
  if (req.method !== "POST" || !req.headers["content-type"]?.startsWith("application/x-www-form-urlencoded")
      || (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")) {
    res.writeHead(400).end()
    return
  }
  try {
    let body = ""
    for await (const chunk of req) {
      body += chunk
      if (body.length > 8192) {
        res.writeHead(413).end()
        return
      }
    }
    const url = new URL("https://wallhaven.cc/api/v1/search")
    url.search = new URLSearchParams(body).toString()
    const upstream = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(18000) })
    if (!upstream.ok) {
      res.writeHead(upstream.status).end()
      return
    }
    const data = await upstream.json()
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(data))
  } catch {
    res.writeHead(502).end()
  }
}

export const wallhavenRelay: Plugin = {
  name: "wallhaven-search",
  configureServer(server) { server.middlewares.use(relay) },
  configurePreviewServer(server) { server.middlewares.use(relay) },
}
