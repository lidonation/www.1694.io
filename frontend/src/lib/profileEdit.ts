import { z } from 'zod';
import {
  isProfileLink,
  isProfilePaymentAddress,
} from './profileMetadataValidation';
export {
  isProfileLink,
  isProfilePaymentAddress,
} from './profileMetadataValidation';
import {
  createProfileFormSchema,
  limitedText,
  profileImageIssues,
  type ProfileLimits,
} from './profileLimits';
import { profileFormRestore } from './profileForm';
import { mergeProfileMetadata, metadataText } from './profileMetadataMerge';
import { isJsonEqual } from './isJsonEqual';
import type { ProfileDraftValues } from './profileDraft';
import type { ProfileEditInput } from './profileEdit.types';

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
            original: z.record(z.string(), z.unknown()).optional(),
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
        .superRefine((refs, ctx) => {
          const identities = refs.filter(
            (ref) => ref.original?.['@type'] === 'Identity',
          ).length;
          if (
            identities > limits.linksPerKind ||
            refs.length - identities > limits.linksPerKind
          )
            ctx.addIssue({
              code: 'custom',
              message: `Use at most ${limits.linksPerKind} links of each kind`,
            });
        }),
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
          original: ref,
          label: metadataText(ref.label) ?? '',
          uri: metadataText(ref.uri) ?? '',
        }))
      : [],
  };
}

export function profileEditContent(
  base: ProfileDraftValues,
  data: ProfileEditInput,
): { values: ProfileDraftValues; image: Blob | null } {
  const defaults = profileEditDefaults(base);
  const changes: ProfileDraftValues = {};
  for (const [field, key] of Object.entries({
    profileName: 'givenName',
    profileEmail: 'email',
    paymentAddress: 'paymentAddress',
    objectives: 'objectives',
    motivations: 'motivations',
    qualifications: 'qualifications',
  })) {
    if (
      data[field] !== defaults[field] &&
      !(
        field === 'profileName' &&
        data.profileName === defaults.profileName.trim()
      )
    )
      changes[key] = data[field];
  }
  const picked: unknown = data.profileUrl;
  let image: Blob | null = null;
  if (picked instanceof Blob) image = picked;
  else if (picked instanceof FileList) image = picked[0] ?? null;
  if (!image && picked !== defaults.profileUrl && typeof picked === 'string')
    changes.image = { ...(base.image as object), contentUrl: picked };
  if (!isJsonEqual(data.references, defaults.references))
    changes.references = data.references.map(({ label, uri, original }) =>
      // New links get the CIP-100 reference type the publisher always used.
      mergeProfileMetadata(original ?? { '@type': 'Other' }, {
        ...(label !== (metadataText(original?.label) ?? '') ? { label } : {}),
        ...(uri !== (metadataText(original?.uri) ?? '') ? { uri } : {}),
      }),
    );

  return { values: mergeProfileMetadata(base, changes), image };
}
