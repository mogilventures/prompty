import { AlertTriangle } from "lucide-react";

export function GenerationErrorBanner({ message }: { message?: string }) {
  if (!message) return null;

  return (
    <div
      role="alert"
      data-testid="generation-error-banner"
      className="flex items-start gap-2 border-2 border-destructive bg-destructive/10 p-3 text-left text-sm text-foreground"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{message}</span>
    </div>
  );
}
