import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { SentimentReadService } from '../action-sentiment-read/sentiment-read.service';
import { withdrawalTotal } from '../../governance/withdrawal-total';
import { actionFacts } from '../drep-queue.store';
import type { Request } from 'express';
import { isOpen } from '../../action-surveys/action-survey.store';
import { ActionSurveysService } from '../../action-surveys/action-surveys.service';
import {
  isOfflineVoterRole,
  type GovernanceIdentity,
} from '../../auth/governance-session.contract';
import { GovernanceSessionService } from '../../auth/governance-session.service';
import {
  GatewayActions,
  mapBounded,
  type GatewayAction,
} from '../../governance/gateway-actions';
import {
  bodyMayVote,
  securityRelevance,
} from '../../governance/governance-tally';
import type { FeeRow } from '../../voting-center-fees/fee-store';
import {
  inputRef,
  verifyWalletWitnesses,
} from '../../voting-center-fees/fee-transaction';
import { feeError } from '../../voting-center-fees/fees.contract';
import {
  governanceSigner,
  VotingCenterFeesService,
} from '../../voting-center-fees/voting-center-fees.service';
import { packDrepVotes } from '../drep-batch-packing';
import { verifyOfflineSignature } from './offline-signature';
import {
  ROLE_VOTE_VALIDITY_SECONDS,
  type RoleVote,
  type DrepUpdateBuildRequest,
  type RoleVoteBuildRequest,
  type RoleVotePlanRequest,
  type RoleVoteSignature,
  type RoleSurveyReview,
  type RoleVoteState,
  type RoleVoteTransaction,
} from './role-vote.contract';
import {
  bodyVotes,
  drepUpdateIntent,
  heldValidity,
  roleVoteIntent,
  type OfflineBallotRole,
  type ResolvedRoleVote,
} from './role-vote-intent';

/** Count each vote's encoded entries, leaving shared CBOR containers in overhead. */
function roleVoteBytes(
  role: OfflineBallotRole,
  key: C.Ed25519KeyHash,
  vote: ResolvedRoleVote,
) {
  const intent = roleVoteIntent(role, key, [vote]);
  const procedures = intent.votes.build();
  const voter = procedures.get_voters().get(0);
  const action = procedures.get_governance_action_ids_by_voter(voter).get(0);
  const response = intent.metadata
    ?.get(C.BigNum.from_str('17'))
    ?.as_list()
    ?.get(1)
    .as_list()
    ?.get(0);
  return (
    action.to_bytes().length +
    procedures.get(voter, action).to_bytes().length +
    (response?.to_bytes().length ?? 0)
  );
}

function surveyReview({
  includeSurvey,
  survey,
}: ResolvedRoleVote): RoleSurveyReview {
  if (!survey)
    return {
      surveyStatus: includeSurvey === false ? 'opted_out' : 'unavailable',
      survey: null,
    };
  const { txHash, index, source } = survey;
  return { surveyStatus: 'included', survey: { txHash, index, source } };
}

type Tip = { slot: number; time: number };
type Kept = Pick<
  FeeRow,
  | 'mode'
  | 'unsigned_tx'
  | 'expires_slot'
  | 'wallet_signers'
  | 'state'
  | 'offline_witness'
  | 'wallet_witness'
> & { tx_hash: string };

const KEY_FILES: Record<OfflineBallotRole, string> = {
  drep: 'drep.skey',
  spo: 'cold.skey',
  committee: 'cc-hot.skey',
};

/** Marks a draft's inputs as spent so the next transaction of the batch funds itself from others. */
function spendInputs(spent: Set<string>, unsignedTx: string) {
  const inputs = C.FixedTransaction.from_hex(unsignedTx).body().inputs();
  for (let i = 0; i < inputs.len(); i++) spent.add(inputRef(inputs.get(i)));
}

function stateOf(row: Kept, tip: Tip): RoleVoteState {
  if (row.state !== 'draft') return row.state;
  if (Number(row.expires_slot) <= tip.slot) return 'expired';
  if (!row.offline_witness) return 'awaiting_signature';
  return row.wallet_signers.length && !row.wallet_witness
    ? 'awaiting_wallet'
    : 'ready';
}

/** The page's view of one kept transaction, read from its stored body. */
export function describeKept(
  role: OfflineBallotRole,
  row: Kept,
  tip: Tip,
): RoleVoteTransaction {
  const tx = C.FixedTransaction.from_hex(row.unsigned_tx);
  const txHash = tx.transaction_hash().to_hex();
  const expiresSlot = Number(row.expires_slot);
  const name = `vote-${txHash.slice(0, 8)}.json`;
  const key = KEY_FILES[role];
  return {
    txHash,
    state: stateOf(row, tip),
    mode: row.mode,
    walletRequired: row.wallet_signers.length > 0,
    offlinePaymentAvailable: row.wallet_signers.length === 1,
    feeLovelace: tx.body().fee().to_str(),
    expiresSlot,
    expiresAt: new Date(
      (tip.time + (expiresSlot - tip.slot)) * 1000,
    ).toISOString(),
    votes: bodyVotes(tx),
    file: {
      name,
      envelope: {
        type: 'Tx ConwayEra',
        description: 'Ledger Cddl Format',
        cborHex: row.unsigned_tx,
      },
    },
    commands: {
      sign: `cardano-signer sign --data-hex ${txHash} --secret-key ${key} --json`,
      txid: `cardano-cli conway transaction txid --tx-file ${name}`,
      witness: `cardano-cli conway transaction witness --tx-body-file ${name} --signing-key-file ${key} --out-file ${name.replace(/\.json$/, '.witness')}`,
    },
  };
}

/** A profile update is signed in one sitting; it holds sponsored inputs only this long. */
const PROFILE_UPDATE_VALIDITY_SECONDS = 2 * 60 * 60;

/**
 * Pool and committee votes (spec 25 §7.4): planned like a DRep's ballot,
 * built and kept on 1694.io, signed away from the browser, and sent by the
 * server once every signature is kept and checked.
 */
@Injectable()
export class RoleVoteService {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly surveys: ActionSurveysService,
    private readonly gateway: GatewayActions,
    private readonly fees: VotingCenterFeesService,
    private readonly sentiment: SentimentReadService,
    private readonly chain: BlockfrostService,
  ) {}

  private async voter(request: Request, credential?: string) {
    const session = await this.sessions.require(request);
    const { role } = session;
    if (role !== 'drep' && !isOfflineVoterRole(role))
      return feeError('wrong_governance_role', 403);
    if (credential !== undefined && credential !== session.credential)
      return feeError('invalid_governance_signer', 403);
    const identity = {
      role,
      credential: session.credential,
    };
    const key = governanceSigner(identity);
    if (!key) return feeError('invalid_governance_signer', 403);
    return { role, identity, key };
  }

  private async mayVote(role: OfflineBallotRole, action: GatewayAction) {
    const security = securityRelevance(
      action.governance_type,
      role === 'spo' && action.governance_type === 'parameter_change'
        ? await this.gateway.description(action)
        : null,
    );
    return bodyMayVote(role, action.governance_type, security);
  }

  async queue(request: Request, readView = false) {
    const { role, identity } = await this.voter(request);
    const [actions, epoch] = await Promise.all([
      this.gateway.openActions(),
      this.surveys.currentEpoch(),
    ]);
    const open = actions.filter((action) => isOpen(action, epoch));
    const eligible = await mapBounded(open, (action) =>
      this.mayVote(role, action),
    );
    if (readView && eligible.includes(null))
      return feeError('chain_unavailable', 503);
    const listed = open
      .filter((_, i) => eligible[i])
      .sort((a, b) => (a.expiration ?? 0) - (b.expiration ?? 0));
    const refs = listed.map((a) => `${a.tx_hash}#${a.cert_index}`);
    const [facts, requested] = await Promise.all([
      actionFacts(this.gateway, refs, epoch).catch(() => null),
      mapBounded(listed, (action) => withdrawalTotal(this.gateway, action)),
    ]);
    const rows = listed.map((action, i) => ({
      action: refs[i],
      type: action.governance_type,
      expiryEpoch: action.expiration,
      title: facts?.get(refs[i])?.title ?? null,
      closesAt: facts?.get(refs[i])?.closesAt ?? null,
      withdrawalTotalLovelace: requested[i],
    }));
    if (!readView || (role !== 'spo' && role !== 'committee'))
      return { actions: rows };
    const [pool, metadata, details] = await Promise.all([
      role === 'spo'
        ? this.chain.getPool(identity.credential).catch(() => null)
        : null,
      role === 'spo'
        ? this.chain.getPoolMetadata(identity.credential).catch(() => null)
        : null,
      mapBounded(rows, async ({ action }) => {
        const knownVote = this.sentiment.vote(
          action,
          role,
          identity.credential,
        );
        const [vote, sentiment] = await Promise.all([
          knownVote.catch(() => undefined),
          this.sentiment.read(action, identity, knownVote).catch(() => null),
        ]);
        const panel = role === 'spo' ? sentiment?.pool : sentiment?.network;
        return {
          vote,
          signals: panel
            ? {
                count: panel.signals,
                counts: panel.counts,
                measuredAmong: panel.measuredAmong,
                tooClose: panel.flags.closeLeadPoints !== null,
              }
            : null,
        };
      }),
    ]);
    const statistics = z
      .object({
        live_delegators: z.number().int().nonnegative().optional(),
        live_stake: z.string().regex(/^\d+$/).optional(),
      })
      .safeParse(pool);
    const labels = z
      .object({ name: z.string().nullish(), ticker: z.string().nullish() })
      .safeParse(metadata);
    return {
      totalLive: open.length,
      pool:
        role === 'spo'
          ? {
              name: labels.data?.name ?? null,
              ticker: labels.data?.ticker ?? null,
              delegators: statistics.data?.live_delegators ?? null,
              stakeLovelace: statistics.data?.live_stake ?? null,
            }
          : null,
      actions: rows.map((row, i) => ({
        ...row,
        ...details[i],
      })),
    };
  }

  async eligibility(request: Request, ref: string) {
    const { role } = await this.voter(request);
    const [actions, epoch] = await Promise.all([
      this.gateway.byIds([ref]),
      this.surveys.currentEpoch(),
    ]);
    const action = actions.get(ref);
    if (!action) throw new NotFoundException('Action was not found');
    const eligible = await this.mayVote(role, action);
    if (eligible === null) return feeError('chain_unavailable', 503);
    return { eligible: eligible && isOpen(action, epoch) };
  }

  /** Every vote is on an open action the role may vote on, soonest close first. */
  private async resolve(role: OfflineBallotRole, votes: RoleVote[]) {
    const epoch = await this.surveys.currentEpoch();
    const actions = await this.gateway.byIds(votes.map(({ action }) => action));
    const open = votes.map(({ action: ref }) => {
      const action = actions.get(ref);
      if (!action || action.expiration === null || !isOpen(action, epoch))
        throw new NotFoundException('Action is not open for voting');
      return { ref, action, expiration: action.expiration };
    });
    const eligibility = await mapBounded(open, ({ action }) =>
      this.mayVote(role, action),
    );
    const closes = new Map<string, number>();
    for (const [i, { ref, expiration }] of open.entries()) {
      const allowed = eligibility[i];
      if (allowed === null) return feeError('chain_unavailable', 503);
      if (!allowed) return feeError('role_cannot_vote_on_action', 422);
      closes.set(ref, expiration);
    }
    const sorted = [...votes].sort(
      (a, b) =>
        (closes.get(a.action) ?? 0) - (closes.get(b.action) ?? 0) ||
        a.action.localeCompare(b.action),
    );
    const requested = new Set(
      votes
        .filter((vote) => vote.includeSurvey !== false)
        .map((vote) => vote.action),
    );
    const selected =
      role !== 'drep' && requested.size
        ? await this.surveys.roleAssignments(
            epoch,
            open
              .filter(({ ref }) => requested.has(ref))
              .map(({ action }) => action),
          )
        : undefined;
    return {
      votes: sorted.map((vote): ResolvedRoleVote => ({
        ...vote,
        survey:
          role === 'drep' ? null : (selected?.get(vote.action)?.[role] ?? null),
      })),
      closes,
    };
  }

  /** Sized as if the credential's earlier plan were gone, since a build replaces it. */
  private async pack(request: Request, input: RoleVotePlanRequest) {
    const { role, key } = await this.voter(request, input.credential);
    const { votes, closes } = await this.resolve(role, input.votes);
    const prepared = await this.fees.prepareBuild(
      request,
      role,
      'offlineAddress' in input.fee
        ? await this.fees.offlineVoteFunding(input.fee.offlineAddress)
        : input.fee,
      true,
      true,
    );
    // The longest validity encodes no shorter than any a group is later built with.
    const longest = { ttl: prepared.tip.slot + ROLE_VOTE_VALIDITY_SECONDS };
    const groups = packDrepVotes(votes, (candidate) => {
      const { size, maxTxSize, feeLovelace } = prepared.measure(
        roleVoteIntent(role, key, candidate),
        longest,
      );
      return { size, maxTxSize, feeLovelace };
    });
    if (prepared.remaining !== undefined && groups.length > prepared.remaining)
      return feeError('sponsorship_limit_reached', 409);
    return { role, key, closes, groups, prepared, longest };
  }

  async sponsorship(request: Request) {
    const { role } = await this.voter(request);
    return this.fees.sponsorship(request, role);
  }

  async plan(request: Request, input: RoleVotePlanRequest) {
    const { role, key, groups, prepared, longest } = await this.pack(
      request,
      input,
    );
    // Each transaction of a batch spends its own inputs, as the build does, so an unfundable split is refused at review.
    if (groups.length > 1) {
      const spent = new Set<string>();
      for (const group of groups)
        spendInputs(
          spent,
          prepared.measure(roleVoteIntent(role, key, group.votes), {
            ...longest,
            excluded: spent,
          }).unsignedTx,
        );
    }
    return {
      payerAddress: prepared.walletAddress?.to_bech32(),
      groups: groups.map((group) => {
        const voteBytes = group.votes.map((vote) =>
          roleVoteBytes(role, key, vote),
        );
        return {
          ...group,
          voteBytes,
          overheadBytes:
            group.size - voteBytes.reduce((sum, bytes) => sum + bytes, 0),
          votes: group.votes.map((vote) => {
            const { action, choice, rationale, includeSurvey } = vote;
            return {
              action,
              choice,
              rationale,
              includeSurvey: includeSurvey !== false,
              ...surveyReview(vote),
            };
          }),
        };
      }),
    };
  }

  /**
   * Builds and keeps every transaction of the reviewed plan, each on inputs of
   * its own. The plan replaces the credential's earlier unsent transactions in
   * one step, so one credential never holds more platform inputs than its
   * sponsored quota, and a refused build leaves the earlier plan in place.
   */
  async build(request: Request, input: RoleVoteBuildRequest) {
    const { role, key, closes, groups, prepared } = await this.pack(
      request,
      input,
    );
    const split = groups.map((group) =>
      group.votes.map(({ action }) => action),
    );
    if (JSON.stringify(split) !== JSON.stringify(input.groups))
      return feeError('role_vote_plan_changed', 409);
    const reviewed = new Map(
      input.votes.map(({ action, survey }) => [action, survey]),
    );
    for (const vote of groups.flatMap(({ votes }) => votes)) {
      const prior = reviewed.get(vote.action);
      const { survey } = vote;
      if (
        prior?.txHash !== survey?.txHash ||
        prior?.index !== survey?.index ||
        prior?.source !== survey?.source
      )
        return feeError('vote_survey_changed', 409);
    }
    const { tip } = prepared;
    if (tip.time === undefined) return feeError('chain_unavailable', 503);
    const now = { slot: tip.slot, time: tip.time };
    const bounds = await this.gateway.epochBounds([
      ...new Set(closes.values()),
    ]);
    const used = new Set<string>();
    const drafts = groups.map((group) => {
      const close = Math.min(
        ...group.votes.map(({ action }) =>
          Date.parse(bounds.get(closes.get(action) ?? -1)?.end ?? ''),
        ),
      );
      if (!Number.isFinite(close)) return feeError('chain_unavailable', 503);
      const ttl = heldValidity(now, close, ROLE_VOTE_VALIDITY_SECONDS);
      if (ttl === null)
        throw new NotFoundException('Action is not open for voting');
      const draft = prepared.measure(roleVoteIntent(role, key, group.votes), {
        ttl,
        excluded: used,
      });
      spendInputs(used, draft.unsignedTx);
      return { draft, ttl };
    });
    const batchId = await prepared.keepHeld(drafts.map(({ draft }) => draft));
    const transactions = drafts.map(({ draft, ttl }) =>
      describeKept(
        role,
        {
          tx_hash: draft.txHash,
          mode: draft.mode,
          unsigned_tx: draft.unsignedTx,
          expires_slot: String(ttl),
          wallet_signers: draft.walletSigners,
          state: 'draft',
          offline_witness: null,
        },
        now,
      ),
    );
    return {
      batchId,
      transactions: transactions.map((tx, i) => {
        const surveys = new Map(
          groups[i].votes.map((vote) => [vote.action, surveyReview(vote)]),
        );
        return {
          ...tx,
          votes: tx.votes.map((vote) => ({
            ...vote,
            ...surveys.get(vote.action),
          })),
        };
      }),
    };
  }

  /**
   * Builds and keeps a DRep update for the signing page, beside any vote plan
   * the DRep already holds. The certificate is for the session's own key.
   */
  async drepUpdate(request: Request, input: DrepUpdateBuildRequest) {
    const { role, key } = await this.voter(request, input.credential);
    if (role !== 'drep') return feeError('wrong_governance_role', 403);
    const prepared = await this.fees.prepareBuild(
      request,
      role,
      'offlineAddress' in input.fee
        ? await this.fees.offlineVoteFunding(input.fee.offlineAddress)
        : input.fee,
    );
    const { tip } = prepared;
    if (tip.time === undefined) return feeError('chain_unavailable', 503);
    const ttl = tip.slot + PROFILE_UPDATE_VALIDITY_SECONDS;
    const { url, hash } = input.anchor;
    const draft = prepared.measure(drepUpdateIntent(key, { url, hash }), {
      ttl,
    });
    // One held update per DRep: a rebuild replaces the last, and votes never do.
    const batchId = await prepared.keepHeld([draft], true, 'drep_update');
    return {
      batchId,
      transactions: [
        describeKept(
          role,
          {
            tx_hash: draft.txHash,
            mode: draft.mode,
            unsigned_tx: draft.unsignedTx,
            expires_slot: String(ttl),
            wallet_signers: draft.walletSigners,
            state: 'draft',
            offline_witness: null,
          },
          { slot: tip.slot, time: tip.time },
        ),
      ],
    };
  }

  async list(request: Request) {
    const { role, identity } = await this.voter(request);
    const tip = await this.fees.currentTip();
    const rows = await this.fees.heldDrafts(identity, tip.slot);
    return { transactions: rows.map((row) => describeKept(role, row, tip)) };
  }

  private async kept(identity: GovernanceIdentity, txHash: string) {
    const row = await this.fees.heldDraft(identity, txHash);
    if (!row.offline_signer) return feeError('fee_transaction_not_found', 404);
    return { ...row, tx_hash: txHash, offline_signer: row.offline_signer };
  }

  async read(request: Request, txHash: string) {
    const { role, identity } = await this.voter(request);
    const [row, tip] = await Promise.all([
      this.kept(identity, txHash),
      this.fees.currentTip(),
    ]);
    return describeKept(role, row, tip);
  }

  /**
   * Verification keeps the proof but never broadcasts. The batch endpoint is
   * the only way to submit a role vote.
   */
  async sign(request: Request, txHash: string, input: RoleVoteSignature) {
    const { role, identity } = await this.voter(request, input.credential);
    const [row, tip] = await Promise.all([
      this.kept(identity, txHash),
      this.fees.currentTip(),
    ]);
    if (row.state !== 'draft') return describeKept(role, row, tip);
    if (Number(row.expires_slot) <= tip.slot)
      return feeError('role_vote_expired', 409);
    const tx = C.FixedTransaction.from_hex(row.unsigned_tx);
    if (
      input.method === 'payment-wallet' ||
      input.method === 'payment-cardano-signer'
    ) {
      if (!row.role_batch_id || !row.wallet_signers.length)
        return feeError('invalid_wallet_witness', 409);
      let payment: string;
      if (input.method === 'payment-cardano-signer') {
        if (row.wallet_signers.length !== 1)
          return feeError('invalid_wallet_witness', 409);
        const keys = C.Vkeywitnesses.new();
        keys.add(
          verifyOfflineSignature(tx, row.wallet_signers[0], {
            ...input,
            method: 'cardano-signer',
          }),
        );
        const set = C.TransactionWitnessSet.new();
        set.set_vkeys(keys);
        payment = set.to_hex();
      } else {
        verifyWalletWitnesses(tx, row.wallet_signers, input.witness);
        payment = input.witness;
      }
      if (!row.wallet_witness)
        await this.fees.keepWalletWitness(identity, txHash, payment);
    } else {
      const witness = verifyOfflineSignature(
        tx,
        row.offline_signer,
        input,
      ).to_hex();
      if (!row.offline_witness)
        await this.fees.keepOfflineWitness(identity, txHash, witness);
    }
    return describeKept(role, await this.kept(identity, txHash), tip);
  }

  async resumableBatches(request: Request) {
    const { role, identity } = await this.voter(request);
    if (!isOfflineVoterRole(role))
      return feeError('wrong_governance_role', 403);
    const tip = await this.fees.currentTip();
    return {
      batches: await this.fees.resumableRoleBatches(identity, tip.slot),
    };
  }

  async batch(request: Request, id: string) {
    const { role, identity } = await this.voter(request);
    const [rows, tip] = await Promise.all([
      this.fees.roleBatch(identity, id),
      this.fees.currentTip(),
    ]);
    if (!rows.length) return feeError('fee_transaction_not_found', 404);
    if (rows.length !== rows[0].role_batch_size)
      return feeError('role_vote_plan_changed', 409);
    const transactions = await mapBounded(rows, async (row) => {
      const tx = describeKept(role, row, tip);
      if (tx.state !== 'pending' && tx.state !== 'submitted') return tx;
      const { state } = await this.fees.status(request, row.tx_hash);
      return state === 'draft' ? tx : { ...tx, state };
    });
    return { batchId: id, transactions };
  }

  async sendBatch(request: Request, id: string) {
    const { role, identity } = await this.voter(request);
    const rows = await this.fees.roleBatch(identity, id);
    if (!rows.length) return feeError('fee_transaction_not_found', 404);
    if (rows.length !== rows[0].role_batch_size)
      return feeError('role_vote_plan_changed', 409);
    const hashes = rows.map((row) => row.tx_hash);
    const tip = await this.fees.currentTip();
    const transactions = [];
    for (const row of rows) {
      const { state } = await this.fees.send(identity, row.tx_hash, undefined, {
        id,
        hashes,
      });
      transactions.push(describeKept(role, { ...row, state }, tip));
    }
    return { batchId: id, transactions };
  }
}
