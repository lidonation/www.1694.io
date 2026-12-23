import { HttpException } from '@nestjs/common';
import type {
  CertificatesBuilder,
  GeneralTransactionMetadata,
  VotingBuilder,
} from '@emurgo/cardano-serialization-lib-nodejs';
import type { GovernanceRole } from '../auth/governance-session.contract';
import { z } from 'zod';

export const SPONSORED_LIMIT = 10;
export const MIN_DONATION = 2_000_000n;
export const paymentModeSchema = z.enum(['sponsored', 'self-pay']);
const hex = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^(?:[0-9a-f]{2})+$/i);
export const feeChoiceSchema = z.strictObject({
  mode: paymentModeSchema,
  donationLovelace: z
    .string()
    .regex(/^[1-9][0-9]{0,15}$/)
    .optional(),
  wallet: z
    .strictObject({
      changeAddress: z.string().min(1).max(200),
      utxos: z.array(hex(4096)).max(100),
    })
    .optional(),
});
export const feeSubmissionSchema = z.strictObject({
  txHash: z.string().regex(/^[0-9a-f]{64}$/),
  /** Absent only for a sponsored pool or committee vote, whose one signature is kept on 1694.io. */
  walletCbor: hex(65536).optional(),
});
export type FeeChoice = z.infer<typeof feeChoiceSchema>;
export type FeeSubmission = z.infer<typeof feeSubmissionSchema>;

/** Internal only. The calling action must authorize and construct its own intent. */
export interface VotingIntent {
  role: GovernanceRole;
  metadata?: GeneralTransactionMetadata;
  votes?: VotingBuilder;
  /** A DRep update, witnessed by the DRep key the way a DRep vote is. */
  certificates?: CertificatesBuilder;
  requireExplicitSigner?: boolean;
  offlineWitness?: boolean;
}

export interface FeeDraft {
  txHash: string;
  unsignedTx: string;
  mode: FeeChoice['mode'];
  feeLovelace: string;
}

/**
 * Sponsored transactions that hold platform inputs: submitted ones, and pool or
 * committee drafts kept while their signature is collected (spec 24 §5.3).
 * Survey batches are stored as pending ones.
 */
export const RESERVING_FEE_INPUTS = `mode = 'sponsored' AND (state IN ('pending', 'submitted', 'confirmed') OR (state = 'draft' AND offline_signer IS NOT NULL))`;

export function feeError(
  code: string,
  status = 400,
  details?: Record<string, number | boolean>,
): never {
  throw new HttpException({ ...details, code, message: code }, status);
}

export function feeErrorCode(error: unknown): string | undefined {
  if (!(error instanceof HttpException)) return undefined;
  const response = error.getResponse();
  if (typeof response !== 'object' || !('code' in response)) return undefined;
  return typeof response.code === 'string' ? response.code : undefined;
}
