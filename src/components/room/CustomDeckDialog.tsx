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
import { Button } from "@/components/ui/8bit/button";
import { Input } from "@/components/ui/8bit/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { getConvexErrorMessage } from "@/lib/errors";
import { toast } from "sonner";
import {
  Check,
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
    }
  }, [attachedDeckId, attachedDeck]);

  const activeOccasionMeta = useMemo(
    () =>
      OCCASION_METADATA.find((item) => item.id === occasion) ??
      OCCASION_METADATA[0],
    [occasion]
  );

  const effectiveWorkSafe = workSafeStrict || occasion === "corporate";

  const handleStartFreshDeck = () => {
    setEditingDeckId(null);
    setDeckTitle("");
    setCards([]);
    setNewCardText("");
    setTab("builder");
  };

  const handleEditSavedDeck = (deck: {
    _id: Id<"customDecks">;
    title: string;
    occasion: CustomDeckOccasion;
    honoreeName?: string;
    prompts: string[];
  }) => {
    setEditingDeckId(deck._id);
    setDeckTitle(deck.title);
    setOccasion(deck.occasion);
    setHonoreeName(deck.honoreeName ?? "");
    setCards(deck.prompts);
    setTab("editor");
  };

  const handleGenerateCards = () => {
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
    setTab("editor");
    if (built.filteredCount > 0) {
      toast.info(
        `Generated ${built.prompts.length} cards (${built.filteredCount} replaced to keep prompts safe).`
      );
    } else {
      toast.success(`Generated ${built.prompts.length} tailored prompt cards!`);
    }
  };

  const handleCardEdit = (index: number, value: string) => {
    setCards((prev) => prev.map((card, i) => (i === index ? value : card)));
  };

  const handleRemoveCard = (index: number) => {
    setCards((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAddCard = () => {
    const trimmed = newCardText.trim();
    if (trimmed.length < CUSTOM_DECK_LIMITS.MIN_PROMPT_LENGTH) {
      toast.error(
        `Cards need at least ${CUSTOM_DECK_LIMITS.MIN_PROMPT_LENGTH} characters.`
      );
      return;
    }
    if (cards.length >= CUSTOM_DECK_LIMITS.MAX_PROMPTS) {
      toast.error(`Maximum ${CUSTOM_DECK_LIMITS.MAX_PROMPTS} cards per deck.`);
      return;
    }
    const mod = moderatePromptText(trimmed, {
      workSafeStrict: effectiveWorkSafe,
    });
    if (mod.allowed === false) {
      toast.error(mod.userMessage);
      return;
    }
    setCards((prev) => [...prev, trimmed]);
    setNewCardText("");
  };

  const handleSaveAndAttach = async () => {
    const cleanedCards = cards.map((c) => c.trim()).filter(Boolean);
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
      onClose();
    } catch (error) {
      toast.error(
        getConvexErrorMessage(error, "Could not save custom deck.")
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAttachExisting = async (deckId: Id<"customDecks"> | null) => {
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
      onClose();
    } catch (error) {
      toast.error(
        getConvexErrorMessage(error, "Could not update room deck.")
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDeck = async (deckId: Id<"customDecks">) => {
    setSaving(true);
    try {
      await deleteCustomDeck({ deckId });
      if (editingDeckId === deckId) {
        setEditingDeckId(null);
        setDeckTitle("");
        setCards([]);
      }
      toast.success("Custom deck deleted.");
      if (attachedDeckId === deckId) {
        onClose();
      }
    } catch (error) {
      toast.error(
        getConvexErrorMessage(error, "Could not delete custom deck.")
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-none border-2 border-foreground bg-card">
        <DialogHeader>
          <DialogTitle className="font-display text-base sm:text-lg flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
            Private Inside-Joke Deck
          </DialogTitle>
          <DialogDescription>
            Build or edit tailored prompt cards for your Guest of Honor or team. Only players in this room see them.
          </DialogDescription>
        </DialogHeader>

        <div
          className="grid grid-cols-3 gap-2 border-b border-border pb-3"
          role="tablist"
          aria-label="Custom deck sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "builder"}
            onClick={() => setTab("builder")}
            className={cn(
              "px-3 py-2 border-2 text-xs font-display flex items-center justify-center gap-1.5 transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              tab === "builder"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-background text-foreground border-border hover:border-foreground/70"
            )}
          >
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>1. Builder</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "editor"}
            onClick={() => setTab("editor")}
            className={cn(
              "px-3 py-2 border-2 text-xs font-display flex items-center justify-center gap-1.5 transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              tab === "editor"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-background text-foreground border-border hover:border-foreground/70"
            )}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="tabular-nums">2. Cards ({cards.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "saved"}
            onClick={() => setTab("saved")}
            className={cn(
              "px-3 py-2 border-2 text-xs font-display flex items-center justify-center gap-1.5 transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              tab === "saved"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-background text-foreground border-border hover:border-foreground/70"
            )}
          >
            <Library className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="tabular-nums">Saved ({myDecks?.length ?? 0})</span>
          </button>
        </div>

        {tab === "builder" && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-display">1. Occasion</Label>
                {editingDeckId && (
                  <button
                    type="button"
                    onClick={handleStartFreshDeck}
                    className="text-xs font-mono text-primary hover:underline"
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
                      onClick={() => setOccasion(item.id)}
                      className={cn(
                        "p-2.5 text-left border-2 transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                        selected
                          ? "bg-primary/15 border-primary text-foreground"
                          : "bg-background border-border text-muted-foreground hover:border-foreground/60 hover:text-foreground"
                      )}
                    >
                      <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                        <span>{item.shortLabel}</span>
                        {selected && (
                          <Check className="h-3.5 w-3.5 text-primary shrink-0" strokeWidth={2.5} aria-hidden="true" />
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-1">
                        {item.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {effectiveWorkSafe && (
              <div className="flex items-center gap-2 border border-primary/50 bg-primary/10 px-3 py-2 text-xs">
                <ShieldCheck className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                <span>Work-Safe strict moderation is active for this deck.</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="deck-honoree">
                  2. {activeOccasionMeta.honoreeLabel}
                </Label>
                <Input
                  id="deck-honoree"
                  value={honoreeName}
                  onChange={(e) => setHonoreeName(e.target.value)}
                  placeholder={activeOccasionMeta.honoreePlaceholder}
                  maxLength={48}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="deck-joke-1">3. Inside Joke #1</Label>
                <Input
                  id="deck-joke-1"
                  value={insideJoke1}
                  onChange={(e) => setInsideJoke1(e.target.value)}
                  placeholder="e.g. the 2am Taco Bell detour"
                  maxLength={64}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="deck-joke-2">4. Inside Joke #2</Label>
                <Input
                  id="deck-joke-2"
                  value={insideJoke2}
                  onChange={(e) => setInsideJoke2(e.target.value)}
                  placeholder="e.g. always '5 minutes away'"
                  maxLength={64}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="deck-quirk-1">5. Signature Quirk #1</Label>
                <Input
                  id="deck-quirk-1"
                  value={quirk1}
                  onChange={(e) => setQuirk1(e.target.value)}
                  placeholder="e.g. iced coffee in snowstorms"
                  maxLength={64}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="deck-quirk-2">6. Signature Quirk #2</Label>
                <Input
                  id="deck-quirk-2"
                  value={quirk2}
                  onChange={(e) => setQuirk2(e.target.value)}
                  placeholder="e.g. color-coded brunch spreadsheets"
                  maxLength={64}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="deck-place">7. Favorite Place / Venue</Label>
                <Input
                  id="deck-place"
                  value={favoritePlace}
                  onChange={(e) => setFavoritePlace(e.target.value)}
                  placeholder="e.g. Cabo, karaoke bar, #random"
                  maxLength={64}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="deck-catchphrase">8. Iconic Catchphrase</Label>
                <Input
                  id="deck-catchphrase"
                  value={catchphrase}
                  onChange={(e) => setCatchphrase(e.target.value)}
                  placeholder="e.g. 'Let's circle back after snacks'"
                  maxLength={64}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="deck-guilty">9. Guilty Pleasure</Label>
                <Input
                  id="deck-guilty"
                  value={guiltyPleasure}
                  onChange={(e) => setGuiltyPleasure(e.target.value)}
                  placeholder="e.g. reality TV & truffle fries"
                  maxLength={64}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="deck-moment">10. Unforgettable Moment</Label>
                <Input
                  id="deck-moment"
                  value={unforgettableMoment}
                  onChange={(e) => setUnforgettableMoment(e.target.value)}
                  placeholder="e.g. getting lost on the golf cart"
                  maxLength={72}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                type="button"
                variant="neon"
                onClick={handleGenerateCards}
                className="flex-1 h-auto min-h-10 py-2 whitespace-normal text-center leading-snug"
                data-testid="generate-custom-deck-btn"
              >
                <Wand2 className="h-4 w-4 mr-1.5 shrink-0" aria-hidden="true" />
                Generate 12 Cards
              </Button>
              {attachedDeckId && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleAttachExisting(null)}
                  disabled={saving}
                >
                  <Unlink className="h-4 w-4 mr-1.5 shrink-0" aria-hidden="true" />
                  Detach Deck
                </Button>
              )}
            </div>
          </div>
        )}

        {tab === "editor" && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="custom-deck-title">Deck Title</Label>
                {editingDeckId && (
                  <button
                    type="button"
                    onClick={handleStartFreshDeck}
                    className="text-xs font-mono text-primary hover:underline"
                  >
                    + New deck
                  </button>
                )}
              </div>
              <Input
                id="custom-deck-title"
                value={deckTitle}
                onChange={(e) => setDeckTitle(e.target.value)}
                placeholder="e.g. Maya's Austin Bachelorette"
                maxLength={CUSTOM_DECK_LIMITS.MAX_TITLE_LENGTH}
              />
            </div>

            {effectiveWorkSafe && (
              <div className="flex items-center gap-2 border border-primary/50 bg-primary/10 px-3 py-2 text-xs">
                <ShieldCheck className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                <span>Work-Safe strict moderation is active for this room.</span>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-display">
                  Prompt Cards ({cards.length}/{CUSTOM_DECK_LIMITS.MAX_PROMPTS})
                </Label>
                <button
                  type="button"
                  onClick={handleGenerateCards}
                  className="text-xs font-mono text-primary hover:underline"
                >
                  Regenerate from answers
                </button>
              </div>

              {cards.length === 0 ? (
                <div className="border-2 border-dashed border-border p-5 text-center text-sm text-muted-foreground">
                  No cards yet. Go to Builder to generate 12 instant cards, or add your own below.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {cards.map((card, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <span className="text-xs font-mono text-muted-foreground w-6 text-right tabular-nums shrink-0">
                        {index + 1}.
                      </span>
                      <Input
                        value={card}
                        onChange={(e) => handleCardEdit(index, e.target.value)}
                        maxLength={CUSTOM_DECK_LIMITS.MAX_PROMPT_LENGTH}
                        className="flex-1 text-sm"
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
                        <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <Input
                  value={newCardText}
                  onChange={(e) => setNewCardText(e.target.value)}
                  placeholder="Add your own custom prompt card..."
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

            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                type="button"
                variant="neon"
                onClick={handleSaveAndAttach}
                disabled={saving || cards.length === 0}
                className="flex-1 h-auto min-h-10 py-2 whitespace-normal text-center leading-snug"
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
                  onClick={() => handleAttachExisting(null)}
                  disabled={saving}
                >
                  <Unlink className="h-4 w-4 mr-1.5 shrink-0" aria-hidden="true" />
                  Detach
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={saving}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {tab === "saved" && (
          <div className="space-y-3">
            {!myDecks || myDecks.length === 0 ? (
              <div className="border-2 border-dashed border-border p-6 text-center space-y-2">
                <p className="text-sm text-muted-foreground">
                  You haven&apos;t saved any private inside-joke decks yet.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleStartFreshDeck}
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
                        "flex items-center justify-between gap-3 border-2 p-3",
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
                          <Badge
                            variant="secondary"
                            className="rounded-none font-mono text-[10px] uppercase"
                          >
                            {deck.occasion}
                          </Badge>
                          <span className="text-xs font-mono text-muted-foreground tabular-nums">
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
                          onClick={() => handleEditSavedDeck(deck)}
                          disabled={saving}
                          aria-label={`Edit ${deck.title}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {isAttached ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleAttachExisting(null)}
                            disabled={saving}
                          >
                            Detach
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="default"
                            size="sm"
                            onClick={() => handleAttachExisting(deck._id)}
                            disabled={saving}
                          >
                            Attach
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteDeck(deck._id)}
                          disabled={saving}
                          aria-label={`Delete ${deck.title}`}
                        >
                          <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default CustomDeckDialog;
