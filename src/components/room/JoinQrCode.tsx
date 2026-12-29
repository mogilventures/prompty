import { useMemo } from "react";
import { generateQrCode, qrMatrixToSvgPath } from "@/lib/qrCode";

export function JoinQrCode({
  url,
  label,
  className,
}: {
  url: string;
  label: string;
  className?: string;
}) {
  const qr = useMemo(() => {
    try {
      return qrMatrixToSvgPath(generateQrCode(url, "M").matrix, 4);
    } catch {
      return null;
    }
  }, [url]);

  if (!qr) return null;

  return (
    <svg
      viewBox={`0 0 ${qr.viewBoxSize} ${qr.viewBoxSize}`}
      className={className}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
    >
      <rect width={qr.viewBoxSize} height={qr.viewBoxSize} fill="#ffffff" />
      <path d={qr.path} fill="#0a0a0a" />
    </svg>
  );
}
