import { historicalVotePower, validVotePower } from './vote-power';
import { bech32 } from 'bech32';
import * as C from '@emurgo/cardano-serialization-lib-nodejs';
export interface VoteChainProvider {
  getTransactionCbor(hash: string): Promise<{ cbor: string }>;
  getTransaction(hash: string): Promise<Record<string, unknown>>;
  getBlock(
    hash: string,
  ): Promise<{ epoch: number; time?: number; hash?: string; slot?: number }>;
}

export interface ChainVoteIdentity {
  voterRole?: 'drep' | 'spo' | 'constitutional_committee';
  txHash: string;
  certIndex: number;
  voter: string;
  proposalTxHash: string;
  proposalIndex: number;
  vote: 'yes' | 'no' | 'abstain';
}
export interface ChainVoteFields {
  anchorUrl: string | null;
  anchorHash: string | null;
  anchorFetched: boolean;
  blockTime: Date | null;
  voteEpoch: number | null;
  blockSlot: string;
  txIndex: number;
}
interface VoteTransaction {
  votes: C.VoterVotesJSON[];
  blockTime: Date | null;
  voteEpoch: number | null;
  blockSlot: string;
  txIndex: number;
}

export class VoteChainReader {
  private readonly transactions = new Map<string, Promise<VoteTransaction>>();

  constructor(private readonly chain: VoteChainProvider) {}

  private async transaction(hash: string): Promise<VoteTransaction> {
    let pending = this.transactions.get(hash);
    if (pending === undefined) {
      if (this.transactions.size >= 100) {
        const oldest: string | undefined = this.transactions
          .keys()
          .next().value;
        if (oldest !== undefined) this.transactions.delete(oldest);
      }
      pending = this.load(hash);
      this.transactions.set(hash, pending);
    }
    try {
      return await pending;
    } catch (error) {
      this.transactions.delete(hash);
      throw error;
    }
  }

  private async load(hash: string): Promise<VoteTransaction> {
    const [encoded, tx] = await Promise.all([
      this.chain.getTransactionCbor(hash),
      this.chain.getTransaction(hash),
    ]);
    const fixed = C.FixedTransaction.from_hex(encoded.cbor);
    const actualHash = fixed.transaction_hash();
    const body = fixed.body();
    let votes: C.VoterVotesJSON[];
    try {
      if (actualHash.to_hex() !== hash)
        throw new Error('Vote transaction hash mismatch');
      votes = body.to_js_value().voting_procedures ?? [];
    } finally {
      body.free();
      actualHash.free();
      fixed.free();
    }
    if (
      typeof tx.slot !== 'number' ||
      !Number.isSafeInteger(tx.slot) ||
      tx.slot < 0 ||
      typeof tx.index !== 'number' ||
      !Number.isSafeInteger(tx.index) ||
      tx.index < 0
    )
      throw new Error('Vote chain position unavailable');
    const validTime = (value: unknown): value is number =>
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= 0 &&
      value * 1000 <= 8640000000000000;
    const block =
      typeof tx.block === 'string' ? await this.chain.getBlock(tx.block) : null;
    let seconds: number | null = null;
    if (validTime(tx.block_time)) seconds = tx.block_time;
    else if (
      block?.hash === tx.block &&
      block?.slot === tx.slot &&
      validTime(block?.time)
    )
      seconds = block.time;
    const time = seconds === null ? null : new Date(seconds * 1000);
    return {
      votes,
      blockTime: time,
      voteEpoch:
        time && Number.isSafeInteger(block?.epoch) && block.epoch >= 0
          ? block.epoch
          : null,
      blockSlot: String(tx.slot),
      txIndex: tx.index,
    };
  }

  async read(identity: ChainVoteIdentity): Promise<ChainVoteFields> {
    const source = await this.transaction(identity.txHash);
    const role = identity.voterRole ?? 'drep';
    let matches: (voter: C.VoterJSON) => boolean;
    if (role === 'drep') {
      const drep = C.DRep.from_bech32(identity.voter);
      try {
        const value = drep.to_js_value();
        if (typeof value === 'string')
          throw new Error('Automatic options cannot cast votes');
        matches = (voter) =>
          'DRep' in voter &&
          ('KeyHash' in value
            ? 'Key' in voter.DRep && voter.DRep.Key === value.KeyHash
            : 'Script' in voter.DRep && voter.DRep.Script === value.ScriptHash);
      } finally {
        drep.free();
      }
    } else {
      let hash: string;
      let script = false;
      if (/^[a-f0-9]{56}$/i.test(identity.voter))
        hash = identity.voter.toLowerCase();
      else {
        const decoded = bech32.decode(identity.voter, 128);
        let bytes = Buffer.from(bech32.fromWords(decoded.words));
        if (role === 'spo' && decoded.prefix !== 'pool')
          throw new Error('Invalid pool voter');
        if (role === 'constitutional_committee') {
          if (
            !['cc_hot', 'cc_hot_vkh', 'cc_hot_script'].includes(decoded.prefix)
          )
            throw new Error('Invalid committee voter');
          script = decoded.prefix === 'cc_hot_script';
          if (bytes.length === 29) {
            if (![0x02, 0x03].includes(bytes[0]))
              throw new Error('Invalid CIP-129 hot credential');
            script = bytes[0] === 0x03;
            bytes = bytes.subarray(1);
          }
        }
        if (bytes.length !== 28) throw new Error('Invalid voter length');
        hash = bytes.toString('hex');
      }
      matches = (voter) => {
        if (role === 'spo')
          return 'StakingPool' in voter && voter.StakingPool === hash;
        if (!('ConstitutionalCommitteeHotCred' in voter)) return false;
        const credential = voter.ConstitutionalCommitteeHotCred;
        if (script) return 'Script' in credential && credential.Script === hash;
        return 'Key' in credential && credential.Key === hash;
      };
    }
    const procedure = source.votes
      .find(({ voter }) => matches(voter))
      ?.votes.find(
        ({ action_id }) =>
          action_id.transaction_id === identity.proposalTxHash &&
          action_id.index === identity.proposalIndex,
      )?.voting_procedure;
    if (!procedure || procedure.vote.toLowerCase() !== identity.vote)
      throw new Error('Vote transaction does not contain the requested vote');
    return {
      anchorUrl: procedure.anchor?.anchor_url ?? null,
      anchorHash: procedure.anchor?.anchor_data_hash ?? null,
      anchorFetched: true,
      blockTime: source.blockTime,
      voteEpoch: source.voteEpoch,
      blockSlot: source.blockSlot,
      txIndex: source.txIndex,
    };
  }
}

// Both sync paths may replay old pages. Only chain position, never ingestion order,
// may replace the current vote (equal position allows anchor/time backfill).
export const UPSERT_CHAIN_VOTE_SQL = `
WITH history AS (
  INSERT INTO proposal_vote_history (proposal_id,voter,voter_role,tx_hash,cert_index,vote,vote_epoch,block_slot,tx_index)
  SELECT DISTINCT ON (proposal_id,voter,voter_role,tx_hash,cert_index) * FROM (
    SELECT proposal_id,voter,voter_role,tx_hash,cert_index,vote,vote_epoch,block_slot,tx_index
      FROM proposal_votes WHERE proposal_id=$1 AND voter=$4 AND block_slot IS NOT NULL
    UNION ALL SELECT $1,$4,$13,$2,$3,$5,$7,$8::bigint,$9
  ) facts ORDER BY proposal_id,voter,voter_role,tx_hash,cert_index,vote_epoch DESC NULLS LAST
  ON CONFLICT (proposal_id,voter,voter_role,tx_hash,cert_index) DO UPDATE SET
    vote_epoch=COALESCE(EXCLUDED.vote_epoch,proposal_vote_history.vote_epoch),
    block_slot=EXCLUDED.block_slot,tx_index=EXCLUDED.tx_index
)
INSERT INTO proposal_votes (proposal_id, tx_hash, cert_index, voter_role, voter, vote,
  block_time, vote_epoch, block_slot, tx_index, anchor_url, anchor_hash, anchor_fetched, voting_power_lovelace)
VALUES ($1,$2,$3,$13,$4,$5,$6,$7,$8,$9,$10,$11,true,$12)
ON CONFLICT (proposal_id, voter) DO UPDATE SET
  tx_hash=EXCLUDED.tx_hash, cert_index=EXCLUDED.cert_index, vote=EXCLUDED.vote,
  voter_role=EXCLUDED.voter_role, block_time=EXCLUDED.block_time, vote_epoch=EXCLUDED.vote_epoch,
  block_slot=EXCLUDED.block_slot, tx_index=EXCLUDED.tx_index,
  anchor_url=EXCLUDED.anchor_url, anchor_hash=EXCLUDED.anchor_hash, anchor_fetched=true,
  voting_power_lovelace=CASE WHEN proposal_votes.tx_hash=EXCLUDED.tx_hash
    THEN COALESCE(proposal_votes.voting_power_lovelace, EXCLUDED.voting_power_lovelace)
    ELSE EXCLUDED.voting_power_lovelace END, updated_at=clock_timestamp()
WHERE proposal_votes.block_slot IS NULL OR
  (EXCLUDED.block_slot, EXCLUDED.tx_index) >=
  (proposal_votes.block_slot, COALESCE(proposal_votes.tx_index, -1))`;

export function chainVoteParams(
  proposalId: string,
  identity: ChainVoteIdentity,
  fields: ChainVoteFields,
  power: string | null = null,
): unknown[] {
  return [
    proposalId,
    identity.txHash,
    identity.certIndex,
    identity.voter,
    identity.vote,
    fields.blockTime,
    fields.voteEpoch,
    fields.blockSlot,
    fields.txIndex,
    fields.anchorUrl,
    fields.anchorHash,
    power,
    identity.voterRole ?? 'drep',
  ];
}

interface VoteDatabase {
  query<T = unknown>(sql: string, params?: unknown[]): Promise<T>;
}
interface StoredVote {
  tx_hash: string;
  cert_index: number;
  vote: ChainVoteIdentity['vote'];
  voting_power_lovelace: string | null;
  vote_epoch: number | null;
  legacy: boolean;
  complete: boolean;
}

/** Writes the vote and returns whether the chain was read for it. */
export async function persistChainVote(
  db: VoteDatabase,
  reader: Pick<VoteChainReader, 'read'>,
  proposalId: string,
  identity: ChainVoteIdentity,
  power: string | null = null,
): Promise<boolean> {
  if (
    identity.voterRole === 'constitutional_committee' ||
    !validVotePower(power)
  )
    power = null;
  const [stored] = await db.query<StoredVote[]>(
    `SELECT tx_hash, cert_index, vote, voting_power_lovelace, vote_epoch,
            block_slot IS NULL AS legacy,
            (block_slot IS NOT NULL AND anchor_fetched AND block_time IS NOT NULL
              AND vote_epoch IS NOT NULL) AS complete
       FROM proposal_votes
      WHERE proposal_id=$1 AND voter=$2 AND voter_role=$3 FOR UPDATE`,
    [proposalId, identity.voter, identity.voterRole ?? 'drep'],
  );
  // A stored vote already carrying its chain provenance never costs provider calls.
  if (
    stored?.complete &&
    stored.tx_hash === identity.txHash &&
    stored.cert_index === identity.certIndex
  ) {
    if (stored.voting_power_lovelace !== null) return false;
    if (power === null)
      power = await historicalVotePower(db, identity, stored.vote_epoch);
    if (power !== null && power !== stored.voting_power_lovelace)
      await db.query(
        `UPDATE proposal_votes SET voting_power_lovelace=$3, updated_at=clock_timestamp()
          WHERE proposal_id=$1 AND voter=$2`,
        [proposalId, identity.voter, power],
      );
    return false;
  }
  // Migration rows have no chain position. Resolve the stored transaction before
  // accepting a replayed older vote, even when its date was previously unknown.
  if (stored?.legacy && stored.tx_hash !== identity.txHash) {
    const current = {
      ...identity,
      txHash: stored.tx_hash,
      certIndex: stored.cert_index,
      vote: stored.vote,
    };
    await db.query(
      UPSERT_CHAIN_VOTE_SQL,
      chainVoteParams(
        proposalId,
        current,
        await reader.read(current),
        stored.voting_power_lovelace,
      ),
    );
  }
  const fields = await reader.read(identity);
  const resolvedPower =
    identity.voterRole === 'constitutional_committee'
      ? null
      : (power ?? (await historicalVotePower(db, identity, fields.voteEpoch)));
  await db.query(
    UPSERT_CHAIN_VOTE_SQL,
    chainVoteParams(proposalId, identity, fields, resolvedPower),
  );
  return true;
}
