import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { useReducedMotion } from "framer-motion";
import { GameImage } from "@/components/game/GameImage";
import { IMAGE_OUTLINE } from "@/lib/imageOutline";
import { cn } from "@/lib/utils";

const MOSAIC_SIZES = [8, 16, 32, 64];
const MOSAIC_STEP_MS = 110;

function drawMosaic(canvas: HTMLCanvasElement, image: HTMLImageElement, size: number): boolean {
  const context = canvas.getContext("2d");
  const crop = Math.min(image.naturalWidth, image.naturalHeight);
  if (!context || crop === 0) return false;
  try {
    canvas.width = size;
    canvas.height = size;
    context.drawImage(
      image,
      (image.naturalWidth - crop) / 2,
      (image.naturalHeight - crop) / 2,
      crop,
      crop,
      0,
      0,
      size,
      size
    );
    return true;
  } catch {
    return false;
  }
}

interface PixelDevelopImageProps {
  src: string;
  alt: string;
  error?: string;
  className?: string;
}

export function PixelDevelopImage({ src, alt, error, className }: PixelDevelopImageProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [isDeveloped, setIsDeveloped] = useState(false);

  useEffect(() => {
    if (!loadedImage || reduceMotion || !canvasRef.current) return;
    const canvas = canvasRef.current;
    if (!drawMosaic(canvas, loadedImage, MOSAIC_SIZES[0])) {
      setIsDeveloped(true);
      return;
    }
    const timers = MOSAIC_SIZES.slice(1).map((size, index) =>
      setTimeout(() => drawMosaic(canvas, loadedImage, size), (index + 1) * MOSAIC_STEP_MS)
    );
    timers.push(
      setTimeout(() => setIsDeveloped(true), MOSAIC_SIZES.length * MOSAIC_STEP_MS)
    );
    return () => timers.forEach(clearTimeout);
  }, [loadedImage, reduceMotion]);

  const isSharp = loadedImage !== null && (reduceMotion || isDeveloped);

  return (
    <div
      className={cn("relative aspect-square overflow-hidden bg-muted", className)}
      data-testid="pixel-develop-image"
    >
      <GameImage
        src={src}
        alt={alt}
        error={error}
        className="h-full w-full object-cover"
        style={{
          opacity: isSharp ? 1 : 0,
          transition: `opacity ${MOSAIC_STEP_MS}ms ease-out`,
        }}
        onLoad={(event: SyntheticEvent<HTMLImageElement>) => setLoadedImage(event.currentTarget)}
      />
      {!reduceMotion && loadedImage && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full [image-rendering:pixelated]"
          style={{
            opacity: isDeveloped ? 0 : 1,
            transition: `opacity ${MOSAIC_STEP_MS}ms ease-out`,
          }}
        />
      )}
      <span
        aria-hidden="true"
        className={cn("pointer-events-none absolute inset-0 rounded-[inherit]", IMAGE_OUTLINE)}
      />
    </div>
  );
}
