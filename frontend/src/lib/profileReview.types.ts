import type { ProfileDraft, ProfileDraftScope } from './profileDraft';

export type ReviewDocument = Record<string, unknown> & {
  body: Record<string, unknown>;
};
export type ProfileReviewRow = {
  key: string;
  before: unknown;
  after: unknown;
  changed: boolean;
};
export type PreparedProfileReview = {
  scope: ProfileDraftScope;
  draft: ProfileDraft;
  document: ReviewDocument;
  hash: string;
};
