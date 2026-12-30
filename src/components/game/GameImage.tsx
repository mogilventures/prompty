import { useState, type ImgHTMLAttributes } from "react";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { isValidVotableImage } from "../../../convex/lib/gameLogic";

const FAILED_LABEL = "Image failed to generate";

interface GameImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  error?: string;
  compact?: boolean;
}

export function GameImage({
  src,
  alt,
  error,
  compact = false,
  className,
  onError,
  ...props
}: GameImageProps) {
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);

  if (!isValidVotableImage({ imageUrl: src, error }) || brokenSrc === src) {
    return (
      <div
        role="img"
        aria-label={`${FAILED_LABEL}: ${alt}`}
        data-testid="image-error-tile"
        className={cn(
          "flex flex-col items-center justify-center gap-2 overflow-hidden border-2 border-dashed border-destructive bg-muted p-2 text-center text-foreground",
          className
        )}
      >
        <ImageOff
          className={cn("shrink-0 text-destructive", compact ? "h-1/2 w-1/2" : "h-8 w-8")}
          aria-hidden="true"
        />
        {!compact && (
          <span className="text-sm font-medium leading-tight" aria-hidden="true">
            {FAILED_LABEL}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      {...props}
      src={src}
      alt={alt}
      className={className}
      onError={(event) => {
        setBrokenSrc(src);
        onError?.(event);
      }}
    />
  );
}
