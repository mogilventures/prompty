"use node";

import { v } from "convex/values";
import { Resend } from "resend";
import { internalAction } from "./_generated/server";
import { eventInquiryKindValidator, type EventInquiryKind } from "./lib/eventInquiry";
import { createLogger } from "./lib/logger";

const log = createLogger("notifications");
const DEFAULT_NOTIFY_EMAIL = "noah@mogil.io";

const KIND_LABELS: Record<EventInquiryKind, string> = {
  guest_of_honor: "Guest of honor",
  corporate_event: "Corporate event",
  team_subscription: "Team subscription",
  venue_partner: "Venue partner",
};

const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char]);
}

export const sendEventInquiryNotification = internalAction({
  args: {
    inquiryId: v.id("eventInquiries"),
    kind: eventInquiryKindValidator,
    name: v.string(),
    email: v.string(),
    companyOrOccasion: v.string(),
    eventDate: v.optional(v.string()),
    groupSize: v.float64(),
    notes: v.optional(v.string()),
  },
  returns: v.union(
    v.object({ sent: v.literal(true) }),
    v.object({ sent: v.literal(false), reason: v.string() })
  ),
  handler: async (_ctx, args) => {
    const failed = (reason: string) => {
      log.warn("lead_email_not_sent", { inquiryId: args.inquiryId, reason });
      return { sent: false as const, reason };
    };

    const apiKey = process.env.AUTH_RESEND_KEY?.trim();
    if (!apiKey) return failed("missing_api_key");

    const kindLabel = KIND_LABELS[args.kind];
    const fields: Array<[string, string]> = [
      ["Type", kindLabel],
      ["Name", args.name],
      ["Email", args.email],
      ["Company / occasion", args.companyOrOccasion],
      ["Event date", args.eventDate ?? "Not specified"],
      ["Group size", String(args.groupSize)],
      ["Notes", args.notes ?? "None"],
      ["Inquiry ID", args.inquiryId],
    ];
    const rows = fields
      .map(
        ([label, value]) =>
          `<tr><th align="left" valign="top" style="padding: 6px 16px 6px 0; color: #71717a; font-weight: normal; white-space: nowrap;">${label}</th><td style="padding: 6px 0; color: #18181b; white-space: pre-wrap;">${escapeHtml(value)}</td></tr>`
      )
      .join("");

    try {
      const { error } = await new Resend(apiKey).emails.send({
        from: "prompty <hello@prompty.games>",
        to: [process.env.EVENT_INQUIRY_NOTIFY_EMAIL?.trim() || DEFAULT_NOTIFY_EMAIL],
        replyTo: args.email,
        subject: `New lead: ${kindLabel} — ${args.companyOrOccasion}`,
        html: `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; padding: 20px;"><h1 style="font-size: 20px; color: #18181b;">New prompty lead</h1><table style="border-collapse: collapse; font-size: 15px;">${rows}</table><p style="color: #71717a; font-size: 13px;">Reply to this email to answer the lead directly.</p></body></html>`,
        text: [
          "New prompty lead",
          "",
          ...fields.map(([label, value]) => `${label}: ${value}`),
          "",
          "Reply to this email to answer the lead directly.",
        ].join("\n"),
      });
      return error ? failed(error.name) : { sent: true as const };
    } catch {
      return failed("request_failed");
    }
  },
});
