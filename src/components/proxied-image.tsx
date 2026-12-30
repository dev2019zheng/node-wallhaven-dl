import type { ImgHTMLAttributes, SyntheticEvent } from "react"
import { useEffect, useState } from "react"

import { media } from "@/infrastructure/repositories"

type ProxiedImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src: string
}

const imagePlaceholderSrc =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 9'%3E%3C/svg%3E"

export function ProxiedImage({ src, alt, onError, onLoad, ...props }: ProxiedImageProps) {
  const [resolvedSrc, setResolvedSrc] = useState(imagePlaceholderSrc)
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "error">("loading")

  useEffect(() => {
    let isActive = true
    let objectUrl: string | null = null

    setResolvedSrc(imagePlaceholderSrc)
    setLoadState("loading")
    media.loadRemoteImageObjectUrl(src)
      .then((nextObjectUrl) => {
        objectUrl = nextObjectUrl
        if (isActive) {
          setResolvedSrc(nextObjectUrl)
        } else if (nextObjectUrl.startsWith("blob:")) {
          URL.revokeObjectURL(nextObjectUrl)
        }
      })
      .catch(() => {
        if (isActive) {
          setResolvedSrc(imagePlaceholderSrc)
          setLoadState("error")
        }
      })

    return () => {
      isActive = false
      if (objectUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [src])

  const handleImageError = (event: SyntheticEvent<HTMLImageElement, Event>) => {
    if (resolvedSrc !== imagePlaceholderSrc) {
      setResolvedSrc(imagePlaceholderSrc)
      setLoadState("error")
    }

    onError?.(event)
  }

  return (
    <>
      <img
        {...props}
        alt={alt}
        data-load-state={loadState}
        onLoad={(event) => {
          if (resolvedSrc === imagePlaceholderSrc) return
          setLoadState("loaded")
          onLoad?.(event)
        }}
        onError={handleImageError}
        src={resolvedSrc}
      />
      {loadState === "error" && (
        <span className="absolute inset-0 grid place-items-center text-xs">Image unavailable</span>
      )}
    </>
  )
}
