export interface InquiryDraft {
  readonly name: string;
  readonly email: string;
  readonly companyOrOccasion: string;
  readonly eventDate: string;
  readonly groupSize: string;
  readonly notes: string;
  readonly showDetails: boolean;
}

export const EMPTY_INQUIRY: InquiryDraft = {
  name: "",
  email: "",
  companyOrOccasion: "",
  eventDate: "",
  groupSize: "8",
  notes: "",
  showDetails: false,
};
