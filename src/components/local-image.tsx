import { useState, type ImgHTMLAttributes } from "react";
import { ImageOff } from "lucide-react";

export function LocalImage({ src, alt, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const [loaded, setLoaded] = useState<string>();
  const [failed, setFailed] = useState<string>();
  if (failed === src) {
    return (
      <span
        role="img"
        aria-label={`${alt} unavailable`}
        className="grid size-full place-items-center text-muted-foreground"
      >
        <ImageOff />
      </span>
    );
  }
  return (
    <img
      {...props}
      src={src}
      alt={alt}
      data-load-state={loaded === src ? "loaded" : "loading"}
      onLoad={() => setLoaded(src)}
      onError={() => setFailed(src)}
    />
  );
}
