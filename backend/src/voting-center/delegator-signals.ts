import { bech32 } from 'bech32';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { STAKEHOLDER } from '../action-surveys/action-surveys.contract';
import { candidates, matching } from '../action-surveys/action-survey.store';
import { RECORD_ANSWERS_SQL } from './delegator-record.sql';
import type { Choice } from './drep-queue.contract';

type AnswerRow = {
  id: string;
  action: string;
  expiry: number;
  hash: string;
  index: number;
  slot: string;
  tx_index: number;
  answers: { tag: number; question: number; option?: number }[] | null;
};
type Cursor = { slot: string; block_hash: string };
const choices = ['yes', 'no', 'abstain'] as const;
const MAX_INDEX_LAG_SLOTS = 1200n;

/** Temporary shared adapter for the #585 index; never trust an unchecked cursor. */
export async function readIndexedSignals(db: EntityManager, address: string) {
  const stake = Buffer.from(bech32.fromWords(bech32.decode(address).words));
  const [cursor]: Cursor[] = await db.query(
    'SELECT slot::text, block_hash FROM cip179_index_state WHERE id = 1',
  );
  if (!cursor) throw new Error('CIP-179 index has not been initialized');
  const rows: AnswerRow[] = await db.query(RECORD_ANSWERS_SQL, [
    stake.subarray(1).toString('hex'),
    stake[0] >> 4 === 0xe ? 0 : 1,
    STAKEHOLDER,
  ]);
  const lookup = await candidates(
    db,
    rows.map(({ hash, index }) => ({ txHash: hash, index })),
  );
  const selected = new Map<string, AnswerRow & { choice: Choice }>();
  for (const row of rows) {
    if (selected.has(row.action)) continue;
    const survey = matching(lookup, row.hash, row.index, row.expiry);
    if (!survey?.roles.includes(STAKEHOLDER)) continue;
    const option = row.answers?.find(
      (a) => a.tag === 1 && a.question === survey.question,
    )?.option;
    const choice = choices.find((c) => survey.options[c] === option);
    if (choice) selected.set(row.action, { ...row, choice });
  }
  const answers = [...selected.values()];
  return { cursor, answers };
}

const block = z.object({
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  slot: z.number().int().nonnegative(),
  epoch: z.number().int().nonnegative(),
});
export type SnapshotChain = Pick<
  BlockfrostService,
  'getLatestBlock' | 'getBlock'
>;
export interface ChainTip {
  hash: string;
  slot: string;
  epoch: number;
}

/**
 * Checks that the CIP-179 cursor block is still on the gateway's chain and
 * close to its tip, and returns that tip as the snapshot to read under.
 */
export async function verifySignalSnapshot(
  chain: SnapshotChain,
  cursor: Cursor,
  answers: { slot: string }[],
): Promise<ChainTip> {
  if (!block.shape.hash.safeParse(cursor.block_hash).success)
    throw new Error('Invalid CIP-179 cursor');
  const [tip, at] = await Promise.all([
    chain.getLatestBlock().then((b) => block.parse(b)),
    chain.getBlock(cursor.block_hash).then((b) => block.parse(b)),
  ]);
  const lag = BigInt(tip.slot) - BigInt(cursor.slot);
  if (
    lag < 0n ||
    lag > MAX_INDEX_LAG_SLOTS ||
    at.hash !== cursor.block_hash ||
    String(at.slot) !== cursor.slot
  )
    throw new Error(
      'CIP-179 index is stale or no longer on the canonical chain',
    );
  if (answers.some((answer) => BigInt(answer.slot) > BigInt(cursor.slot)))
    throw new Error('Answer is ahead of the CIP-179 cursor');
  return { hash: tip.hash, slot: String(tip.slot), epoch: tip.epoch };
}
