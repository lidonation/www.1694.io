import type { Signature } from '../entities/signatures.entity';

export const BUDGET_SESSION_CONTEXT = Symbol('BUDGET_SESSION_CONTEXT');
export const BUDGET_CYCLE_CONTEXT = Symbol('BUDGET_CYCLE_CONTEXT');
export const BUDGET_SNAPSHOT_READER = Symbol('BUDGET_SNAPSHOT_READER');

/** Verified server exchange. resolve must recheck Owner/binding locally, without network refresh. */
export interface BudgetSessionContext {
  resolve(session: Signature): Promise<{
    ownedDrepId: string | null;
    govTool: {
      stakeKey: string;
      drepId: string | null;
      accessToken: string;
      expiresAt: Date;
    } | null;
  }>;
}
/** Authoritative local cycle state; must never query GovTool during refusal checks. */
export interface BudgetCycleContext {
  isOpen(proposalId: string): Promise<boolean>;
}
export interface BudgetSnapshotReader {
  /** Final lookup independent of mutable/deleted upstream poll metadata. */
  readProposal?(proposalId: string): Promise<BudgetTally | null>;
  read(proposalId: string, pollId: string): Promise<BudgetTally | null>;
}
export interface BudgetTallySide {
  count: number;
  powerAda: string | null;
  unknownPowerCount: number;
  sharePercent: string | null;
}
export interface BudgetResponder {
  withdrawn?: boolean;
  id: string;
  drepId: string;
  vote: boolean;
  createdAt: string | null;
  powerAda: string | null;
  sharePercent: string | null;
}
export interface BudgetTally {
  proposalId: string;
  pollId: string;
  state: 'live' | 'final' | 'pending';
  snapshot: string | null;
  totalPowerAda: string | null;
  responders: BudgetResponder[];
  shareBasis: 'known_power';
  yes: BudgetTallySide;
  no: BudgetTallySide;
}
export interface BudgetEligibility {
  reasonText?: string | null;
  drepName?: string | null;
  network?: string | null;
  publishedTo?: 'GovTool';
  pollId?: string | null;
  signing?: { stakeKey: string; drepId: string | null } | null;
  canComment: boolean;
  canRespond: boolean;
  canChange: boolean;
  canWithdraw: boolean;
  reason:
    | 'signed_out'
    | 'not_a_drep'
    | 'govtool_sign_in_needed'
    | 'poll_closed'
    | 'already_responded'
    | 'unavailable'
    | null;
  drepId: string | null;
  votingPowerAda: string | null;
  response: { id: string; vote_result: boolean } | null;
}
