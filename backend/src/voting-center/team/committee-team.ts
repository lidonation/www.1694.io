import type { TeamDraft } from './team-draft';
import type {
  CommitteeChainSnapshot,
  CommitteeTeamReconciliation,
  CommitteeTeamState,
} from './committee-team.contract';

/**
 * Pure reconciliation for the shared team service. The caller must read the
 * cold-to-hot link on every request and persist this result, discard events
 * and submission invalidation atomically under its team lock. A cached or
 * client-provided snapshot is not an authorization decision.
 */
export function reconcileCommitteeTeam(
  team: CommitteeTeamState,
  chain: CommitteeChainSnapshot,
): CommitteeTeamReconciliation {
  if (
    team.network !== chain.network ||
    team.coldCredential !== chain.coldCredential
  )
    throw new Error('committee_team_identity_mismatch');
  if (chain.status.state === 'active' && !chain.hotCredential)
    throw new Error('invalid_committee_chain_snapshot');

  const eligible = new Set(chain.hotCredential ? chain.signerKeyHashes : []);
  const members = team.members.map((member) => ({
    ...member,
    provenSignerKeyHashes: [...new Set(member.provenSignerKeyHashes)].filter(
      (key) => eligible.has(key),
    ),
  }));
  const joined = new Set(
    members.flatMap((member) => member.provenSignerKeyHashes),
  );
  let reason:
    CommitteeTeamReconciliation['discarded'][number]['reason'] | null = null;
  if (chain.status.state === 'read-only') reason = chain.status.reason;
  else if (team.hotCredential !== chain.hotCredential)
    reason = 'hot-credential-changed';
  const discarded: CommitteeTeamReconciliation['discarded'][number][] = [];
  const drafts = Object.fromEntries(
    Object.entries(team.drafts).map(([id, draft]) => {
      if (!reason || draft.state !== 'signing') return [id, draft];
      const { signingTxId, ...approved } = draft;
      discarded.push({ txId: signingTxId, reason });
      return [
        id,
        {
          ...approved,
          state: 'approved',
          revision: draft.revision + 1,
        } satisfies TeamDraft,
      ];
    }),
  );
  return {
    team: { ...team, hotCredential: chain.hotCredential, members, drafts },
    status: chain.status,
    discarded,
    unjoinedSignerKeyHashes: [...eligible]
      .filter((key) => !joined.has(key))
      .sort(),
  };
}

/** Shared draft rules still enforce ownership and approval thresholds. */
export function committeeTeamCan(
  current: CommitteeTeamReconciliation,
  actor: string,
  operation: 'draft' | 'approve' | 'build' | 'sign' | 'invite',
): boolean {
  if (current.status.state !== 'active') return false;
  const member = current.team.members.find(({ id }) => id === actor);
  if (!member) return false;
  if (member.provenSignerKeyHashes.length > 0) return true;
  return operation === 'draft'
    ? member.roles.includes('drafter')
    : operation === 'approve' && member.roles.includes('approver');
}

/** Recheck under the same team lock immediately before publishing/building. */
export function committeeBallotDrafts(
  current: CommitteeTeamReconciliation,
  actor: string,
  draftIds: readonly string[],
): { id: string; draft: TeamDraft }[] {
  if (current.status.state !== 'active')
    throw new Error('committee_team_read_only');
  if (!committeeTeamCan(current, actor, 'build'))
    throw new Error('committee_team_forbidden');
  if (!draftIds.length || new Set(draftIds).size !== draftIds.length)
    throw new Error('invalid_team_ballot');
  return draftIds.map((id) => {
    const draft = Object.hasOwn(current.team.drafts, id)
      ? current.team.drafts[id]
      : undefined;
    if (draft?.state !== 'approved') throw new Error('draft_not_approved');
    return { id, draft };
  });
}
