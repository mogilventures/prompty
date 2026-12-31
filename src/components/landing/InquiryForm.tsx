import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { EventInquiryKind } from "../../../convex/lib/eventInquiry";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getConvexErrorMessage } from "@/lib/errors";
import type { InquiryDraft } from "@/lib/inquiryDraft";

const FIELD_CLASS = "rounded-[4px] md:text-base";

interface InquiryFormProps {
  idPrefix: "event" | "team";
  kind: EventInquiryKind;
  submitLabel: string;
  draft: InquiryDraft;
  onDraftChange: (patch: Partial<InquiryDraft>) => void;
  copy: {
    readonly namePlaceholder: string;
    readonly emailLabel: string;
    readonly emailPlaceholder: string;
    readonly subjectLabel: string;
    readonly subjectPlaceholder: string;
    readonly notesLabel: string;
    readonly notesPlaceholder: string;
  };
}

export const InquiryForm = ({
  idPrefix,
  kind,
  submitLabel,
  draft,
  onDraftChange,
  copy,
}: InquiryFormProps) => {
  const submitEventInquiry = useMutation(api.events.submitEventInquiry);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{ ref: string; email: string } | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const groupSize = Number.parseInt(draft.groupSize, 10);
    if (!Number.isFinite(groupSize) || groupSize < 2 || groupSize > 500) {
      onDraftChange({ showDetails: true });
      toast.error("Please enter a group size between 2 and 500.");
      return;
    }

    setSubmitting(true);
    try {
      const { inquiryId } = await submitEventInquiry({
        kind,
        name: draft.name,
        email: draft.email,
        companyOrOccasion: draft.companyOrOccasion,
        eventDate: draft.eventDate.trim() || undefined,
        groupSize,
        notes: draft.notes.trim() || undefined,
      });
      setSubmitted({ ref: inquiryId.slice(0, 12), email: draft.email });
      toast.success(
        "Request received — we'll follow up by email with your setup details and invoice."
      );
    } catch (error) {
      toast.error(getConvexErrorMessage(error, "Could not submit your request."));
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div
        role="status"
        data-testid={`${idPrefix}-inquiry-success`}
        className="border-y border-border py-8"
      >
        <h3 className="font-editorial text-3xl font-extrabold tracking-[-0.02em]">
          Request received.
        </h3>
        <p className="mt-4 max-w-[48ch] break-words text-lg leading-snug">
          We&apos;ll follow up by email at {submitted.email} with your setup details and invoice.
        </p>
        <p className="mt-4 font-mono text-sm text-muted-foreground">Ref {submitted.ref}</p>
        <Button asChild variant="outline" className="mt-6">
          <Link to="/signup">Create a host account</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-name`}>Your name</Label>
          <Input
            id={`${idPrefix}-name`}
            required
            autoComplete="name"
            minLength={2}
            maxLength={100}
            value={draft.name}
            onChange={(e) => onDraftChange({ name: e.target.value })}
            placeholder={copy.namePlaceholder}
            className={FIELD_CLASS}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-email`}>{copy.emailLabel}</Label>
          <Input
            id={`${idPrefix}-email`}
            type="email"
            required
            autoComplete="email"
            maxLength={254}
            value={draft.email}
            onChange={(e) => onDraftChange({ email: e.target.value })}
            placeholder={copy.emailPlaceholder}
            className={FIELD_CLASS}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-subject`}>{copy.subjectLabel}</Label>
        <Input
          id={`${idPrefix}-subject`}
          required
          minLength={2}
          maxLength={120}
          value={draft.companyOrOccasion}
          onChange={(e) => onDraftChange({ companyOrOccasion: e.target.value })}
          placeholder={copy.subjectPlaceholder}
          className={FIELD_CLASS}
        />
      </div>

      <Collapsible
        open={draft.showDetails}
        onOpenChange={(showDetails) => onDraftChange({ showDetails })}
      >
        <CollapsibleTrigger className="inline-flex min-h-11 items-center gap-2 rounded-sm font-medium underline-offset-[6px] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
          <span aria-hidden="true" className="w-3 font-mono">
            {draft.showDetails ? "−" : "+"}
          </span>
          Add date &amp; group size
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-5 pt-3">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-date`}>Date (optional)</Label>
              <Input
                id={`${idPrefix}-date`}
                type="date"
                value={draft.eventDate}
                onChange={(e) => onDraftChange({ eventDate: e.target.value })}
                className={FIELD_CLASS}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-group-size`}>Group size</Label>
              <Input
                id={`${idPrefix}-group-size`}
                type="number"
                inputMode="numeric"
                min={2}
                max={500}
                value={draft.groupSize}
                onChange={(e) => onDraftChange({ groupSize: e.target.value })}
                aria-describedby={`${idPrefix}-group-size-hint`}
                className={`${FIELD_CLASS} tabular-nums`}
              />
              <p
                id={`${idPrefix}-group-size-hint`}
                className="text-sm text-muted-foreground"
              >
                Up to 12 per room. We split 13 or more across rooms.
              </p>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-notes`}>{copy.notesLabel}</Label>
            <Textarea
              id={`${idPrefix}-notes`}
              rows={3}
              maxLength={1000}
              value={draft.notes}
              onChange={(e) => onDraftChange({ notes: e.target.value })}
              placeholder={copy.notesPlaceholder}
              className={FIELD_CLASS}
            />
          </div>
        </CollapsibleContent>
      </Collapsible>

      <Button
        type="submit"
        size="lg"
        disabled={submitting}
        aria-busy={submitting}
        data-testid={`submit-${idPrefix}-inquiry-btn`}
        className="w-full sm:w-auto"
      >
        {submitting ? "Sending request..." : submitLabel}
      </Button>
    </form>
  );
};

export default InquiryForm;
