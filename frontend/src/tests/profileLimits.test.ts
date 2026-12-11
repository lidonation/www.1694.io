import { beforeEach, expect, it, vi } from 'vitest';
const PROFILE_LIMITS = {
  nameCharacters: 8,
  statementCharacters: 12,
  linkLabelCharacters: 8,
  linksPerKind: 2,
  linkUrlCharacters: 64,
  emailCharacters: 48,
  bioCharacters: 12,
  imageBytes: 32,
  imageMimeTypes: ['image/jpeg', 'image/png'],
  metadataBytes: 512,
  anchorUrlBytes: 24,
  characterCounting: 'utf16',
  urlSchemes: ['https:', 'ipfs:'],
};
const get = vi.hoisted(() => vi.fn());
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));
beforeEach(() => {
  vi.resetModules();
  get.mockReset().mockResolvedValue({ data: PROFILE_LIMITS });
});
it('reads the canonical endpoint once and applies its values instead of local numbers', async () => {
  const { createProfileFormSchema, getProfileLimits } =
    await import('@/lib/profileLimits');
  const limits = await getProfileLimits();
  await getProfileLimits();
  expect(get).toHaveBeenCalledExactlyOnceWith('/dreps/metadata/limits');
  expect(limits).toEqual(PROFILE_LIMITS);
  const schema = createProfileFormSchema(limits);
  for (const [field, max] of Object.entries({
    profileName: limits.nameCharacters,
    objectives: limits.statementCharacters,
    motivations: limits.statementCharacters,
    qualifications: limits.statementCharacters,
    profileBio: limits.bioCharacters,
  })) {
    expect(
      schema.safeParse({ profileName: 'Ada', [field]: '😀'.repeat(max / 2) })
        .success,
    ).toBe(true);
    expect(
      schema.safeParse({
        profileName: 'Ada',
        [field]: '😀'.repeat(max / 2) + 'x',
      }).success,
    ).toBe(false);
  }
  expect(
    createProfileFormSchema({ ...limits, nameCharacters: 3 }).safeParse({
      profileName: 'four',
    }).success,
  ).toBe(false);
});
it('validates selected image size and type using the policy', async () => {
  const { validateProfileImage } = await import('@/lib/profileLimits');
  for (const type of PROFILE_LIMITS.imageMimeTypes) {
    await expect(
      validateProfileImage(
        new File([new Uint8Array(PROFILE_LIMITS.imageBytes)], 'a', { type }),
      ),
    ).resolves.toBeUndefined();
    await expect(
      validateProfileImage(
        new File([new Uint8Array(PROFILE_LIMITS.imageBytes + 1)], 'a', {
          type,
        }),
      ),
    ).rejects.toThrow(String(PROFILE_LIMITS.imageBytes));
  }
  await expect(
    validateProfileImage(new File(['svg'], 'a.svg', { type: 'image/svg+xml' })),
  ).rejects.toThrow('JPG or PNG');
});
it('refuses submission when policy cannot load, and allows a later retry', async () => {
  const { profileFormResolver } = await import('@/lib/profileLimits');
  get.mockRejectedValueOnce(new Error('offline'));
  const options = { fields: {}, shouldUseNativeValidation: false };
  const result = await profileFormResolver({ profileName: 'Ada' }, {}, options);
  expect(result.errors.profileName).toMatchObject({ type: 'policy' });
  expect(
    (await profileFormResolver({ profileName: 'Ada' }, {}, options)).errors,
  ).toEqual({});
  expect(get).toHaveBeenCalledTimes(2);
});

it('explains how to retry image selection after a policy fetch failure', async () => {
  const { validateProfileImage } = await import('@/lib/profileLimits');
  get.mockRejectedValueOnce(new Error('Network Error'));
  const file = new File(['png'], 'a.png', { type: 'image/png' });
  await expect(validateProfileImage(file)).rejects.toThrow(
    'Cannot load profile limits. Please try again.',
  );
  await expect(validateProfileImage(file)).resolves.toBeUndefined();
});
