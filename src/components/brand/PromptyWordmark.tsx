import { cn } from "@/lib/utils";

const LETTER_PIXELS =
  "M0 0h6v1h-6zM0 1h2v1h-2zM5 1h2v1h-2zM0 2h2v1h-2zM5 2h2v1h-2zM0 3h2v1h-2zM5 3h2v1h-2zM0 4h6v1h-6zM0 5h2v1h-2zM0 6h2v1h-2zM8 0h6v1h-6zM8 1h2v1h-2zM13 1h2v1h-2zM8 2h2v1h-2zM13 2h2v1h-2zM8 3h2v1h-2zM12 3h3v1h-3zM8 4h5v1h-5zM8 5h2v1h-2zM11 5h3v1h-3zM8 6h2v1h-2zM12 6h3v1h-3zM17 0h5v1h-5zM16 1h2v1h-2zM21 1h2v1h-2zM16 2h2v1h-2zM21 2h2v1h-2zM16 3h2v1h-2zM21 3h2v1h-2zM16 4h2v1h-2zM21 4h2v1h-2zM16 5h2v1h-2zM21 5h2v1h-2zM17 6h5v1h-5zM24 0h2v1h-2zM29 0h2v1h-2zM24 1h3v1h-3zM28 1h3v1h-3zM24 2h7v1h-7zM24 3h2v1h-2zM27 3h1v1h-1zM29 3h2v1h-2zM24 4h2v1h-2zM27 4h1v1h-1zM29 4h2v1h-2zM24 5h2v1h-2zM29 5h2v1h-2zM24 6h2v1h-2zM29 6h2v1h-2zM32 0h6v1h-6zM32 1h2v1h-2zM37 1h2v1h-2zM32 2h2v1h-2zM37 2h2v1h-2zM32 3h2v1h-2zM37 3h2v1h-2zM32 4h6v1h-6zM32 5h2v1h-2zM32 6h2v1h-2zM41 0h6v1h-6zM43 1h2v1h-2zM43 2h2v1h-2zM43 3h2v1h-2zM43 4h2v1h-2zM43 5h2v1h-2zM43 6h2v1h-2zM49 0h2v1h-2zM53 0h2v1h-2zM49 1h2v1h-2zM53 1h2v1h-2zM49 2h2v1h-2zM53 2h2v1h-2zM50 3h4v1h-4zM51 4h2v1h-2zM51 5h2v1h-2zM51 6h2v1h-2z";

export function PromptyWordmark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 55 7"
      role="img"
      aria-label="Prompty"
      fill="currentColor"
      shapeRendering="crispEdges"
      className={cn("h-4 w-auto", className)}
    >
      <path d={LETTER_PIXELS} />
    </svg>
  );
}
