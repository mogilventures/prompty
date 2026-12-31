import { Bot } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function BotBadge() {
  return (
    <Badge
      variant="outline"
      className="shrink-0 gap-1 border-warning/60 bg-warning/20 px-2 text-foreground"
    >
      <Bot className="h-2.5 w-2.5" aria-hidden="true" />
      BOT
    </Badge>
  );
}
