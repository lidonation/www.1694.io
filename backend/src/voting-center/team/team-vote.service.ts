import { ActionSurveysService } from '../../action-surveys/action-surveys.service';
import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { blake2bHex } from 'blakejs';
import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { type EntityManager } from 'typeorm';
import { CardanoSignerService } from '../../auth/cardano-signer.service';
import { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { GatewayActions } from '../../governance/gateway-actions';
import { bodyMayVote } from '../../governance/governance-tally';
import {
  activeActions,
  assignments,
  isOpen,
} from '../../action-surveys/action-survey.store';
import { IpfsService } from '../../ipfs/ipfs.service';
import {
  platformWallet,
  providerInputs,
} from '../../voting-center-fees/platform-wallet';
import { inputRef } from '../../voting-center-fees/fee-transaction';
import {
  RESERVING_FEE_INPUTS,
  SPONSORED_LIMIT,
  feeError,
} from '../../voting-center-fees/fees.contract';
import { ROLE_VOTE_VALIDITY_SECONDS } from '../role-votes/role-vote.contract';
import { heldValidity } from '../role-votes/role-vote-intent';
import type { TeamSession } from './team-membership.contract';
import { TeamMembershipService } from './team-membership.service';
import {
  NativeTeamSigningStore,
  type TeamSigningContext,
} from './native-team-signing.store';
import { buildNativeTeamVote } from './native-team-vote-builder';
import { collectNativeVoteWitnesses } from './native-vote-witnesses';
import type { TeamVoteBuild, TeamSubmissionState } from './team-vote.contract';
import { validApprovals, type TeamRole } from './team-draft';

const EXPIRY_GRACE_SLOTS = 120;
const MAX_RATIONALE_BYTES = 64 * 1024;

const scope =
  'network=$1 AND role=$2 AND credential=$3 AND action=$4 AND tx_id=$5';
const keys = (c: TeamSigningContext, tx: string) => [
  c.team.network,
  c.team.role,
  c.team.credential,
  c.action,
  tx,
];
const tipSchema = z.object({
  slot: z.number().int().nonnegative(),
  time: z.number().int().nonnegative(),
  epoch: z.number().int().nonnegative(),
});
interface SigningRow {
  unsigned_tx: string;
  script_hash: string;
  funding_key_hash: string;
  expires_slot: string;
  draft_revision: number;
  state: string;
}

@Injectable()
export class TeamVoteService {
  constructor(
    private readonly members: TeamMembershipService,
    private readonly store: NativeTeamSigningStore,
    private readonly chain: BlockfrostService,
    private readonly gateway: GatewayActions,
    private readonly surveys: ActionSurveysService,
    private readonly ipfs: IpfsService,
    private readonly config: ConfigService,
    private readonly network: CardanoSignerService,
  ) {}

  async context(
    credential: string,
    session: TeamSession,
    action: string,
    write: boolean,
  ) {
    const member = await this.members.context(credential, session, write);
    const tipSlot = write
      ? tipSchema.parse(await this.chain.getLatestBlock()).slot
      : await this.surveys.currentSlot();
    const scriptHash =
      member.drep.kind === 'native'
        ? C.NativeScript.from_hex(member.drep.script).hash().to_hex()
        : undefined;
    const context = {
      ...member,
      action,
      tipSlot,
      scriptHash,
      authorize: write
        ? async (manager: EntityManager) => {
            const authority = await member.authorize(manager);
            const latest = tipSchema.parse(await this.chain.getLatestBlock());
            context.tipSlot = latest.slot;
            await this.openAction(member.team.role, action, latest.epoch);
            return authority;
          }
        : undefined,
    };
    return context;
  }

  private wallet() {
    const wallet = platformWallet(this.config, this.network);
    if (!wallet) return feeError('sponsorship_unavailable', 409);
    return wallet;
  }

  private async openAction(
    role: 'drep' | 'committee',
    ref: string,
    epoch: number,
  ) {
    const action = (await this.gateway.byIds([ref])).get(ref);
    if (!action || action.expiration === null || !isOpen(action, epoch))
      throw new NotFoundException('Action is not open for voting');
    if (!bodyMayVote(role, action.governance_type, null))
      throw new ForbiddenException('This role cannot vote on the action');
    return action;
  }

  private async action(
    manager: EntityManager,
    role: 'drep' | 'committee',
    ref: string,
    epoch: number,
  ) {
    const action = await this.openAction(role, ref, epoch);
    const resolved = await activeActions(manager, this.gateway, epoch, ref, {
      strictAnchors: true,
      listedActions: [action],
    });
    const [picked] = await assignments(manager, resolved);
    const survey = picked[role];
    return { action, survey };
  }

  private async rationale(comment: string) {
    if (!comment.trim()) return null;
    const document = JSON.stringify({
      '@context': {
        CIP100:
          'https://github.com/cardano-foundation/CIPs/blob/master/CIP-0100/README.md#',
        body: {
          '@id': 'CIP100:body',
          '@context': { comment: 'CIP100:comment' },
        },
      },
      hashAlgorithm: 'blake2b-256',
      body: { comment },
    });
    const bytes = Buffer.from(document, 'utf8');
    if (bytes.length > MAX_RATIONALE_BYTES)
      throw new ConflictException('Rationale is too large');
    const { ipfs_hash: cid } = z
      .object({ ipfs_hash: z.string() })
      .parse(await this.ipfs.uploadAttachmentToIPFS(bytes));
    if (!/^(?:b[a-z2-7]{20,110}|Qm[1-9A-HJ-NP-Za-km-z]{44})$/.test(cid))
      throw new BadGatewayException('Invalid IPFS address');
    return { url: `ipfs://${cid}`, hash: blake2bHex(bytes, undefined, 32) };
  }

  private async quota(
    manager: EntityManager,
    context: TeamSigningContext,
    held: boolean,
  ) {
    const [row] = await manager.query<{ count: number }[]>(
      `SELECT count(*)::int AS count FROM voting_center_fee_transaction WHERE role=$1 AND credential=$2 AND mode='sponsored' AND (state IN ('pending','submitted','confirmed') OR ($3 AND state='draft' AND expires_slot>$4))`,
      [context.team.role, context.team.credential, held, context.tipSlot],
    );
    if (row.count >= SPONSORED_LIMIT)
      return feeError('sponsorship_limit_reached', 409);
  }

  async build(
    credential: string,
    session: TeamSession,
    action: string,
    input: TeamVoteBuild,
  ) {
    const context = await this.context(credential, session, action, true);
    return this.store.start(context, input.revision, async (draft, manager) => {
      const authority = await context.authorize(manager);
      const tip = tipSchema.parse(await this.chain.getLatestBlock());
      const selected = await this.action(
        manager,
        context.team.role,
        action,
        tip.epoch,
      );
      const bounds = await this.gateway.epochBounds([
        selected.action.expiration,
      ]);
      const end = Date.parse(bounds.get(selected.action.expiration)?.end ?? '');
      if (!Number.isFinite(end)) return feeError('chain_unavailable', 503);
      const deadlineSlot = heldValidity(tip, end, ROLE_VOTE_VALIDITY_SECONDS);
      if (deadlineSlot === null)
        throw new ConflictException('Action has closed');
      const wallet = this.wallet();
      const rationale = await this.rationale(draft.rationale);
      const protocol: unknown = await this.chain.getEpochParameters();
      await manager.query('SELECT pg_advisory_xact_lock(1694,575)');
      // Expired or discarded team drafts release their reservation, never a pending send.
      await manager.query(
        `DELETE FROM voting_center_fee_transaction f WHERE f.state='draft' AND EXISTS(SELECT 1 FROM voting_center_team_signing s WHERE s.tx_id=f.tx_hash AND s.network=$1 AND s.role=$2 AND s.credential=$3 AND (s.state='discarded' OR s.expires_slot<=$4))`,
        [
          context.team.network,
          context.team.role,
          context.team.credential,
          tip.slot,
        ],
      );
      await this.quota(manager, { ...context, tipSlot: tip.slot }, true);
      const utxos = providerInputs(
        await this.chain.getAddressUtxos(wallet.address.to_bech32()),
        wallet.address,
      );
      const reserved = await manager.query<{ fee_inputs: string[] }[]>(
        `SELECT fee_inputs FROM voting_center_fee_transaction WHERE ${RESERVING_FEE_INPUTS} AND expires_slot>$1 UNION ALL SELECT fee_inputs FROM voting_center_survey_batch WHERE expires_slot>=$1`,
        [tip.slot],
      );
      const held = new Set(reserved.flatMap((r) => r.fee_inputs));
      const built = buildNativeTeamVote({
        role: context.team.role,
        action,
        choice: draft.choice,
        rationale,
        survey: input.includeSurvey ? selected.survey : null,
        script: C.NativeScript.from_hex(authority.script),
        namedSigners: input.namedSigners,
        platformAddress: wallet.address,
        inputs: utxos.filter((u) => !held.has(inputRef(u.input()))),
        tipSlot: tip.slot,
        deadlineSlot,
        protocol,
      });
      // offline_signer marks a held reservation; team signatures never pass through the individual-role sender.
      await manager.query(
        `INSERT INTO voting_center_fee_transaction(tx_hash,role,credential,mode,unsigned_tx,expires_slot,wallet_signers,fee_inputs,platform_key,offline_signer) VALUES($1,$2,$3,'sponsored',$4,$5,'{}',$6,$7,$8)`,
        [
          built.txHash,
          context.team.role,
          context.team.credential,
          built.unsignedTx,
          built.ttl,
          built.feeInputs,
          built.fundingKeyHash,
          authority.scriptHash,
        ],
      );
      return built;
    });
  }

  private async row(
    manager: EntityManager,
    context: TeamSigningContext,
    txId: string,
  ) {
    const [row] = await manager.query<SigningRow[]>(
      `SELECT unsigned_tx,script_hash,funding_key_hash,expires_slot,draft_revision,state FROM voting_center_team_signing WHERE ${scope}`,
      keys(context, txId),
    );
    if (!row?.unsigned_tx)
      throw new NotFoundException('Signing session not found');
    return row;
  }

  async submit(
    credential: string,
    session: TeamSession,
    action: string,
    txId: string,
  ) {
    const context = await this.context(credential, session, action, true);
    const prepared = await this.store.transaction(
      context,
      async (manager, { draft, policy, scriptHash }) => {
        const row = await this.row(manager, context, txId);
        if (
          ['pending', 'submitted', 'confirmed', 'rejected', 'expired'].includes(
            row.state,
          )
        )
          return { state: row.state as TeamSubmissionState };
        if (
          row.state !== 'collecting' ||
          draft.state !== 'signing' ||
          draft.signingTxId !== txId ||
          draft.revision !== row.draft_revision ||
          scriptHash !== row.script_hash
        )
          throw new ConflictException('Signing session discarded');
        const tip = tipSchema.parse(await this.chain.getLatestBlock());
        if (Number(row.expires_slot) <= tip.slot)
          throw new ConflictException('Signing session expired');
        await this.openAction(context.team.role, action, tip.epoch);
        const members = await manager.query<
          { subject: string; roles: TeamRole[] }[]
        >(
          `SELECT subject,roles FROM voting_center_team_member WHERE network=$1 AND role=$2 AND credential=$3`,
          keys(context, txId).slice(0, 3),
        );
        if (
          validApprovals(
            draft,
            new Map(members.map((m) => [m.subject, m.roles])),
          ).size < policy.approvals_required
        )
          throw new ConflictException('Approvals changed');
        const saved = await manager.query<{ witness: string }[]>(
          `SELECT witness FROM voting_center_team_witness WHERE ${scope}`,
          keys(context, txId),
        );
        const wallet = this.wallet();
        if (wallet.keyHash.to_hex() !== row.funding_key_hash)
          return feeError('sponsorship_unavailable', 409);
        const unsigned = C.FixedTransaction.from_hex(row.unsigned_tx);
        if (unsigned.transaction_hash().to_hex() !== txId)
          throw new ConflictException('Transaction changed');
        const funding = C.make_vkey_witness(
          unsigned.transaction_hash(),
          wallet.key,
        ).to_hex();
        const progress = collectNativeVoteWitnesses({
          voterRole: context.team.role,
          unsignedTx: row.unsigned_tx,
          scriptHash,
          tipSlot: tip.slot,
          fundingKeyHashes: [row.funding_key_hash],
          witnessCbors: [...saved.map((w) => w.witness), funding],
        });
        if (progress.state !== 'complete')
          throw new ConflictException('More signatures required');
        const live = new Set(
          providerInputs(
            await this.chain.getAddressUtxos(wallet.address.to_bech32()),
            wallet.address,
          ).map((u) => inputRef(u.input())),
        );
        const inputs = unsigned.body().inputs();
        for (let i = 0; i < inputs.len(); i++)
          if (!live.has(inputRef(inputs.get(i))))
            throw new ConflictException('Funding input is no longer live');
        await manager.query('SELECT pg_advisory_xact_lock(1694,575)');
        await this.quota(manager, context, false);
        const [reservation] = await manager.query<
          { state: string; unsigned_tx: string }[]
        >(
          `SELECT state,unsigned_tx FROM voting_center_fee_transaction WHERE tx_hash=$1 AND role=$2 AND credential=$3 FOR UPDATE`,
          [txId, context.team.role, context.team.credential],
        );
        if (
          reservation?.state !== 'draft' ||
          reservation.unsigned_tx !== row.unsigned_tx
        )
          throw new ConflictException('Funding reservation changed');
        await manager.query(
          `UPDATE voting_center_team_signing SET state='pending' WHERE ${scope}`,
          keys(context, txId),
        );
        await manager.query(
          `UPDATE voting_center_fee_transaction SET state='pending' WHERE tx_hash=$1`,
          [txId],
        );
        return { state: 'pending' as const, signedTx: progress.signedTx };
      },
    );
    if (!('signedTx' in prepared)) return { txId, state: prepared.state };
    // Pending is durable before egress. A crash or uncertain provider response must not make another send eligible.
    return this.store.transaction(
      context,
      async (manager, { draft, scriptHash }) => {
        const row = await this.row(manager, context, txId);
        if (
          row.script_hash !== scriptHash ||
          row.draft_revision !== draft.revision
        )
          throw new ConflictException(
            'Authority or draft changed before submission',
          );
        if (row.state !== 'pending') return { txId, state: row.state };
        const tip = tipSchema.parse(await this.chain.getLatestBlock());
        await this.openAction(context.team.role, action, tip.epoch);
        if (Number(row.expires_slot) <= tip.slot)
          return { txId, state: 'pending' };
        let state: TeamSubmissionState = 'pending';
        try {
          const result: unknown = await this.chain.submitTransaction(
            prepared.signedTx,
          );
          if (result === txId) state = 'submitted';
        } catch (error) {
          if (error instanceof HttpException && error.getStatus() === 400)
            state = 'rejected';
        }
        await this.advance(manager, context, txId, state);
        return { txId, state };
      },
    );
  }

  async addWitness(
    credential: string,
    session: TeamSession,
    action: string,
    txId: string,
    witness: string,
  ) {
    return this.store.addWitness(
      await this.context(credential, session, action, true),
      txId,
      witness,
    );
  }

  private async advance(
    manager: EntityManager,
    context: TeamSigningContext,
    txId: string,
    state: TeamSubmissionState,
  ) {
    await manager.query(
      `UPDATE voting_center_team_signing SET state=$6 WHERE ${scope}`,
      [...keys(context, txId), state],
    );
    await manager.query(
      `UPDATE voting_center_fee_transaction SET state=$2 WHERE tx_hash=$1`,
      [txId, state === 'expired' ? 'rejected' : state],
    );
  }

  async status(
    credential: string,
    session: TeamSession,
    action: string,
    txId: string,
  ) {
    const context = await this.context(credential, session, action, false);
    const state = await this.store.status(context, txId);
    if (state.state !== 'pending' && state.state !== 'submitted') return state;
    return this.store.transaction(
      context,
      async (manager) => {
        const row = await this.row(manager, context, txId);
        if (row.state !== 'pending' && row.state !== 'submitted')
          return { txId, state: row.state };
        try {
          const found = z
            .object({
              hash: z.literal(txId),
              block: z.string().regex(/^[0-9a-f]{64}$/),
            })
            .safeParse(await this.chain.getTransaction(txId));
          if (found.success) {
            await this.advance(manager, context, txId, 'confirmed');
            const [saved] = await manager.query<
              { snapshot: import('./team-draft').TeamDraft }[]
            >(
              `SELECT snapshot FROM voting_center_team_draft WHERE network=$1 AND role=$2 AND credential=$3 AND action=$4`,
              keys(context, txId).slice(0, 4),
            );
            if (
              saved?.snapshot.state === 'signing' &&
              saved.snapshot.signingTxId === txId
            ) {
              const previous = saved.snapshot;
              const next = {
                ...previous,
                state: 'voted',
                revision: previous.revision + 1,
              };
              await manager.query(
                `UPDATE voting_center_team_draft SET snapshot=$5 WHERE network=$1 AND role=$2 AND credential=$3 AND action=$4`,
                [...keys(context, txId).slice(0, 4), next],
              );
              await manager.query(
                `INSERT INTO voting_center_team_draft_event(network,role,credential,action,revision,subject,kind,recorded_at) VALUES($1,$2,$3,$4,$5,$6,'confirmed',clock_timestamp())`,
                [
                  ...keys(context, txId).slice(0, 4),
                  next.revision,
                  context.subject,
                ],
              );
            }
            return { txId, state: 'confirmed' as const };
          }
        } catch (error) {
          if (!(error instanceof HttpException && error.getStatus() === 404))
            throw error;
          if (context.tipSlot > Number(row.expires_slot) + EXPIRY_GRACE_SLOTS) {
            await this.advance(manager, context, txId, 'expired');
            return { txId, state: 'expired' as const };
          }
        }
        return { txId, state: row.state };
      },
      false,
    );
  }
}
