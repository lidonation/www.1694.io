import type { ProfileFormInput } from './profileLimits';

export type ProfileEditLink = {
  label: string;
  uri: string;
  original?: Record<string, unknown>;
};
export type ProfileEditInput = ProfileFormInput & {
  references: ProfileEditLink[];
};
