import type { ProfileFormInput } from './profileLimits';

export type ProfileEditLink = { label: string; uri: string };
export type ProfileEditInput = ProfileFormInput & {
  references: ProfileEditLink[];
};
