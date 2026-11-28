import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import type { Resolver } from 'react-hook-form';
import axiosInstance from '@/services/axiosInstance';

const limitsSchema = z.object({
  nameCharacters: z.number().int().positive(),
  statementCharacters: z.number().int().positive(),
  linkLabelCharacters: z.number().int().positive(),
  linksPerKind: z.number().int().positive(),
  linkUrlCharacters: z.number().int().positive(),
  emailCharacters: z.number().int().positive(),
  bioCharacters: z.number().int().positive(),
  imageBytes: z.number().int().positive(),
  imageMimeTypes: z.array(z.string()),
  metadataBytes: z.number().int().positive(),
  anchorUrlBytes: z.number().int().positive(),
  characterCounting: z.literal('utf16'),
  urlSchemes: z.array(z.string()),
});
export type ProfileLimits = z.infer<typeof limitsSchema>;
// Cache only a successful policy. A failed fetch can be retried by submitting again.
let limitsRequest: Promise<ProfileLimits> | undefined;
export const getProfileLimits = () => {
  limitsRequest ??= axiosInstance
    .get('/dreps/metadata/limits')
    .then((response) => limitsSchema.parse(response.data))
    .catch((error) => {
      limitsRequest = undefined;
      throw error;
    });
  return limitsRequest;
};
const text = (max: number) =>
  z
    .string()
    .refine(
      (value) => value.length <= max,
      `Must be at most ${max} UTF-16 characters`,
    );
export const createProfileFormSchema = (limits: ProfileLimits) =>
  z.object({
    profileName: text(limits.nameCharacters).refine(
      (value) => Boolean(value.trim()),
      'Profile name is required',
    ),
    profileEmail: z
      .union([
        z.literal(''),
        z
          .email()
          .refine(
            (value) => value.length <= limits.emailCharacters,
            `Must be at most ${limits.emailCharacters} UTF-16 characters`,
          ),
      ])
      .optional(),
    profileBio: text(limits.bioCharacters).optional(),
    profileUrl: z.any().optional(),
    objectives: text(limits.statementCharacters).optional(),
    motivations: text(limits.statementCharacters).optional(),
    qualifications: text(limits.statementCharacters).optional(),
    paymentAddress: z.string().optional(),
  });
export type ProfileFormInput = z.infer<
  ReturnType<typeof createProfileFormSchema>
>;
export const profileFormResolver: Resolver<ProfileFormInput> = async (
  values,
  context,
  options,
) => {
  try {
    const limits = await getProfileLimits();
    return await zodResolver(createProfileFormSchema(limits))(
      values,
      context,
      options,
    );
  } catch {
    return {
      values: {},
      errors: {
        profileName: {
          type: 'policy',
          message: 'Cannot load profile limits. Please try again.',
        },
      },
    };
  }
};
export const validateProfileImage = async (file: File) => {
  let limits: ProfileLimits;
  try {
    limits = await getProfileLimits();
  } catch {
    throw new Error('Cannot load profile limits. Please try again.');
  }
  if (!limits.imageMimeTypes.includes(file.type))
    throw new Error('Choose a JPG or PNG image');
  if (file.size > limits.imageBytes)
    throw new Error(`Image must be at most ${limits.imageBytes} bytes`);
};
