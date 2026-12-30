export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window && Boolean(window.__TAURI_INTERNALS__)
}
