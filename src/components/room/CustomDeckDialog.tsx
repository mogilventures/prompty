import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  buildInsideJokeDeck,
  CUSTOM_DECK_LIMITS,
  OCCASION_METADATA,
  type CustomDeckOccasion,
} from "../../../convex/lib/customDeck";
import { moderatePromptText } from "../../../convex/lib/moderation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { getConvexErrorMessage } from "@/lib/errors";
import { toast } from "sonner";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Library,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
  Wand2,
} from "lucide-react";

interface CustomDeckDialogProps {
  roomId: Id<"rooms">;
  attachedDeckId?: Id<"customDecks">;
  workSafeStrict?: boolean;
  onClose: () => void;
}

type DialogTab = "builder" | "editor" | "saved";

interface EditableSavedDeck {
  readonly _id: Id<"customDecks">;
  readonly title: string;
  readonly occasion: CustomDeckOccasion;
  readonly honoreeName?: string;
  readonly prompts: string[];
}

type PendingDiscardAction =
  | { readonly kind: "close" }
  | { readonly kind: "new_deck" }
  | { readonly kind: "edit_saved"; readonly deck: EditableSavedDeck }
  | { readonly kind: "attach_existing"; readonly deckId: Id<"customDecks"> | null }
  | { readonly kind: "delete_deck"; readonly deckId: Id<"customDecks"> }
  | { readonly kind: "regenerate" };

function getPendingActionCopy(action: PendingDiscardAction): {
  message: string;
  confirmLabel: string;
} {
  switch (action.kind) {
    case "close":
      return {
        message: "You have unsaved deck changes. Discard them and close?",
        confirmLabel: "Discard & Close",
      };
    case "new_deck":
      return {
        message: "You have unsaved deck changes. Discard them and start a new deck?",
        confirmLabel: "Discard & Start New",
      };
    case "edit_saved":
      return {
        message: `You have unsaved deck changes. Discard them and open “${action.deck.title}”?`,
        confirmLabel: "Discard & Switch",
      };
    case "attach_existing":
      return action.deckId
        ? {
            message: "You have unsaved deck changes. Discard them and attach that deck instead?",
            confirmLabel: "Discard & Attach",
          }
        : {
            message: "You have unsaved deck changes. Discard them and detach the current deck?",
            confirmLabel: "Discard & Detach",
          };
    case "delete_deck":
      return {
        message: "You have unsaved deck changes. Discard them and delete this deck?",
        confirmLabel: "Discard & Delete",
      };
    case "regenerate":
      return {
        message: "Regenerating from answers will replace your current cards and any drafted card text. Replace them?",
        confirmLabel: "Replace Cards",
      };
  }
}

export function CustomDeckDialog({
  roomId,
  attachedDeckId,
  workSafeStrict = false,
  onClose,
}: CustomDeckDialogProps) {
  const myDecks = useQuery(api.rooms.customDecks.listMyCustomDecks);
  const attachedDeck = useQuery(
    api.rooms.customDecks.getRoomCustomDeck,
    attachedDeckId ? { roomId } : "skip"
  );
  const createCustomDeck = useMutation(api.rooms.customDecks.createCustomDeck);
  const updateCustomDeck = useMutation(api.rooms.customDecks.updateCustomDeck);
  const deleteCustomDeck = useMutation(api.rooms.customDecks.deleteCustomDeck);
  const attachCustomDeck = useMutation(
    api.rooms.customDecks.attachCustomDeckToRoom
  );

  const [tab, setTab] = useState<DialogTab>(attachedDeckId ? "editor" : "builder");
  const [editingDeckId, setEditingDeckId] = useState<Id<"customDecks"> | null>(
    attachedDeckId ?? null
  );
  const hydratedAttachedIdRef = useRef<Id<"customDecks"> | null>(null);

  const [occasion, setOccasion] = useState<CustomDeckOccasion>("birthday");
  const [honoreeName, setHonoreeName] = useState("");
  const [insideJoke1, setInsideJoke1] = useState("");
  const [insideJoke2, setInsideJoke2] = useState("");
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [quirk1, setQuirk1] = useState("");
  const [quirk2, setQuirk2] = useState("");
  const [favoritePlace, setFavoritePlace] = useState("");
  const [catchphrase, setCatchphrase] = useState("");
  const [guiltyPleasure, setGuiltyPleasure] = useState("");
  const [unforgettableMoment, setUnforgettableMoment] = useState("");

  const [deckTitle, setDeckTitle] = useState("");
  const [cards, setCards] = useState<string[]>([]);
  const [newCardText, setNewCardText] = useState("");
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [hasHandEditedCards, setHasHandEditedCards] = useState(false);
  const [pendingAction, setPendingAction] =
    useState<PendingDiscardAction | null>(null);
  const discardAlertRef = useRef<HTMLDivElement | null>(null);

  const hasUnsavedChanges = isDirty || newCardText.trim().length > 0;

  useEffect(() => {
    if (
      attachedDeckId &&
      attachedDeck &&
      attachedDeck._id === attachedDeckId &&
      hydratedAttachedIdRef.current !== attachedDeck._id
    ) {
      hydratedAttachedIdRef.current = attachedDeck._id;
      setEditingDeckId(attachedDeck._id);
      setDeckTitle(attachedDeck.title);
      setOccasion(attachedDeck.occasion);
      setHonoreeName(attachedDeck.honoreeName ?? "");
      setCards(attachedDeck.prompts ?? []);
      setNewCardText("");
      setIsDirty(false);
      setHasHandEditedCards(false);
      setPendingAction(null);
    }
  }, [attachedDeckId, attachedDeck]);

  useEffect(() => {
    if (pendingAction) {
      discardAlertRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [pendingAction]);

  const activeOccasionMeta = useMemo(
    () =>
      OCCASION_METADATA.find((item) => item.id === occasion) ??
      OCCASION_METADATA[0],
    [occasion]
  );

  const effectiveWorkSafe = workSafeStrict || occasion === "corporate";

  const markDirty = () => {
    setIsDirty(true);
    setPendingAction(null);
  };

  const requestClose = () => {
    if (saving) return;
    if (hasUnsavedChanges) {
      setPendingAction({ kind: "close" });
      return;
    }
    onClose();
  };

  const executeStartFreshDeck = () => {
    setEditingDeckId(null);
    setDeckTitle("");
    setCards([]);
    setNewCardText("");
    setIsDirty(false);
    setHasHandEditedCards(false);
    setPendingAction(null);
    setTab("builder");
  };

  const requestStartFreshDeck = () => {
    if (saving) return;
    if (hasUnsavedChanges) {
      setPendingAction({ kind: "new_deck" });
      return;
    }
    executeStartFreshDeck();
  };

  const executeEditSavedDeck = (deck: EditableSavedDeck) => {
    setEditingDeckId(deck._id);
    setDeckTitle(deck.title);
    setOccasion(deck.occasion);
    setHonoreeName(deck.honoreeName ?? "");
    setCards(deck.prompts);
    setNewCardText("");
    setIsDirty(false);
    setHasHandEditedCards(false);
    setPendingAction(null);
    setTab("editor");
  };

  const requestEditSavedDeck = (deck: EditableSavedDeck) => {
    if (saving) return;
    if (hasUnsavedChanges) {
      setPendingAction({ kind: "edit_saved", deck });
      return;
    }
    executeEditSavedDeck(deck);
  };

  const executeGenerateCards = () => {
    const built = buildInsideJokeDeck({
      occasion,
      honoreeName,
      insideJokes: [insideJoke1, insideJoke2],
      quirks: [quirk1, quirk2],
      favoritePlaces: [favoritePlace],
      catchphrase,
      guiltyPleasure,
      unforgettableMoment,
      workSafeStrict: effectiveWorkSafe,
    });
    setDeckTitle(built.title);
    setCards(built.prompts);
    setNewCardText("");
    setIsDirty(true);
    setHasHandEditedCards(false);
    setPendingAction(null);
    setTab("editor");
    if (built.filteredCount > 0) {
      toast.info(
        `Generated ${built.prompts.length} cards (${built.filteredCount} replaced to keep prompts safe).`
      );
    } else {
      toast.success(`Generated ${built.prompts.length} tailored prompt cards!`);
    }
  };

  const requestGenerateCards = () => {
    if (saving) return;
    if (
      newCardText.trim().length > 0 ||
      (cards.length > 0 && (hasHandEditedCards || editingDeckId !== null))
    ) {
      setPendingAction({ kind: "regenerate" });
      return;
    }
    executeGenerateCards();
  };

  const handleCardEdit = (index: number, value: string) => {
    setCards((prev) => prev.map((card, i) => (i === index ? value : card)));
    setHasHandEditedCards(true);
    markDirty();
  };

  const handleRemoveCard = (index: number) => {
    setCards((prev) => prev.filter((_, i) => i !== index));
    setHasHandEditedCards(true);
    markDirty();
  };

  const validateNewCard = (trimmed: string): boolean => {
    if (trimmed.length < CUSTOM_DECK_LIMITS.MIN_PROMPT_LENGTH) {
      toast.error(
        `Cards need at least ${CUSTOM_DECK_LIMITS.MIN_PROMPT_LENGTH} characters.`
      );
      return false;
    }
    if (cards.length >= CUSTOM_DECK_LIMITS.MAX_PROMPTS) {
      toast.error(`Maximum ${CUSTOM_DECK_LIMITS.MAX_PROMPTS} cards per deck.`);
      return false;
    }
    const mod = moderatePromptText(trimmed, {
      workSafeStrict: effectiveWorkSafe,
    });
    if (mod.allowed === false) {
      toast.error(mod.userMessage);
      return false;
    }
    return true;
  };

  const handleAddCard = () => {
    const trimmed = newCardText.trim();
    if (!validateNewCard(trimmed)) return;
    setCards((prev) => [...prev, trimmed]);
    setNewCardText("");
    setHasHandEditedCards(true);
    markDirty();
  };

  const handleSaveAndAttach = async () => {
    const draftCard = newCardText.trim();
    if (draftCard && !validateNewCard(draftCard)) return;
    const cleanedCards = [...cards, draftCard].map((c) => c.trim()).filter(Boolean);
    if (cleanedCards.length === 0) {
      toast.error("Generate or add at least 1 prompt card first.");
      return;
    }
    const finalTitle =
      deckTitle.trim() ||
      `${honoreeName.trim() || activeOccasionMeta.shortLabel} Deck`;

    setSaving(true);
    try {
      if (editingDeckId) {
        await updateCustomDeck({
          deckId: editingDeckId,
          title: finalTitle,
          occasion,
          honoreeName: honoreeName.trim(),
          prompts: cleanedCards,
        });
        if (editingDeckId !== attachedDeckId) {
          await attachCustomDeck({
            roomId,
            customDeckId: editingDeckId,
          });
        }
        toast.success("Custom deck updated!");
      } else {
        await createCustomDeck({
          roomId,
          title: finalTitle,
          occasion,
          honoreeName: honoreeName.trim() || undefined,
          prompts: cleanedCards,
          attachToRoom: true,
        });
        toast.success("Private inside-joke deck attached to this room!");
      }
      setIsDirty(false);
      setHasHandEditedCards(false);
      setNewCardText("");
      setPendingAction(null);
      onClose();
    } catch (error) {
      toast.error(getConvexErrorMessage(error, "Could not save custom deck."));
    } finally {
      setSaving(false);
    }
  };

  const executeAttachExisting = async (deckId: Id<"customDecks"> | null) => {
    setSaving(true);
    try {
      await attachCustomDeck({
        roomId,
        customDeckId: deckId,
      });
      toast.success(
        deckId
          ? "Custom deck attached to room!"
          : "Switched back to standard prompt packs."
      );
      setIsDirty(false);
      setHasHandEditedCards(false);
      setNewCardText("");
      setPendingAction(null);
      onClose();
    } catch (error) {
      toast.error(getConvexErrorMessage(error, "Could not update room deck."));
    } finally {
      setSaving(false);
    }
  };

  const requestAttachExisting = (deckId: Id<"customDecks"> | null) => {
    if (saving) return;
    if (hasUnsavedChanges) {
      setPendingAction({ kind: "attach_existing", deckId });
      return;
    }
    void executeAttachExisting(deckId);
  };

  const executeDeleteDeck = async (deckId: Id<"customDecks">) => {
    setSaving(true);
    try {
      await deleteCustomDeck({ deckId });
      if (editingDeckId === deckId) {
        setEditingDeckId(null);
        setDeckTitle("");
        setCards([]);
        setNewCardText("");
        setIsDirty(false);
        setHasHandEditedCards(false);
      }
      setPendingAction(null);
      toast.success("Custom deck deleted.");
      if (attachedDeckId === deckId) {
        onClose();
      }
    } catch (error) {
      toast.error(getConvexErrorMessage(error, "Could not delete custom deck."));
    } finally {
      setSaving(false);
    }
  };

  const requestDeleteDeck = (deckId: Id<"customDecks">) => {
    if (saving) return;
    if (
      hasUnsavedChanges &&
      (attachedDeckId === deckId || editingDeckId === deckId)
    ) {
      setPendingAction({ kind: "delete_deck", deckId });
      return;
    }
    void executeDeleteDeck(deckId);
  };

  const handleConfirmPendingAction = () => {
    if (!pendingAction || saving) return;
    const action = pendingAction;
    setPendingAction(null);
    switch (action.kind) {
      case "close":
        onClose();
        return;
      case "new_deck":
        executeStartFreshDeck();
        return;
      case "edit_saved":
        executeEditSavedDeck(action.deck);
        return;
      case "attach_existing":
        void executeAttachExisting(action.deckId);
        return;
      case "delete_deck":
        void executeDeleteDeck(action.deckId);
        return;
      case "regenerate":
        executeGenerateCards();
        return;
    }
  };

  const pendingActionCopy = pendingAction
    ? getPendingActionCopy(pendingAction)
    : null;

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          requestClose();
        }
      }}
    >
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="font-display text-xl flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              Custom Deck
            </DialogTitle>
            {hasUnsavedChanges && (
              <Badge variant="outline" className="border-warning/60 bg-warning/15 text-foreground text-xs">
                Unsaved changes
              </Badge>
            )}
          </div>
          <DialogDescription>
            Create tailored prompt cards for your Guest of Honor or team. Only players in this room see them.
          </DialogDescription>
        </DialogHeader>

        {pendingActionCopy && (
          <div
            ref={discardAlertRef}
            role="alert"
            className="rounded-xl border border-warning bg-warning/15 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2 text-sm">
              <AlertTriangle className="h-4 w-4 text-warning-foreground shrink-0 mt-0.5" aria-hidden="true" />
              <span>{pendingActionCopy.message}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPendingAction(null)}
              >
                Keep Editing
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={handleConfirmPendingAction}
              >
                {pendingActionCopy.confirmLabel}
              </Button>
            </div>
          </div>
        )}

        <Tabs value={tab} onValueChange={(v) => setTab(v as DialogTab)}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="builder">
              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>1. Builder</span>
            </TabsTrigger>
            <TabsTrigger value="editor">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="tabular-nums">2. Cards ({cards.length})</span>
            </TabsTrigger>
            <TabsTrigger value="saved">
              <Library className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="tabular-nums">Saved ({myDecks?.length ?? 0})</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="builder" className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-sm">Occasion</Label>
                {editingDeckId && (
                  <button
                    type="button"
                    onClick={requestStartFreshDeck}
                    className="text-xs text-primary hover:underline"
                  >
                    Create a new deck instead
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {OCCASION_METADATA.map((item) => {
                  const selected = occasion === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setOccasion(item.id);
                        markDirty();
                      }}
                      className={cn(
                        "rounded-xl min-h-11 p-2.5 text-left border transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        selected
                          ? "bg-primary/15 border-primary text-foreground"
                          : "bg-background border-border text-muted-foreground hover:border-foreground/60 hover:text-foreground"
                      )}
                    >
                      <div className="flex items-center justify-between gap-1 text-sm font-semibold">
                        <span>{item.shortLabel}</span>
                        {selected && (
                          <Check
                            className="h-3.5 w-3.5 text-primary shrink-0"
                            strokeWidth={2.5}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                        {item.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {effectiveWorkSafe && (
              <div className="rounded-lg flex items-center gap-2 border border-primary/50 bg-primary/10 px-3 py-2 text-xs">
                <ShieldCheck className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                <span>Work-Safe strict moderation is active for this deck.</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="deck-honoree">
                  {activeOccasionMeta.honoreeLabel}
                </Label>
                <Input
                  id="deck-honoree"
                  value={honoreeName}
                  onChange={(e) => {
                    setHonoreeName(e.target.value);
                    markDirty();
                  }}
                  placeholder={activeOccasionMeta.honoreePlaceholder}
                  maxLength={48}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="deck-joke-1">Inside Joke #1</Label>
                <Input
                  id="deck-joke-1"
                  value={insideJoke1}
                  onChange={(e) => {
                    setInsideJoke1(e.target.value);
                    markDirty();
                  }}
                  placeholder="e.g. the 2am Taco Bell detour"
                  maxLength={64}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="deck-joke-2">Inside Joke #2</Label>
                <Input
                  id="deck-joke-2"
                  value={insideJoke2}
                  onChange={(e) => {
                    setInsideJoke2(e.target.value);
                    markDirty();
                  }}
                  placeholder="e.g. always '5 minutes away'"
                  maxLength={64}
                />
              </div>
            </div>

            <Collapsible open={showMoreDetails} onOpenChange={setShowMoreDetails}>
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="px-2 text-muted-foreground hover:text-foreground"
                >
                  <ChevronDown
                    className={cn(
                      "h-4 w-4 transition-transform duration-150",
                      showMoreDetails && "rotate-180"
                    )}
                    aria-hidden="true"
                  />
                  Add more details (optional)
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-border bg-secondary/30 p-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="deck-quirk-1">Signature Quirk #1</Label>
                    <Input
                      id="deck-quirk-1"
                      value={quirk1}
                      onChange={(e) => {
                        setQuirk1(e.target.value);
                        markDirty();
                      }}
                      placeholder="e.g. iced coffee in snowstorms"
                      maxLength={64}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="deck-quirk-2">Signature Quirk #2</Label>
                    <Input
                      id="deck-quirk-2"
                      value={quirk2}
                      onChange={(e) => {
                        setQuirk2(e.target.value);
                        markDirty();
                      }}
                      placeholder="e.g. color-coded brunch spreadsheets"
                      maxLength={64}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="deck-place">Favorite Place / Venue</Label>
                    <Input
                      id="deck-place"
                      value={favoritePlace}
                      onChange={(e) => {
                        setFavoritePlace(e.target.value);
                        markDirty();
                      }}
                      placeholder="e.g. Cabo, karaoke bar, #random"
                      maxLength={64}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="deck-catchphrase">Iconic Catchphrase</Label>
                    <Input
                      id="deck-catchphrase"
                      value={catchphrase}
                      onChange={(e) => {
                        setCatchphrase(e.target.value);
                        markDirty();
                      }}
                      placeholder="e.g. 'Let's circle back after snacks'"
                      maxLength={64}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="deck-guilty">Guilty Pleasure</Label>
                    <Input
                      id="deck-guilty"
                      value={guiltyPleasure}
                      onChange={(e) => {
                        setGuiltyPleasure(e.target.value);
                        markDirty();
                      }}
                      placeholder="e.g. reality TV & truffle fries"
                      maxLength={64}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="deck-moment">Unforgettable Moment</Label>
                    <Input
                      id="deck-moment"
                      value={unforgettableMoment}
                      onChange={(e) => {
                        setUnforgettableMoment(e.target.value);
                        markDirty();
                      }}
                      placeholder="e.g. getting lost on the golf cart"
                      maxLength={72}
                    />
                  </div>
                </div>
              </CollapsibleContent>
            </Collapsible>

            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                type="button"
                onClick={requestGenerateCards}
                className="flex-1 py-2 whitespace-normal"
                data-testid="generate-custom-deck-btn"
              >
                <Wand2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Generate 12 Cards
              </Button>
              {attachedDeckId && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => requestAttachExisting(null)}
                  disabled={saving}
                >
                  <Unlink className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Detach Deck
                </Button>
              )}
            </div>
          </TabsContent>

          <TabsContent value="editor" className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="custom-deck-title">Deck Title</Label>
                {editingDeckId && (
                  <button
                    type="button"
                    onClick={requestStartFreshDeck}
                    className="text-xs text-primary hover:underline"
                  >
                    + New deck
                  </button>
                )}
              </div>
              <Input
                id="custom-deck-title"
                value={deckTitle}
                onChange={(e) => {
                  setDeckTitle(e.target.value);
                  markDirty();
                }}
                placeholder="e.g. Maya's Austin Bachelorette"
                maxLength={CUSTOM_DECK_LIMITS.MAX_TITLE_LENGTH}
              />
            </div>

            {effectiveWorkSafe && (
              <div className="rounded-lg flex items-center gap-2 border border-primary/50 bg-primary/10 px-3 py-2 text-xs">
                <ShieldCheck className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                <span>Work-Safe strict moderation is active for this room.</span>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm">
                  Prompt Cards ({cards.length}/{CUSTOM_DECK_LIMITS.MAX_PROMPTS})
                </Label>
                <button
                  type="button"
                  onClick={requestGenerateCards}
                  className="text-xs text-primary hover:underline"
                >
                  Regenerate from answers
                </button>
              </div>

              {cards.length === 0 ? (
                <div className="rounded-xl border-2 border-dashed border-border p-5 text-center text-sm text-muted-foreground">
                  No cards yet. Go to Builder to generate 12 instant cards, or add your own below.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {cards.map((card, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground w-6 text-right tabular-nums shrink-0">
                        {index + 1}.
                      </span>
                      <Input
                        value={card}
                        onChange={(e) => handleCardEdit(index, e.target.value)}
                        maxLength={CUSTOM_DECK_LIMITS.MAX_PROMPT_LENGTH}
                        className="flex-1"
                        aria-label={`Prompt card ${index + 1}`}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveCard(index)}
                        aria-label={`Remove card ${index + 1}`}
                        className="shrink-0"
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5 pt-1">
                <Label htmlFor="new-custom-card">Add a custom prompt card</Label>
                <div className="flex gap-2">
                  <Input
                    id="new-custom-card"
                    value={newCardText}
                    onChange={(e) => {
                      setNewCardText(e.target.value);
                      setPendingAction(null);
                    }}
                    placeholder="Write your own prompt card..."
                    maxLength={CUSTOM_DECK_LIMITS.MAX_PROMPT_LENGTH}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCard();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleAddCard}
                    disabled={cards.length >= CUSTOM_DECK_LIMITS.MAX_PROMPTS}
                  >
                    <Plus className="h-4 w-4 mr-1" aria-hidden="true" />
                    Add
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                type="button"
                onClick={() => void handleSaveAndAttach()}
                disabled={saving || (cards.length === 0 && !newCardText.trim())}
                className="flex-1 py-2 whitespace-normal"
                data-testid="save-attach-deck-btn"
              >
                {saving
                  ? "Saving..."
                  : editingDeckId
                    ? "Save Changes"
                    : "Save & Attach"}
              </Button>
              {attachedDeckId && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => requestAttachExisting(null)}
                  disabled={saving}
                >
                  <Unlink className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Detach
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={requestClose}
                disabled={saving}
              >
                Cancel
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="saved" className="space-y-3">
            {!myDecks || myDecks.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-border p-6 text-center space-y-2">
                <p className="text-sm text-muted-foreground">
                  You haven&apos;t saved any private inside-joke decks yet.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={requestStartFreshDeck}
                >
                  Build Your First Deck
                </Button>
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {myDecks.map((deck) => {
                  const isAttached = attachedDeckId === deck._id;
                  return (
                    <div
                      key={deck._id}
                      className={cn(
                        "rounded-xl flex items-center justify-between gap-3 border p-3",
                        isAttached
                          ? "border-primary bg-primary/10"
                          : "border-border bg-background"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold text-sm truncate">
                            {deck.title}
                          </p>
                          <Badge variant="secondary" className="text-[10px]">
                            {deck.occasion}
                          </Badge>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {deck.prompts.length} cards
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground truncate mt-1">
                          {deck.prompts[0]}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => requestEditSavedDeck(deck)}
                          disabled={saving}
                          aria-label={`Edit ${deck.title}`}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        {isAttached ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => requestAttachExisting(null)}
                            disabled={saving}
                          >
                            Detach
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => requestAttachExisting(deck._id)}
                            disabled={saving}
                          >
                            Attach
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => requestDeleteDeck(deck._id)}
                          disabled={saving}
                          aria-label={`Delete ${deck.title}`}
                        >
                          <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

export default CustomDeckDialog;
