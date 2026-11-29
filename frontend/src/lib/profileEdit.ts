import { z } from 'zod';
import { bech32 } from 'bech32';
import { addressBech32ToHex } from './cardano/address';
import {
  createProfileFormSchema,
  limitedText,
  profileImageIssues,
  type ProfileLimits,
} from './profileLimits';
import { profileFormDraft, profileFormRestore } from './profileForm';
import type { ProfileDraftValues } from './profileDraft';
import type { ProfileEditInput } from './profileEdit.types';

export function isProfileLink(uri: string, schemes: string[]) {
  try {
    const url = new URL(uri);
    return (
      schemes.includes(url.protocol) &&
      /^\w+:\/\//.test(uri) &&
      !!url.hostname &&
      !url.username &&
      !url.password &&
      !/[\u0000-\u0020\u007f]/.test(uri)
    );
  } catch {
    return false;
  }
}

export function isProfilePaymentAddress(value: string, network: number) {
  if (!value) return true;
  if (network !== 0 && network !== 1) return false;
  try {
    const hex = addressBech32ToHex(value);
    const header = parseInt(hex.slice(0, 2), 16);
    const prefix = bech32.decode(value, 1023).prefix;
    return (
      header >> 4 <= 7 &&
      (header & 15) === network &&
      prefix === (network === 1 ? 'addr' : 'addr_test')
    );
  } catch {
    return false;
  }
}

export function createProfileEditSchema(
  limits: ProfileLimits,
  network: number,
) {
  return createProfileFormSchema(limits)
    .omit({ profileBio: true })
    .extend({
      profileName: limitedText(limits.nameCharacters)
        .transform((value) => value.trim())
        .pipe(z.string().min(1, 'Profile name is required')),
      paymentAddress: z
        .string()
        .optional()
        .refine(
          (value) => isProfilePaymentAddress(value ?? '', network),
          'Enter a receiving payment address for the current network',
        ),
      profileUrl: z
        .unknown()
        .optional()
        .superRefine((value: unknown, ctx) => {
          if (!(value instanceof Blob)) return;
          for (const message of profileImageIssues(limits, value))
            ctx.addIssue({ code: 'custom', message });
        }),
      references: z
        .array(
          z.object({
            label: limitedText(limits.linkLabelCharacters).refine(
              (value) => !!value.trim(),
              'Link label is required',
            ),
            uri: limitedText(limits.linkUrlCharacters).refine(
              (value) => isProfileLink(value, limits.urlSchemes),
              'Use an absolute https:// or ipfs:// URL without credentials',
            ),
          }),
        )
        .max(limits.linksPerKind, `Use at most ${limits.linksPerKind} links`),
    });
}

export function profileEditDefaults(
  values: ProfileDraftValues,
  image?: Blob,
): ProfileEditInput {
  const restored = profileFormRestore(
    { values, ...(image ? { image } : {}) },
    values,
  );
  return {
    profileName: '',
    profileEmail: '',
    paymentAddress: '',
    objectives: '',
    motivations: '',
    qualifications: '',
    ...Object.fromEntries(
      Object.entries(restored.fields).filter(
        ([, value]) => value !== undefined,
      ),
    ),
    profileUrl: restored.profileUrl,
    references: Array.isArray(values.references)
      ? values.references.map((ref) => ({
          label: String(ref.label ?? ''),
          uri: String(ref.uri ?? ''),
        }))
      : [],
  };
}

export function profileEditContent(
  base: ProfileDraftValues,
  data: ProfileEditInput,
): { values: ProfileDraftValues; image: Blob | null } {
  const content = profileFormDraft(base, {
    ...data,
    profileBio: typeof base.bio === 'string' ? base.bio : undefined,
  });
  return {
    ...content,
    values: {
      ...content.values,
      ...(data.references.length || Array.isArray(base.references)
        ? {
            references: data.references.map(({ label, uri }) => ({
              label,
              uri,
            })),
          }
        : {}),
    },
  };
}
