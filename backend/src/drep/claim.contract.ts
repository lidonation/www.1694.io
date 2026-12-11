import { z } from 'zod';

export interface ClaimChallenge {
  challengeId: string;
  drepId: string;
  message: string;
  auxiliaryData: string;
  expiresAt: string;
}

export const claimProofSchema = z.object({
  challengeId: z.uuid(),
  kind: z.enum(['transaction', 'message']),
  key: z.string().min(1),
  signature: z.string().min(1),
  body: z.string().min(1).optional(),
});
export type ClaimProof = z.infer<typeof claimProofSchema>;

/** Body of POST /dreps/claim-challenge. */
export const claimChallengeSchema = z.object({ drepId: z.string().min(1) });
export type ClaimChallengeInput = z.infer<typeof claimChallengeSchema>;

/**
 * Body of POST /dreps/new. The session supplies the claimant and the proved
 * DRep is its controller; `stake_addr` is accepted only when it equals the
 * session. `voter_id` and unproved signatures are stripped, never stored.
 */
export const claimDrepSchema = z.object({
  drep_bech32: z.string().min(1),
  stake_addr: z.string().min(1).optional(),
  claimProof: claimProofSchema,
});
export type ClaimDrepInput = z.infer<typeof claimDrepSchema>;

/** Body of POST /auth/witnesses/verify. */
export const verifyClaimProofSchema = z.object({
  drepId: z.string().min(1),
  proof: claimProofSchema,
});
export type VerifyClaimProofInput = z.infer<typeof verifyClaimProofSchema>;
