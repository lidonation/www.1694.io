import { z } from 'zod';
import {
  actionRef,
  surveyReference,
  type SurveyReference,
} from '../../action-surveys/action-surveys.contract';
import { feeChoiceSchema } from '../../voting-center-fees/fees.contract';
import { voteDraftRequest } from '../drep-vote.contract';

const hex = (bytes: number) =>
  z
    .string()
    .length(bytes * 2)
    .regex(/^[0-9a-f]+$/i)
    .transform((value) => value.toLowerCase());
const uniqueActions = (votes: { action: string }[]) =>
  new Set(votes.map(({ action }) => action)).size === votes.length;

const roleVote = voteDraftRequest
  .pick({ choice: true, rationale: true })
  .extend({ action: actionRef, includeSurvey: z.boolean().optional() });
const votes = z
  .array(roleVote)
  .min(1)
  .max(100)
  .refine(uniqueActions, 'Duplicate actions');

/** A pool or committee member asks how its votes split into transactions. */
export const roleVotePlanRequest = voteDraftRequest
  .pick({ credential: true, fee: true })
  .extend({
    votes,
    fee: z.union([
      feeChoiceSchema,
      z.strictObject({
        mode: z.literal('self-pay'),
        offlineAddress: z.string().min(1).max(200),
      }),
    ]),
  });
/**
 * A signed-in DRep republishes its profile anchor. The certificate names the
 * session's own key, never one from the request; the ledger caps the URL at 128 bytes.
 */
export const drepUpdateBuildRequest = roleVotePlanRequest
  .pick({ credential: true, fee: true })
  .extend({
    anchor: z.strictObject({
      url: z
        .string()
        .min(1)
        .refine(
          (url) =>
            new TextEncoder().encode(url).length <= 128 &&
            /^(?:https:\/\/|ipfs:\/\/)\S+$/.test(url),
          'Invalid anchor URL',
        ),
      hash: hex(32),
    }),
  });
/** The split the voter reviewed; a build whose split differs is refused, never signed. */
export const roleVoteBuildRequest = roleVotePlanRequest.extend({
  votes: z
    .array(roleVote.extend({ survey: surveyReference.nullable().optional() }))
    .min(1)
    .max(100)
    .refine(uniqueActions, 'Duplicate actions'),
  groups: z.array(z.array(actionRef).min(1).max(100)).min(1).max(100),
});

const signer = { credential: voteDraftRequest.shape.credential };
/** Cardano Signer `sign --json` prints these two hex fields. */
const cardanoSignerSignature = z.strictObject({
  ...signer,
  method: z.literal('cardano-signer'),
  signature: hex(64),
  publicKey: hex(32),
});
/** The file `cardano-cli conway transaction witness` writes, or its `cborHex`. */
const cardanoCliWitness = z.strictObject({
  ...signer,
  method: z.literal('cardano-cli'),
  witness: z.string().min(1).max(4096),
});
const paymentWalletSignature = z.strictObject({
  ...signer,
  method: z.literal('payment-wallet'),
  witness: z
    .string()
    .max(65536)
    .regex(/^(?:[0-9a-f]{2})+$/i),
});
export const roleVoteSignatureRequest = z.discriminatedUnion('method', [
  cardanoSignerSignature,
  cardanoCliWitness,
  paymentWalletSignature,
  cardanoSignerSignature.extend({
    method: z.literal('payment-cardano-signer'),
  }),
]);

export type RoleVotePlanRequest = z.infer<typeof roleVotePlanRequest>;
export type RoleVoteBuildRequest = z.infer<typeof roleVoteBuildRequest>;
export type DrepUpdateBuildRequest = z.infer<typeof drepUpdateBuildRequest>;
export type RoleVoteSignature = z.infer<typeof roleVoteSignatureRequest>;
/** The signature itself, without the session check's credential. */
export type RoleVoteProof =
  | Omit<z.infer<typeof cardanoSignerSignature>, 'credential'>
  | Omit<z.infer<typeof cardanoCliWitness>, 'credential'>;
export type RoleVote = z.infer<typeof roleVote>;

/** Validity of a kept transaction: spec 24 §5.3, never past the earliest close. */
export const ROLE_VOTE_VALIDITY_SECONDS = 48 * 60 * 60;

/**
 * Refusals the signing page draws (spec 25 §7.4, Penpot file 40):
 * - `signed_with_another_key`: the signature or witness is from a key other than the role's.
 * - `signature_refused`: a Cardano Signer signature that is not over this transaction's hash.
 * - `witness_refused`: a `cardano-cli` witness that is unreadable or for another transaction.
 * - `role_vote_expired`: the transaction's validity has ended; nothing was sent.
 * - `role_cannot_vote_on_action`: the role does not vote on this action type (spec 25 §7.1).
 * - `role_vote_plan_changed`: the split differs from the one reviewed.
 */
export type RoleVoteRefusal =
  | 'signed_with_another_key'
  | 'signature_refused'
  | 'witness_refused'
  | 'role_vote_expired'
  | 'role_cannot_vote_on_action'
  | 'role_vote_plan_changed'
  | 'vote_survey_changed';

/** `ready`: every signature is kept and the send did not go through; sending again is safe. */
export type RoleVoteState =
  | 'awaiting_signature'
  | 'awaiting_wallet'
  | 'ready'
  | 'expired'
  | 'pending'
  | 'submitted'
  | 'confirmed'
  | 'rejected';

export interface RoleVoteTransaction {
  txHash: string;
  state: RoleVoteState;
  mode: 'sponsored' | 'self-pay';
  feeLovelace: string;
  walletRequired: boolean;
  offlinePaymentAvailable: boolean;
  expiresSlot: number;
  expiresAt: string;
  votes: {
    action: string;
    choice: RoleVote['choice'];
    rationale: { url: string; hash: string } | null;
  }[];
  /** `cardano-cli` text envelope of the unsigned transaction. */
  file: {
    name: string;
    envelope: { type: string; description: string; cborHex: string };
  };
  commands: { sign: string; txid: string; witness: string };
}

/** The review dialog shows the target, an opt-out, or the D13 unavailable notice. */
export type RoleSurveyReview =
  | { surveyStatus: 'included'; survey: SurveyReference }
  | { surveyStatus: 'unavailable' | 'opted_out'; survey: null };
