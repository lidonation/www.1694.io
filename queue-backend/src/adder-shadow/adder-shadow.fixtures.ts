import { createHash } from 'node:crypto';
import type { BlockRef, ChainPoint } from './adder-events';
import {
  type AnalyticsStore,
  type FactSet,
  type JournalChange,
  applyChanges,
  tallyFacts,
} from './analytics-projection';
import type { EventSource, SourceRow } from './shadow-consumer';

export const hash = (label: string) =>
  createHash('sha256').update(label).digest('hex');

export interface SimVote {
  voter: string;
  action: string;
  vote: 'Yes' | 'No' | 'Abstain';
}
export interface SimDelegation {
  credential: string;
  drep: string;
}
export interface SimTx {
  hash: string;
  votes?: SimVote[];
  delegations?: SimDelegation[];
  proposalDeposit?: string;
}
export interface SimBlock {
  ref: BlockRef;
  txs: SimTx[];
}

const MAGIC = 2;
const context = (b: BlockRef) => ({
  slotNumber: b.slot,
  blockNumber: b.number,
  networkMagic: MAGIC,
});

/** Adder v0.47 `event_json` documents for one block, in the order Adder emits them. */
export function blockEvents(block: SimBlock): string[] {
  const { ref } = block;
  const rows: unknown[] = [
    {
      type: 'input.block',
      timestamp: '2026-12-04T00:00:00Z',
      context: { ...context(ref), era: 'Conway' },
      payload: {
        blockHash: ref.hash,
        issuerVkey: 'aa',
        blockBodySize: 4,
        transactionCount: block.txs.length,
      },
    },
  ];
  block.txs.forEach((tx, i) => {
    const tctx = {
      ...context(ref),
      transactionIdx: i,
      transactionHash: tx.hash,
    };
    rows.push({
      type: 'input.transaction',
      timestamp: '2026-12-04T00:00:00Z',
      context: tctx,
      payload: { blockHash: ref.hash, fee: 170000, inputs: [], outputs: [] },
    });
    if (!tx.votes?.length && !tx.delegations?.length && !tx.proposalDeposit)
      return;
    rows.push({
      type: 'input.governance',
      timestamp: '2026-12-04T00:00:00Z',
      context: tctx,
      payload: {
        blockHash: ref.hash,
        proposalProcedures: tx.proposalDeposit
          ? [
              {
                index: 0,
                deposit: '@@' + tx.proposalDeposit + '@@',
                rewardAccount: 'stake_test1uq',
                actionType: 'TreasuryWithdrawal',
                actionData: { treasuryWithdrawal: {} },
                anchor: { url: 'ipfs://x', dataHash: hash('anchor') },
              },
            ]
          : undefined,
        votingProcedures: tx.votes?.map((v) => ({
          voterType: 'DRep',
          voterHash: hash(v.voter).slice(0, 56),
          voterId: `drep_${v.voter}`,
          govActionTxId: hash(v.action),
          govActionIndex: 0,
          vote: v.vote,
          anchor: { url: '', dataHash: '' },
        })),
        voteDelegationCertificates: tx.delegations?.map((d) => ({
          certificateType: 'VoteDelegation',
          stakeCredential: hash(d.credential).slice(0, 56),
          drepType: 'KeyHash',
          drepHash: hash(d.drep).slice(0, 56),
          drepId: `drep_${d.drep}`,
        })),
      },
    });
  });
  // Lovelace is written as a bare JSON number, exactly as Go encodes uint64.
  return rows.map((r) => JSON.stringify(r).replace(/"@@(\d+)@@"/g, '$1'));
}

export const rollbackEvent = (point: ChainPoint) =>
  JSON.stringify({
    type: 'input.rollback',
    timestamp: '2026-12-04T00:00:00Z',
    payload: { blockHash: point.hash, slotNumber: point.slot },
  });

/** An append-only `adder_events` stand-in: positions are arrival ids. */
export class MemoryEventLog implements EventSource {
  rows: SourceRow[] = [];
  private next = 1;
  append(json: string) {
    this.rows.push({ position: String(this.next++), json });
  }
  read(after: string, limit: number): Promise<SourceRow[]> {
    return Promise.resolve(
      this.rows
        .filter((r) => BigInt(r.position) > BigInt(after))
        .slice(0, limit),
    );
  }
}

/** Analytical store without transactions (ClickHouse-like): it can crash between facts and checkpoint. */
export class MemoryAnalyticsStore implements AnalyticsStore {
  facts: FactSet = { votes: [], delegations: [] };
  seq: string | null = null;
  failBeforeCheckpoint = false;
  checkpoint() {
    return Promise.resolve(this.seq);
  }
  apply(changes: JournalChange[], seq: string) {
    this.facts = applyChanges(this.facts, changes);
    if (this.failBeforeCheckpoint) {
      this.failBeforeCheckpoint = false;
      return Promise.reject(
        new Error('analytics store lost before checkpoint'),
      );
    }
    this.seq = seq;
    return Promise.resolve();
  }
  replace(facts: FactSet, seq: string) {
    this.facts = applyChanges({ votes: [], delegations: [] }, [
      { seq, op: 'apply', blockHash: '', ...facts },
    ]);
    this.seq = seq;
    return Promise.resolve();
  }
  tallies() {
    return Promise.resolve(tallyFacts(this.facts));
  }
}

/** Deterministic PRNG (mulberry32) so property runs are reproducible from their seed. */
export function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
