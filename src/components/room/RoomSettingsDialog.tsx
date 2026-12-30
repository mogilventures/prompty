import { useState } from "react";
import { Id } from "../../../convex/_generated/dataModel";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Label } from "../ui/label";
import { Button } from "../ui/8bit/button";
import { Switch } from "../ui/switch";
import { Slider } from "../ui/8bit/slider";
import { PromptPackPicker } from "./settings/PromptPackPicker";
import { toast } from "sonner";
import { getConvexErrorMessage } from "@/lib/errors";

interface RoomSettingsDialogProps {
  roomId: Id<"rooms">;
  currentSettings: {
    maxPlayers: number;
    roundsPerGame: number;
    timePerRound: number;
    isPrivate: boolean;
    categories?: string[];
    enableVoiceHost: boolean;
    workSafeStrict?: boolean;
  };
  maxPlayersLimit?: number;
  maxRoundsLimit?: number;
  onClose: () => void;
  onSave: (settings: {
    maxPlayers?: number;
    roundsPerGame?: number;
    timePerRound?: number;
    isPrivate?: boolean;
    categories?: string[];
    enableVoiceHost?: boolean;
    workSafeStrict?: boolean;
  }) => Promise<void>;
}

export function RoomSettingsDialog({
  currentSettings,
  maxPlayersLimit = 12,
  maxRoundsLimit = 10,
  onClose,
  onSave,
}: RoomSettingsDialogProps) {
  const [settings, setSettings] = useState({
    ...currentSettings,
    categories: currentSettings.categories ?? [],
    workSafeStrict: currentSettings.workSafeStrict ?? false,
  });
  const [saving, setSaving] = useState(false);

  const isWorkSafePackSelected = settings.categories.includes("work_safe");
  const effectiveWorkSafeStrict =
    settings.workSafeStrict || isWorkSafePackSelected;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        ...settings,
        workSafeStrict: effectiveWorkSafeStrict,
      });
      onClose();
    } catch (error) {
      console.error("Failed to save settings:", error);
      toast.error(
        getConvexErrorMessage(error, "Could not save room settings.")
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Room Settings</DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          <div className="space-y-3">
            <Label htmlFor="maxPlayers">Max Players (2-{maxPlayersLimit})</Label>
            <Slider
              id="maxPlayers"
              value={[Math.min(settings.maxPlayers, maxPlayersLimit)]}
              min={2}
              max={maxPlayersLimit}
              step={1}
              onValueChange={(value) =>
                setSettings({
                  ...settings,
                  maxPlayers: value[0],
                })
              }
            />
            <div className="text-sm text-muted-foreground tabular-nums">
              {Math.min(settings.maxPlayers, maxPlayersLimit)} players maximum
            </div>
          </div>

          <div className="space-y-3">
            <Label htmlFor="rounds">Total Rounds (1-{maxRoundsLimit})</Label>
            <Slider
              id="rounds"
              value={[Math.min(settings.roundsPerGame, maxRoundsLimit)]}
              min={1}
              max={maxRoundsLimit}
              step={1}
              onValueChange={(value) =>
                setSettings({
                  ...settings,
                  roundsPerGame: value[0],
                })
              }
            />
            <div className="text-sm text-muted-foreground tabular-nums">
              {settings.roundsPerGame} rounds total
            </div>
          </div>

          <div className="space-y-3">
            <Label htmlFor="timePerRound">Time per Round (30-300 seconds)</Label>
            <Slider
              id="timePerRound"
              value={[settings.timePerRound]}
              min={30}
              max={300}
              step={15}
              onValueChange={(value) =>
                setSettings({
                  ...settings,
                  timePerRound: value[0],
                })
              }
            />
            <div className="text-sm text-muted-foreground tabular-nums">
              {settings.timePerRound} seconds per round
            </div>
          </div>

          <PromptPackPicker
            value={settings.categories}
            onChange={(categories) =>
              setSettings({
                ...settings,
                categories,
              })
            }
            disabled={saving}
          />

          <div className="flex items-center justify-between">
            <Label htmlFor="enableVoiceHost">AI Roast-Master commentary</Label>
            <Switch
              id="enableVoiceHost"
              checked={settings.enableVoiceHost}
              onCheckedChange={(checked) => setSettings({
                ...settings,
                enableVoiceHost: checked
              })}
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor="workSafeStrict">Work-Safe Strict Filter</Label>
              <p className="text-xs text-muted-foreground">
                {isWorkSafePackSelected
                  ? "Automatically enabled while the Work-Safe prompt pack is selected."
                  : "Blocks profanity and HR-risk phrases before image generation."}
              </p>
            </div>
            <Switch
              id="workSafeStrict"
              checked={effectiveWorkSafeStrict}
              disabled={saving || isWorkSafePackSelected}
              onCheckedChange={(checked) =>
                setSettings({
                  ...settings,
                  workSafeStrict: checked,
                })
              }
            />
          </div>

          <div className="flex items-center justify-between">
            <Label htmlFor="isPrivate">Private Room</Label>
            <Switch
              id="isPrivate"
              checked={settings.isPrivate}
              onCheckedChange={(checked) =>
                setSettings({
                  ...settings,
                  isPrivate: checked,
                })
              }
            />
          </div>

          <div className="flex gap-2 pt-4">
            <Button onClick={handleSave} className="flex-1" disabled={saving}>
              {saving ? "Saving..." : "Save Settings"}
            </Button>
            <Button
              variant="outline"
              onClick={onClose}
              className="flex-1"
              disabled={saving}
            >
              Cancel
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default RoomSettingsDialog;
