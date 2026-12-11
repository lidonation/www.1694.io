import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { voteKinds } from '../role-votes/role-vote-intent';
import type { buildNativeTeamVote } from './native-team-vote-builder';
import { collectNativeVoteWitnesses } from './native-vote-witnesses';
import { validApprovals, type TeamDraft, type TeamRole } from './team-draft';
import type { TeamIdentity } from './team-storage.contract';

const scope = 'network=$1 AND role=$2 AND credential=$3';
const actionScope = `${scope} AND action=$4`;
const txScope = `${actionScope} AND tx_id=$5`;
export const witnessHex = /^(?:[a-f0-9]{2}){1,256}$/i;
export type TeamSigningContext = {
  team: TeamIdentity;
  scriptHash?: string;
  authorize?: (manager: EntityManager) => Promise<{
    scriptHash: string;
    script: string;
    voterRole: 'drep' | 'committee';
  }>;
  action: string;
  subject: string;
  tipSlot: number;
};
type DraftBuild = (
  draft: TeamDraft,
  manager: EntityManager,
) => Promise<ReturnType<typeof buildNativeTeamVote>>;
const params = ({ team, action }: TeamSigningContext) => [
  team.network,
  team.role,
  team.credential,
  action,
];

/** The voter script is the team's own DRep credential, never a separate input. */
function teamScriptHash({ team, scriptHash }: TeamSigningContext) {
  if (team.role === 'committee') {
    if (!scriptHash)
      throw new ForbiddenException('Fresh committee authority required');
    return scriptHash;
  }
  let hash: string | undefined;
  try {
    hash = C.DRep.from_bech32(team.credential).to_script_hash()?.to_hex();
  } catch {
    hash = undefined;
  }
  if (!hash)
    throw new UnprocessableEntityException(
      'A native script DRep team is required',
    );
  return hash;
}

/** Internal signing state; callers must supply current chain context and use a shared fee reservation. */
@Injectable()
export class NativeTeamSigningStore {
  constructor(private readonly db: DataSource) {}

  private async lock(
    manager: EntityManager,
    context: TeamSigningContext,
    requireSigner = true,
    forUpdate = true,
  ) {
    let scriptHash =
      !requireSigner && context.team.role === 'committee'
        ? (context.scriptHash ?? '')
        : teamScriptHash(context);
    const keys = params(context);
    const [policy] = await manager.query<{ approvals_required: number }[]>(
      `SELECT approvals_required FROM voting_center_team WHERE ${scope}${forUpdate ? ' FOR UPDATE' : ''}`,
      keys.slice(0, 3),
    );
    if (!policy) throw new NotFoundException('Team not found');
    if (context.authorize)
      scriptHash = (await context.authorize(manager)).scriptHash;
    const [row] = await manager.query<{ snapshot: TeamDraft }[]>(
      `SELECT snapshot FROM voting_center_team_draft WHERE ${actionScope}`,
      keys,
    );
    if (!row) throw new NotFoundException('Draft not found');
    const [signer] = await manager.query<{ keys: string[] }[]>(
      `SELECT array_agg(key_hash) AS keys FROM voting_center_team_signer WHERE ${scope} AND subject=$4`,
      [...keys.slice(0, 3), context.subject],
    );
    if (requireSigner && !signer?.keys?.length)
      throw new ForbiddenException('Signer required');
    if (!requireSigner) {
      const members = await manager.query<unknown[]>(
        `SELECT 1 FROM voting_center_team_member WHERE ${scope} AND subject=$4`,
        [...keys.slice(0, 3), context.subject],
      );
      if (!members.length) throw new ForbiddenException('Team member required');
    }
    return {
      keys,
      draft: row.snapshot,
      signer: signer?.keys ?? [],
      policy,
      scriptHash,
    };
  }

  /** The callback builds from the locked snapshot and reserves funding in this same transaction. */
  start(context: TeamSigningContext, revision: number, build: DraftBuild) {
    return this.db.transaction(async (manager) => {
      const { keys, draft, policy, scriptHash } = await this.lock(
        manager,
        context,
      );
      if (
        draft.revision !== revision ||
        (draft.state !== 'approved' && draft.state !== 'signing')
      )
        throw new ConflictException('An approved current draft is required');
      const members = await manager.query<
        { subject: string; roles: TeamRole[] }[]
      >(
        `SELECT subject, roles FROM voting_center_team_member WHERE ${scope}`,
        keys.slice(0, 3),
      );
      const roles = new Map(members.map((m) => [m.subject, m.roles]));
      if (validApprovals(draft, roles).size < policy.approvals_required)
        throw new ConflictException('Draft approvals have changed');
      if (draft.state === 'signing') {
        const expired = await manager.query<{ tx_id: string }[]>(
          `WITH changed AS (UPDATE voting_center_team_signing SET state='discarded' WHERE ${txScope} AND ((state='collecting' AND expires_slot<=$6) OR state IN ('rejected','expired')) RETURNING tx_id) SELECT tx_id FROM changed`,
          [...keys, draft.signingTxId, context.tipSlot],
        );
        if (expired.length !== 1)
          throw new ConflictException('A transaction is already being signed');
      }
      const built = await build(draft, manager);
      const tx = C.FixedTransaction.from_hex(built.unsignedTx);
      if (
        built.txHash !== tx.transaction_hash().to_hex() ||
        String(built.ttl) !== tx.body().ttl_bignum()?.to_str() ||
        built.ttl <= context.tipSlot
      )
        throw new UnprocessableEntityException('Invalid built transaction');
      const votes = tx.body().voting_procedures();
      const voter = votes?.get_voters()?.get(0);
      const actionId =
        voter && votes?.get_governance_action_ids_by_voter(voter)?.get(0);
      if (
        !actionId ||
        `${actionId.transaction_id().to_hex()}#${actionId.index()}` !==
          context.action ||
        votes.get(voter, actionId)?.vote_kind() !== voteKinds[draft.choice]
      )
        throw new UnprocessableEntityException(
          'Built vote does not match the approved draft',
        );
      collectNativeVoteWitnesses({
        voterRole: context.team.role,
        unsignedTx: built.unsignedTx,
        scriptHash,
        tipSlot: context.tipSlot,
        fundingKeyHashes: [built.fundingKeyHash],
        witnessCbors: [],
      });
      const next = {
        ...draft,
        revision: draft.revision + 1,
        state: 'signing',
        signingTxId: built.txHash,
      };
      await manager.query(
        `INSERT INTO voting_center_team_signing (network,role,credential,action,tx_id,unsigned_tx,script_hash,funding_key_hash,expires_slot,draft_revision) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          ...keys,
          built.txHash,
          built.unsignedTx,
          scriptHash,
          built.fundingKeyHash,
          built.ttl,
          next.revision,
        ],
      );
      await manager.query(
        `UPDATE voting_center_team_draft SET snapshot=$5 WHERE ${actionScope}`,
        [...keys, next],
      );
      await manager.query(
        `INSERT INTO voting_center_team_draft_event(network,role,credential,action,revision,subject,kind,recorded_at) VALUES($1,$2,$3,$4,$5,$6,'build',clock_timestamp())`,
        [...keys, next.revision, context.subject],
      );
      return { txId: built.txHash, expiresSlot: built.ttl };
    });
  }

  /** All orchestration mutations share the draft/member lock and fresh authority check. */
  transaction<T>(
    context: TeamSigningContext,
    work: (
      manager: EntityManager,
      locked: Awaited<ReturnType<NativeTeamSigningStore['lock']>>,
    ) => Promise<T>,
    requireSigner = true,
  ) {
    return this.db.transaction(async (manager) =>
      work(manager, await this.lock(manager, context, requireSigner)),
    );
  }

  status(context: TeamSigningContext, txId: string) {
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const { keys, draft, scriptHash } = await this.lock(
        manager,
        context,
        false,
        false,
      );
      const sessionKey = [...keys, txId];
      const [row] = await manager.query<
        {
          unsigned_tx: string;
          script_hash: string;
          expires_slot: string;
          draft_revision: number;
          state: string;
        }[]
      >(
        `SELECT unsigned_tx,script_hash,expires_slot,draft_revision,state FROM voting_center_team_signing WHERE ${txScope}`,
        sessionKey,
      );
      if (!row?.unsigned_tx)
        throw new NotFoundException('Signing session not found');
      const expiresSlot = Number(row.expires_slot);
      if (
        ['pending', 'submitted', 'confirmed', 'rejected', 'expired'].includes(
          row.state,
        )
      )
        return { txId, expiresSlot, state: row.state };
      if (
        row.state !== 'collecting' ||
        draft.state !== 'signing' ||
        draft.signingTxId !== txId ||
        draft.revision !== row.draft_revision ||
        row.script_hash !== scriptHash
      )
        return { txId, expiresSlot, state: 'discarded' as const };
      if (expiresSlot <= context.tipSlot)
        return { txId, expiresSlot, state: 'expired' as const };
      const saved = await manager.query<{ witness: string }[]>(
        `SELECT witness FROM voting_center_team_witness WHERE ${txScope} ORDER BY key_hash`,
        sessionKey,
      );
      const progress = collectNativeVoteWitnesses({
        voterRole: context.team.role,
        unsignedTx: row.unsigned_tx,
        scriptHash,
        tipSlot: context.tipSlot,
        witnessCbors: saved.map((entry) => entry.witness),
        fundingKeyHashes: [],
      });
      if (progress.state === 'expired')
        return { txId, expiresSlot, state: 'expired' as const };
      return {
        txId,
        expiresSlot,
        draftRevision: row.draft_revision,
        voterRole: context.team.role,
        unsignedTx: row.unsigned_tx,
        state:
          progress.state === 'complete'
            ? ('ready' as const)
            : ('collecting' as const),
        signedKeys: progress.signedKeys,
        missingKeys: progress.missingKeys,
      };
    });
  }

  addWitness(context: TeamSigningContext, txId: string, cbor: string) {
    return this.db.transaction(async (manager) => {
      const { keys, draft, signer, scriptHash } = await this.lock(
        manager,
        context,
      );
      const sessionKey = [...keys, txId];
      const [row] = await manager.query<
        {
          unsigned_tx: string;
          script_hash: string;
          draft_revision: number;
          funding_key_hash: string;
          expires_slot: string;
          state: 'collecting' | 'discarded';
        }[]
      >(
        `SELECT unsigned_tx, script_hash, draft_revision, funding_key_hash, expires_slot, state FROM voting_center_team_signing WHERE ${txScope}`,
        sessionKey,
      );
      if (!row?.unsigned_tx)
        throw new NotFoundException('Signing session not found');
      if (
        row.state !== 'collecting' ||
        draft.state !== 'signing' ||
        draft.signingTxId !== txId ||
        draft.revision !== row.draft_revision ||
        row.script_hash !== scriptHash
      )
        return { state: 'discarded' as const };
      // bigint arrives as a string; slots stay well inside the safe integer range.
      if (Number(row.expires_slot) <= context.tipSlot)
        return { state: 'expired' as const };
      let key: string;
      try {
        if (!witnessHex.test(cbor)) throw new Error('Invalid witness');
        key = C.Vkeywitness.from_hex(cbor).vkey().public_key().hash().to_hex();
      } catch {
        throw new UnprocessableEntityException('Invalid witness');
      }
      if (!signer.includes(key) || key === row.funding_key_hash)
        throw new ForbiddenException('The witness is not from this signer');
      const saved = await manager.query<{ witness: string }[]>(
        `SELECT witness FROM voting_center_team_witness WHERE ${txScope} ORDER BY key_hash`,
        sessionKey,
      );
      let progress: ReturnType<typeof collectNativeVoteWitnesses>;
      try {
        // Funding is added only by the eventual authorized submission path.
        progress = collectNativeVoteWitnesses({
          voterRole: context.team.role,
          unsignedTx: row.unsigned_tx,
          scriptHash,
          tipSlot: context.tipSlot,
          fundingKeyHashes: [],
          witnessCbors: [...saved.map((entry) => entry.witness), cbor],
        });
      } catch {
        throw new UnprocessableEntityException(
          'Invalid, unexpected or out-of-scope witness',
        );
      }
      if (progress.state === 'expired') return progress;
      await manager.query(
        `INSERT INTO voting_center_team_witness (network,role,credential,action,tx_id,key_hash,witness) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
        [...sessionKey, key, cbor],
      );
      return {
        state:
          progress.state === 'complete'
            ? ('ready' as const)
            : ('collecting' as const),
        signedKeys: progress.signedKeys,
        missingKeys: progress.missingKeys,
      };
    });
  }
}
