export type TeamRole = 'drafter' | 'approver' | 'signer';

interface DraftContent {
  choice: 'yes' | 'no' | 'abstain';
  rationale: string;
  checklist?: {
    version: number;
    actionType: string;
    include: boolean;
    answers: Readonly<
      Record<string, { mark: 'yes' | 'no' | 'unsure' | null; comment: string }>
    >;
  };
}

interface DraftSnapshot extends DraftContent {
  /** Persisted compare-and-set token for every transition. */
  revision: number;
  /** Immutable content version, incremented only when a save succeeds. */
  version: number;
  author: string;
  savedAt: string;
  approvals: readonly string[];
}

export type TeamDraft = DraftSnapshot &
  (
    | { state: 'drafting' | 'waiting' | 'approved' | 'voted' }
    | { state: 'changes-requested'; changeComment: string }
    | { state: 'signing'; signingTxId: string }
  );

export type DraftCommand = { baseRevision: number } & (
  | ({ type: 'save'; confirmReset?: boolean } & DraftContent)
  | { type: 'request-approval' | 'approve' }
  | { type: 'request-changes'; comment: string }
);

export interface DraftPolicy {
  /** Current, authenticated membership and team-wide threshold. */
  roles: ReadonlyMap<string, readonly TeamRole[]>;
  approvalsRequired: number;
}

export type DraftUpdate =
  | { ok: true; draft: TeamDraft; discardedTxId?: string }
  | {
      ok: false;
      reason: 'conflict';
      currentRevision: number;
      currentAuthor: string;
      currentSavedAt: string;
    }
  | {
      ok: false;
      reason:
        | 'forbidden'
        | 'confirmation-required'
        | 'invalid-state'
        | 'invalid-comment';
    };

function hasRole(roles: readonly TeamRole[] | undefined, role: TeamRole) {
  return roles?.includes('signer') || roles?.includes(role) || false;
}

/** Approvals that still count: current approvers other than the drafter. */
export function validApprovals(
  draft: Pick<TeamDraft, 'approvals' | 'author'>,
  roles: DraftPolicy['roles'],
) {
  return new Set(
    draft.approvals.filter(
      (id) => id !== draft.author && hasRole(roles.get(id), 'approver'),
    ),
  );
}

/** Persist an accepted snapshot, any content version, and any signing-session
 * discard atomically using the same membership/policy and revision read. */
export function updateTeamDraft(
  draft: TeamDraft,
  command: DraftCommand,
  actor: string,
  policy: DraftPolicy,
  now: string,
): DraftUpdate {
  const editing =
    command.type === 'save' || command.type === 'request-approval';
  const ownDraft = actor === draft.author;
  if (
    !hasRole(policy.roles.get(actor), editing ? 'drafter' : 'approver') ||
    (command.type === 'request-approval' && !ownDraft) ||
    (!editing && ownDraft)
  ) {
    return { ok: false, reason: 'forbidden' };
  }
  if (command.baseRevision !== draft.revision) {
    return {
      ok: false,
      reason: 'conflict',
      currentRevision: draft.revision,
      currentAuthor: draft.author,
      currentSavedAt: draft.savedAt,
    };
  }
  const revision = draft.revision + 1;
  if (command.type === 'save') {
    if (
      (draft.state === 'approved' ||
        draft.state === 'signing' ||
        draft.state === 'voted') &&
      !command.confirmReset
    )
      return { ok: false, reason: 'confirmation-required' };
    return {
      ok: true,
      draft: {
        state: 'drafting',
        revision,
        version: draft.version + 1,
        author: actor,
        savedAt: now,
        choice: command.choice,
        rationale: command.rationale,
        checklist: command.checklist,
        approvals: [],
      },
      ...(draft.state === 'signing'
        ? { discardedTxId: draft.signingTxId }
        : {}),
    };
  }
  if (command.type === 'request-approval') {
    if (draft.state !== 'drafting')
      return { ok: false, reason: 'invalid-state' };
    return { ok: true, draft: { ...draft, revision, state: 'waiting' } };
  }
  if (draft.state !== 'waiting') return { ok: false, reason: 'invalid-state' };
  if (command.type === 'request-changes') {
    const comment = command.comment.trim();
    if (!comment || Array.from(comment).length > 500)
      return { ok: false, reason: 'invalid-comment' };
    return {
      ok: true,
      draft: {
        ...draft,
        revision,
        state: 'changes-requested',
        approvals: [],
        changeComment: comment,
      },
    };
  }
  if (
    !Number.isSafeInteger(policy.approvalsRequired) ||
    policy.approvalsRequired < 1
  )
    return { ok: false, reason: 'invalid-state' };
  const approvals = [...validApprovals(draft, policy.roles).add(actor)];
  const state =
    approvals.length >= policy.approvalsRequired ? 'approved' : 'waiting';
  if (
    state === draft.state &&
    approvals.length === draft.approvals.length &&
    approvals.every((id, i) => id === draft.approvals[i])
  )
    return { ok: true, draft };
  return { ok: true, draft: { ...draft, revision, state, approvals } };
}
