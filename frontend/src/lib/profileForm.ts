import { isJsonEqual } from './isJsonEqual';
import type { ProfileFormInput } from './profileLimits';
import type { ProfileDraftValues } from './profileDraft';

const unquote = (value: unknown) => String(value ?? '').replace(/^"|"$/g, '');

/**
 * Draft content for the details form: the fields it edits over everything else
 * the profile already holds. A newly chosen picture stays a file on this device.
 */
export function profileFormDraft(
  current: ProfileDraftValues,
  data: ProfileFormInput,
): { values: ProfileDraftValues; image: Blob | null } {
  const { image: currentImage, ...rest } = current as ProfileDraftValues & {
    image?: { sha256?: unknown };
  };
  const picked: unknown = data.profileUrl;
  const image =
    picked instanceof FileList
      ? (picked[0] ?? null)
      : picked instanceof Blob
        ? picked
        : null;
  const values: ProfileDraftValues = {
    ...rest,
    givenName: data.profileName,
    bio: data.profileBio,
    email: data.profileEmail,
    paymentAddress: data.paymentAddress,
    qualifications: data.qualifications,
    motivations: data.motivations,
    objectives: data.objectives,
  };
  if (!image && typeof picked === 'string' && picked)
    values.image = {
      contentUrl: unquote(decodeURIComponent(picked)),
      sha256: unquote(currentImage?.sha256),
    };
  return { values, image };
}

const text = (value: unknown) =>
  typeof value === 'string' ? value : undefined;

/** Form fields for stored or published values; the picture is handled apart. */
export function profileFormFields(
  values: ProfileDraftValues,
  fallbackPaymentAddress?: string | null,
) {
  return {
    fields: {
      profileName: text(values.givenName) ?? text(values.dRepName),
      profileBio: text(values.bio),
      profileEmail: text(values.email),
      motivations: text(values.motivations),
      qualifications: text(values.qualifications),
      objectives: text(values.objectives),
      paymentAddress:
        text(values.paymentAddress) || (fallbackPaymentAddress ?? undefined),
    } satisfies Partial<ProfileFormInput>,
    imageUrl:
      text((values.image as { contentUrl?: unknown })?.contentUrl) ?? '',
  };
}

/**
 * What the details form opens with: the stored draft, or the published
 * profile without one. A picture kept in the draft comes back as a file.
 */
export function profileFormRestore(
  stored: { values: ProfileDraftValues; image?: Blob } | null | undefined,
  published: ProfileDraftValues,
  fallbackPaymentAddress?: string | null,
) {
  const { fields, imageUrl } = profileFormFields(
    stored?.values ?? published,
    fallbackPaymentAddress,
  );
  return {
    fields,
    imageUrl,
    profileUrl: stored?.image
      ? new File([stored.image], 'profile-image', { type: stored.image.type })
      : imageUrl,
  };
}

const filled = (values: ProfileDraftValues) =>
  Object.fromEntries(
    Object.entries(values).filter(
      ([, value]) => value !== undefined && value !== '',
    ),
  );

export const hasProfileChanges = (
  content: { values: ProfileDraftValues; image: Blob | null },
  published: ProfileDraftValues,
) => !!content.image || !isJsonEqual(filled(content.values), filled(published));
