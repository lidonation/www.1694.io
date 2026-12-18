import { z } from 'zod';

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
    if (
      input.method !== LoginMethod.CARDANO_SIGNER &&
      !(input.method === LoginMethod.HOT_WALLET && input.challengeId)
    )
      return;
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

export class JwtPayload {
  jti?: string;
  browserWalletChallengeVerified?: true;
  loginMethod?: LoginMethod | 'linked_role';
  iat?: number;
  exp?: number;
  sub?: number; // signature.id
  stakeKey: string;
  voterId?: string;
  drepId?: string;
  drep_bech32?: string;
  signatureKey?: string;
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
