import React from "react";
import { Check, Sparkles } from "lucide-react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  PROMPT_PACKS,
  PROMPT_PACK_PRESETS,
  type PromptPackCategory,
  type PromptPackPreset,
  isValidPromptPackCategory,
} from "../../../../convex/lib/promptPacks";

export interface PromptPackPickerProps {
  /** Selected categories. An empty array means "All Packs". */
  value: ReadonlyArray<string>;
  onChange: (categories: PromptPackCategory[]) => void;
  disabled?: boolean;
  className?: string;
}

function normalizeSelected(value: ReadonlyArray<string>): PromptPackCategory[] {
  const seen = new Set<PromptPackCategory>();
  const result: PromptPackCategory[] = [];
  for (const item of value) {
    if (isValidPromptPackCategory(item) && !seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result.length === PROMPT_PACKS.length ? [] : result;
}

function matchesPreset(
  selected: ReadonlyArray<PromptPackCategory>,
  preset: PromptPackPreset
): boolean {
  if (preset.categories.length === 0) {
    return selected.length === 0;
  }
  if (selected.length !== preset.categories.length) {
    return false;
  }
  const selectedSet = new Set(selected);
  return preset.categories.every((category) => selectedSet.has(category));
}

export const PromptPackPicker: React.FC<PromptPackPickerProps> = ({
  value,
  onChange,
  disabled = false,
  className,
}) => {
  const selected = normalizeSelected(value);
  const isAllMode = selected.length === 0;
  const selectedSet = new Set(selected);

  const activePackCount = isAllMode ? PROMPT_PACKS.length : selected.length;
  const activePromptCount = isAllMode
    ? PROMPT_PACKS.reduce((sum, pack) => sum + pack.cardCount, 0)
    : PROMPT_PACKS.filter((pack) => selectedSet.has(pack.id)).reduce(
        (sum, pack) => sum + pack.cardCount,
        0
      );

  const handleToggleCategory = (category: PromptPackCategory) => {
    if (disabled) return;

    if (isAllMode) {
      onChange([category]);
      return;
    }

    if (selectedSet.has(category)) {
      const next = selected.filter((item) => item !== category);
      // Clearing the last selected pack returns cleanly to All Mix.
      onChange(next);
      return;
    }

    const next = [...selected, category];
    onChange(next.length === PROMPT_PACKS.length ? [] : next);
  };

  const handleApplyPreset = (preset: PromptPackPreset) => {
    if (disabled) return;
    onChange([...preset.categories]);
  };

  return (
    <div className={cn("space-y-3", className)} data-testid="prompt-pack-picker">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-display tracking-wide flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
          Prompt Packs
        </Label>
        <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
          {isAllMode
            ? `All ${activePackCount} packs · ${activePromptCount} prompts`
            : `${activePackCount} ${activePackCount === 1 ? "pack" : "packs"} · ${activePromptCount} prompts`}
        </span>
      </div>

      {/* Quick Presets */}
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Prompt pack presets">
        {PROMPT_PACK_PRESETS.map((preset) => {
          const isActive = matchesPreset(selected, preset);
          return (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              aria-pressed={isActive}
              onClick={() => handleApplyPreset(preset)}
              className={cn(
                "px-2.5 py-2 text-left rounded-none border-2 transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                isActive
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background text-foreground border-border hover:border-foreground/70",
                disabled && "opacity-50 cursor-not-allowed active:scale-100"
              )}
              data-testid={`pack-preset-${preset.id}`}
            >
              <div className="text-[11px] font-display leading-tight flex items-center justify-between gap-1">
                <span className="truncate">{preset.label}</span>
                {isActive && <Check className="w-3 h-3 shrink-0" strokeWidth={2.5} aria-hidden="true" />}
              </div>
              <div
                className={cn(
                  "text-[10px] mt-1 leading-snug line-clamp-1",
                  isActive ? "text-primary-foreground/85" : "text-muted-foreground"
                )}
              >
                {preset.description}
              </div>
            </button>
          );
        })}
      </div>

      {/* Individual Pack Toggles */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="group" aria-label="Individual prompt packs">
        {PROMPT_PACKS.map((pack) => {
          const isSelected = !isAllMode && selectedSet.has(pack.id);
          return (
            <button
              key={pack.id}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => handleToggleCategory(pack.id)}
              title={pack.description}
              className={cn(
                "px-2.5 py-2 text-left rounded-none border-2 transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                isSelected
                  ? "bg-primary/15 text-foreground border-primary"
                  : isAllMode
                    ? "bg-secondary/40 text-foreground/90 border-border/80 hover:border-foreground/70"
                    : "bg-background text-muted-foreground border-border hover:border-foreground/60 hover:text-foreground",
                disabled && "opacity-50 cursor-not-allowed active:scale-100"
              )}
              data-testid={`pack-chip-${pack.id}`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold leading-none">{pack.label}</span>
                <span
                  className={cn(
                    "w-3.5 h-3.5 border flex items-center justify-center shrink-0",
                    isSelected
                      ? "bg-primary border-primary text-primary-foreground"
                      : isAllMode
                        ? "border-primary/60 text-primary"
                        : "border-muted-foreground/50 text-transparent"
                  )}
                  aria-hidden="true"
                >
                  <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1 leading-tight line-clamp-1">
                {pack.description}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default PromptPackPicker;
