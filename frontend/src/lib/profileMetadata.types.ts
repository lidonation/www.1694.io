import type { ProfileDraftValues } from './profileDraft';

export type ProfileMetadataDocument = Record<string, unknown> & {
  body: ProfileDraftValues;
};
export type ProfileMetadataIssue = {
  field: string;
  message: string;
  line?: number;
};
export type ProfileMetadataResult =
  | { document: ProfileMetadataDocument; issues: ProfileMetadataIssue[] }
  | { document: null; issues: ProfileMetadataIssue[] };
