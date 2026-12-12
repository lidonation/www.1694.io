import { z } from 'zod';
import type { DonorNameSource } from '../treasury/donation-donor-names.contract';
import type { TreasuryNetwork } from '../treasury/treasury-history.types';

export const donationReferenceSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const donorSourceSchema = z.union([
  z.strictObject({
    drepProfileId: z.number().int().positive().max(2147483647),
  }),
  z.strictObject({
    entityId: z
      .string()
      .regex(/^ent_[a-z0-9]+(?:[_-][a-z0-9]+)*$/)
      .max(128),
  }),
]);
export const donorChallengeSchema = z.strictObject({
  source: donorSourceSchema,
  donations: z
    .array(donationReferenceSchema)
    .min(1)
    .max(100)
    .refine((v) => new Set(v).size === v.length, 'Duplicate donations'),
});
const coseHex = z
  .string()
  .min(2)
  .max(32768)
  .regex(/^(?:[0-9a-fA-F]{2})+$/);
/** Upload the same JSON object from an offline signing file; no separate verifier. */
export const donorProofSchema = z.strictObject({
  challengeId: z.uuid(),
  signature: coseHex,
  signatureKey: coseHex,
  method: z
    .enum(['signed_message', 'signed_message_offline'])
    .default('signed_message'),
});
export interface DonorChallengeInput {
  source: DonorNameSource;
  donations: string[];
}
export type DonorProofInput = z.infer<typeof donorProofSchema>;
export interface DonorChallengeContext {
  network: TreasuryNetwork;
  source: DonorNameSource;
  donations: string[];
}
export interface DonorNameChoice {
  source: DonorNameSource;
  name: string;
  /** DRep ID or entity ID, as shown in the signed message. */
  id: string;
  /** The public profile path, as the Treasury donor line links it. */
  href: string;
}
export interface DonorSession {
  stakeKey: string;
  sessionId: string;
}
export interface MyDonation {
  reference: string;
  transaction: string;
  amount: string;
  date: string;
  epoch: number;
  otherWallets: number;
  state: 'named' | 'last_confirmed' | 'no_name';
  name: DonorNameChoice | null;
  provedAt: string | null;
  method: DonorProofInput['method'] | null;
}
