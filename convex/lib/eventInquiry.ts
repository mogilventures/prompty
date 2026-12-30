import { v, type Infer } from "convex/values";

export const eventInquiryKindValidator = v.union(
  v.literal("guest_of_honor"),
  v.literal("corporate_event"),
  v.literal("team_subscription"),
  v.literal("venue_partner")
);

export type EventInquiryKind = Infer<typeof eventInquiryKindValidator>;
