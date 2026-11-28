import { z } from 'zod';
import { OAuthProviderType } from 'src/entities/oauth.entity';

/** `{ vkey, signature }` pair as produced by CIP-30 signData / a login file. */
export const signaturePairSchema = z.object({
  vkey: z.string().min(1),
  signature: z.string().min(1),
});

/** Body of POST /auth/signatures/verify. */
export const verifyDRepSignatureSchema = z.object({
  signatures: signaturePairSchema,
  address: z.string().min(1), //can be drep or stake or payment address
});
export type VerifyDRepSignatureDto = z.infer<typeof verifyDRepSignatureSchema>;

/** Body of POST /auth/login/verify-sigs and /auth/login/link-sigs-to-drep. */
export const loginFileSignaturesSchema = z.object({
  payload: signaturePairSchema,
});
export type LoginFileSignaturesInput = z.infer<
  typeof loginFileSignaturesSchema
>;

/** Body of POST /auth/witnesses/verify. */
export const verifyWitnessSchema = z.object({
  witnessSet: signaturePairSchema,
  address: z.string().min(1),
});
export type VerifyWitnessInput = z.infer<typeof verifyWitnessSchema>;

/**
 * Date given as an ISO string or epoch milliseconds (a JS `Date` arrives as
 * its ISO string). `null` clears the value.
 */
const optionalDate = z
  .union([
    z
      .string()
      .refine((value) => !Number.isNaN(Date.parse(value)), 'Expected a date'),
    z.number().int(),
  ])
  .nullish()
  .transform((value) => {
    if (value === null || value === undefined) return value;
    return new Date(value);
  })
  .pipe(z.date().nullish());

const optionalText = z.string().nullish();

/** Body of POST /auth/oauth/add. Unknown keys stripped. */
export const createOAuthSchema = z.object({
  provider: z.enum(OAuthProviderType),
  accessToken: z.string().min(1),
  refreshToken: optionalText,
  expiresAt: optionalDate,
  metadata: z.record(z.string(), z.unknown()).nullish(),
  providerUserId: optionalText,
  stakeKeyBech32: z.string().min(1),
});
export type CreateOAuthDto = z.infer<typeof createOAuthSchema>;

/** Body of POST /auth/oauth/update. Unknown keys stripped. */
export const updateOAuthSchema = z.object({
  stakeKeyBech32: z.string().min(1),
  provider: z.enum(OAuthProviderType).optional(),
  accessToken: z.string().min(1).optional(),
  refreshToken: optionalText,
  expiresAt: optionalDate,
  metadata: z.record(z.string(), z.unknown()).nullish(),
  providerUserId: optionalText,
});
export type UpdateOAuthDto = z.infer<typeof updateOAuthSchema>;

/** Body of POST /auth/oauth/refresh. */
export const refreshOAuthSchema = z.object({
  stakeKeyBech32: z.string().min(1),
  provider: z.enum(OAuthProviderType),
});
export type RefreshOAuthInput = z.infer<typeof refreshOAuthSchema>;

export enum LoginMethod {
  HOT_WALLET = 'hot_wallet',
  LOGIN_FILE = 'login_file',
  CARDANO_SIGNER = 'cardano_signer',
}

const coseHex = z
  .string()
  .min(2)
  .max(32768)
  .regex(/^(?:[0-9a-fA-F]{2})+$/);

/** Body of POST /auth/login. Unknown keys stripped. */
export const unifiedLoginSchema = z
  .object({
    stakeKey: z.string().min(1),
    signature: z.string().min(1),
    signatureKey: z.string().min(1),
    method: z.enum(LoginMethod),
    challengeId: z.uuid().optional(),
    rememberMe: z.boolean().optional(),
    address: z.string().min(1).nullish(),
  })
  .superRefine((input, context) => {
    if (input.method !== LoginMethod.CARDANO_SIGNER) return;
    if (!input.challengeId)
      context.addIssue({
        code: 'custom',
        path: ['challengeId'],
        message: 'A challenge is required',
      });
    for (const field of ['signature', 'signatureKey'] as const) {
      if (!coseHex.safeParse(input[field]).success)
        context.addIssue({
          code: 'custom',
          path: [field],
          message: 'Expected bounded COSE hex',
        });
    }
    if (input.stakeKey.length > 128)
      context.addIssue({
        code: 'custom',
        path: ['stakeKey'],
        message: 'Expected a stake address',
      });
  });
export type UnifiedLoginDto = z.infer<typeof unifiedLoginSchema>;

/** Query of GET /auth/oauth/providers. */
export const oAuthProvidersQuerySchema = z.object({
  stakeKeyBech32: z.string().min(1),
});

/** Query of GET /auth/oauth/provider and /auth/oauth/provider/check. */
export const oAuthProviderQuerySchema = z.object({
  stakeKeyBech32: z.string().min(1),
  provider: z.enum(OAuthProviderType),
});

/** Query of DELETE /auth/oauth/delete. */
export const deleteOAuthQuerySchema = z.object({
  stakeKeyBech32: z.string().min(1),
  providerId: z
    .string()
    .regex(/^\d+$/, 'Expected an integer')
    .transform(Number)
    .pipe(z.number().int().min(1)),
});

export class JwtPayload {
  loginMethod?: LoginMethod;
  iat?: number;
  exp?: number;
  sub?: number; // signature.id
  stakeKey: string;
  voterId?: string;
  drepId?: string;
  drep_bech32?: string;
  signatureKey: string;
}

export const cardanoSignerChallengeSchema = z.object({
  stakeAddress: z.string().min(1).max(128),
});
export type CardanoSignerChallengeInput = z.infer<
  typeof cardanoSignerChallengeSchema
>;
export interface CardanoSignerChallenge {
  challengeId: string;
  stakeAddress: string;
  dataHex: string;
  expiresAt: string;
  networkId: number;
}
