export function readLocal<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem("wallhaven." + key)
    return value === null ? fallback : JSON.parse(value)
  } catch {
    throw new Error("浏览器本地数据读取失败，请检查网站存储权限后重试。")
  }
}

export function writeLocal(key: string, value: unknown) {
  try {
    localStorage.setItem("wallhaven." + key, JSON.stringify(value))
  } catch {
    throw new Error("浏览器本地保存失败，请检查存储权限和剩余空间后重试。")
  }
}
