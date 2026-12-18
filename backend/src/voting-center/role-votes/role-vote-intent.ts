import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import type { OfflineVoterRole } from '../../auth/governance-session.contract';

import type { VotingIntent } from '../../voting-center-fees/fees.contract';
import {
  DREP,
  STAKE_POOL,
  COMMITTEE_MEMBER,
  type SurveyAssignment,
} from '../../action-surveys/action-surveys.contract';
import { feeError } from '../../voting-center-fees/fees.contract';
import {
  cip179ResponseMetadata,
  type ResolvedStakeholderSignal,
} from '../delegator-signal-metadata';
import type { RoleVote, RoleVoteTransaction } from './role-vote.contract';

export type OfflineBallotRole = OfflineVoterRole | 'drep';

const surveyRoles = {
  drep: DREP,
  spo: STAKE_POOL,
  committee: COMMITTEE_MEMBER,
} as const;

/** Draft choice to ledger vote kind, shared by every vote builder. */
export const voteKinds = {
  yes: C.VoteKind.Yes,
  no: C.VoteKind.No,
  abstain: C.VoteKind.Abstain,
};
const choices = new Map<C.VoteKind, RoleVote['choice']>([
  [C.VoteKind.Yes, 'yes'],
  [C.VoteKind.No, 'no'],
  [C.VoteKind.Abstain, 'abstain'],
]);

export function roleVoter(role: OfflineBallotRole, key: C.Ed25519KeyHash) {
  if (role === 'drep')
    return C.Voter.new_drep_credential(C.Credential.from_keyhash(key));
  return role === 'spo'
    ? C.Voter.new_stake_pool_key_hash(key)
    : C.Voter.new_constitutional_committee_hot_credential(
        C.Credential.from_keyhash(key),
      );
}

export type ResolvedRoleVote = RoleVote & { survey: SurveyAssignment | null };

/** A linked answer is proved by the vote; standalone answers name the same signing key. */
export function roleVoteIntent(
  role: OfflineBallotRole,
  key: C.Ed25519KeyHash,
  votes: readonly ResolvedRoleVote[],
): VotingIntent {
  const builder = C.VotingBuilder.new();
  const voter = roleVoter(role, key);
  const responses: ResolvedStakeholderSignal[] = [];
  const seen = new Set<string>();
  let requireExplicitSigner = false;
  for (const { action, choice, rationale, survey } of votes) {
    const [hash, index] = action.split('#');
    builder.add(
      voter,
      C.GovernanceActionId.new(C.TransactionHash.from_hex(hash), Number(index)),
      rationale
        ? C.VotingProcedure.new_with_anchor(
            voteKinds[choice],
            C.Anchor.new(
              C.URL.new(rationale.url),
              C.AnchorDataHash.from_hex(rationale.hash),
            ),
          )
        : C.VotingProcedure.new(voteKinds[choice]),
    );
    if (survey) {
      const ref = `${survey.txHash}#${survey.index}`;
      if (seen.has(ref)) return feeError('batch_duplicate_survey', 422);
      seen.add(ref);
      responses.push({
        txHash: survey.txHash,
        index: survey.index,
        question: survey.question,
        option: survey.options[choice],
        note: rationale
          ? { uri: rationale.url, hash: rationale.hash }
          : undefined,
      });
      requireExplicitSigner ||= survey.source !== 'linked';
    }
  }
  return {
    role,
    votes: builder,
    offlineWitness: true,
    requireExplicitSigner,
    metadata: responses.length
      ? cip179ResponseMetadata(surveyRoles[role], key, responses)
      : undefined,
  };
}

/** A DRep's profile anchor update, signed away from the browser like its votes. */
export function drepUpdateIntent(
  key: C.Ed25519KeyHash,
  anchor: { url: string; hash: string },
): VotingIntent {
  const certificates = C.CertificatesBuilder.new();
  certificates.add(
    C.Certificate.new_drep_update(
      C.DRepUpdate.new_with_anchor(
        C.Credential.from_keyhash(key),
        C.Anchor.new(
          C.URL.new(anchor.url),
          C.AnchorDataHash.from_hex(anchor.hash),
        ),
      ),
    ),
  );
  return {
    role: 'drep',
    certificates,
    offlineWitness: true,
    requireExplicitSigner: false,
  };
}

/** The votes a kept body carries, read back from the body itself for "see what you sign". */
export function bodyVotes(
  tx: C.FixedTransaction,
): RoleVoteTransaction['votes'] {
  const procedures = tx.body().voting_procedures();
  const voters = procedures?.get_voters();
  if (!procedures || voters?.len() !== 1) return [];
  const voter = voters.get(0);
  const ids = procedures.get_governance_action_ids_by_voter(voter);
  return Array.from({ length: ids.len() }, (_, i) => {
    const id = ids.get(i);
    const procedure = procedures.get(voter, id);
    const choice = procedure && choices.get(procedure.vote_kind());
    if (!choice) throw new Error('Kept body carries an unreadable vote');
    const anchor = procedure.anchor();
    return {
      action: `${id.transaction_id().to_hex()}#${id.index()}`,
      choice,
      rationale: anchor
        ? { url: anchor.url().url(), hash: anchor.anchor_data_hash().to_hex() }
        : null,
    };
  });
}

/**
 * The last slot this transaction may be valid for: 48 hours on (spec 24 §5.3),
 * cut to the earliest close among its actions. Post-Byron slots last one
 * second on every network 1694.io serves. Null when the window is already shut.
 */
export function heldValidity(
  tip: { slot: number; time: number },
  earliestCloseMs: number,
  windowSeconds: number,
): number | null {
  const close =
    tip.slot + Math.floor((earliestCloseMs - tip.time * 1000) / 1000);
  const ttl = Math.min(tip.slot + windowSeconds, close);
  return ttl > tip.slot ? ttl : null;
}
