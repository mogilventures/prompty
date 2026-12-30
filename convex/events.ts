import { mutation } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { eventInquiryKindValidator } from "./lib/eventInquiry";
import { createLogger } from "./lib/logger";

const log = createLogger("events");
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const MAX_INQUIRIES_PER_EMAIL_PER_WINDOW = 5;
const LEAD_EMAIL_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_LEAD_EMAILS_PER_24H = 25;
const MIN_GROUP_SIZE = 2;
const MAX_GROUP_SIZE = 500;

function toSingleLine(text: string): string {
  return text.replace(/[\s\p{Cc}]+/gu, " ").trim();
}

export const submitEventInquiry = mutation({
  args: {
    kind: eventInquiryKindValidator,
    name: v.string(),
    email: v.string(),
    companyOrOccasion: v.string(),
    eventDate: v.optional(v.string()),
    groupSize: v.float64(),
    notes: v.optional(v.string()),
  },
  returns: v.object({
    inquiryId: v.id("eventInquiries"),
    submittedAt: v.float64(),
  }),
  handler: async (ctx, args) => {
    const name = toSingleLine(args.name);
    if (name.length < 2 || name.length > 100) {
      throw new ConvexError("Please enter your name (2–100 characters).");
    }

    const email = args.email.trim().toLowerCase();
    if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
      throw new ConvexError("Please enter a valid email address.");
    }

    const companyOrOccasion = toSingleLine(args.companyOrOccasion);
    if (companyOrOccasion.length < 2 || companyOrOccasion.length > 120) {
      throw new ConvexError(
        "Please tell us the company or occasion (2–120 characters)."
      );
    }

    if (
      !Number.isFinite(args.groupSize) ||
      !Number.isInteger(args.groupSize) ||
      args.groupSize < MIN_GROUP_SIZE ||
      args.groupSize > MAX_GROUP_SIZE
    ) {
      throw new ConvexError(
        `Group size must be a whole number between ${MIN_GROUP_SIZE} and ${MAX_GROUP_SIZE}.`
      );
    }

    const eventDate = args.eventDate?.trim();
    if (eventDate && eventDate.length > 40) {
      throw new ConvexError("Event date must be 40 characters or less.");
    }

    const notes = args.notes?.trim();
    if (notes && notes.length > 1000) {
      throw new ConvexError("Notes must be 1,000 characters or less.");
    }

    const now = Date.now();
    const recentInquiries = await ctx.db
      .query("eventInquiries")
      .withIndex("by_email_and_created_at", (q) =>
        q.eq("email", email).gte("createdAt", now - RATE_LIMIT_WINDOW_MS)
      )
      .take(MAX_INQUIRIES_PER_EMAIL_PER_WINDOW);

    if (recentInquiries.length >= MAX_INQUIRIES_PER_EMAIL_PER_WINDOW) {
      throw new ConvexError(
        "You have submitted several requests recently. Please try again in an hour."
      );
    }

    const leadsInEmailWindow = await ctx.db
      .query("eventInquiries")
      .withIndex("by_created_at", (q) => q.gte("createdAt", now - LEAD_EMAIL_WINDOW_MS))
      .take(MAX_LEAD_EMAILS_PER_24H);

    const inquiry = {
      kind: args.kind,
      name,
      email,
      companyOrOccasion,
      ...(eventDate ? { eventDate } : {}),
      groupSize: args.groupSize,
      ...(notes ? { notes } : {}),
    };
    const inquiryId = await ctx.db.insert("eventInquiries", {
      ...inquiry,
      createdAt: now,
    });
    if (leadsInEmailWindow.length >= MAX_LEAD_EMAILS_PER_24H) {
      log.warn("lead_email_suppressed", {
        inquiryId,
        reason: "daily_cap",
        cap: MAX_LEAD_EMAILS_PER_24H,
      });
    } else {
      await ctx.scheduler.runAfter(
        0,
        internal.notifications.sendEventInquiryNotification,
        { inquiryId, ...inquiry }
      );
    }

    return {
      inquiryId,
      submittedAt: now,
    };
  },
});
