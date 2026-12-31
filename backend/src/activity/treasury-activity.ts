import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { contractName } from '../funding-groups/group-contracts';
import { assetOf, decimalAmount } from '../treasury-contracts/contract-figures';
import type { AssetTotals } from '../treasury-contracts/treasury-record.reader';
import {
  ACTIVITY_EPOCH_CACHE_MS,
  ACTIVITY_TREASURY_EVENTS,
  type ActivityTreasury,
  type ActivityTreasuryEvent,
} from './activity.types';

/** One thing one transaction did with treasury money, dated by its block. */
export interface TreasuryActivity {
  /** Stable feed ID: `<event>:<transaction>`. */
  id: string;
  at: string;
  treasury: ActivityTreasury;
}

/**
 * Under 25 ada or US dollar tokens. Beside another asset it is only the ada an output
 * needs, and a direct send this small is a test or a top-up. Every asset we can name
 * has six decimals.
 */
const SMALL = 25_000_000n;

type Row = {
  tx_hash: string;
  event: ActivityTreasuryEvent;
  block_time: Date;
  instance_id: string;
  label: string | null;
  unavailable: ActivityTreasury['unavailable'] | null;
  /** Null for what a contract did outside its projects. */
  project_id: string | null;
  title: string | null;
  /** Null for a pause saved before pauses had an amount. */
  amounts: AssetTotals | null;
  milestones: number;
  actions: string[];
};

/**
 * A row for each transaction, event and project, or contract when there is no project.
 * The other movements are upkeep or stay inside the contract. A milestone that was paid
 * keeps the transaction that paid it, so counting them by transaction is exact.
 *
 * An item links only to what a person confirmed: its project's own actions, or the one
 * action behind the whole contract. A suggestion for a second action is enough to doubt
 * that there is only one, and a match to one project says nothing about another.
 */
export const TREASURY_ACTIVITY_SQL = `WITH matched AS MATERIALIZED (
    SELECT instance_id,project_id,action_ref,tracking,reviewer IS NOT NULL AS confirmed,
      min(action_ref) OVER contract=max(action_ref) OVER contract AS alone
    FROM treasury_action_matches WHERE network='mainnet' AND instance_id IS NOT NULL
    WINDOW contract AS (PARTITION BY instance_id))
  SELECT m.tx_hash,m.kind AS event,t.block_time,m.instance_id,c.label,
    CASE WHEN c.unbalanced_since IS NOT NULL THEN 'unbalanced' WHEN c.read_at IS NULL THEN 'not-read' END AS unavailable,
    p.project_id,p.title,m.amounts,
    (SELECT count(DISTINCT s.position) FROM treasury_milestone s
      WHERE (s.network,s.instance_id,s.funding_output)=(p.network,p.instance_id,p.funding_output)
        AND s.state='paid' AND s.changed_tx=m.tx_hash)::int AS milestones,
    ARRAY(SELECT DISTINCT a.action_ref FROM matched a
      WHERE a.instance_id=m.instance_id AND a.confirmed AND (a.project_id=p.project_id
        OR (a.alone AND (a.tracking='contract' OR p.funding_output IS NULL)))
      ORDER BY a.action_ref) AS actions
  FROM (SELECT network,instance_id,tx_hash,kind,funding_output,
      jsonb_object_agg(asset,total::text) FILTER (WHERE asset IS NOT NULL) AS amounts
    FROM (SELECT network,instance_id,tx_hash,kind,funding_output,asset,sum(amount) AS total
      FROM treasury_contract_movement WHERE network='mainnet' AND kind=ANY($1::text[])
      GROUP BY network,instance_id,tx_hash,kind,funding_output,asset) summed
    GROUP BY network,instance_id,tx_hash,kind,funding_output) m
  JOIN treasury_transaction t USING(network,instance_id,tx_hash)
  JOIN treasury_contract c USING(network,instance_id)
  LEFT JOIN treasury_project p USING(network,instance_id,funding_output)
  WHERE p.is_test IS NOT TRUE
  ORDER BY m.tx_hash,m.kind,m.instance_id,p.project_id,m.funding_output`;

/** What to show of the amounts; null when all of a direct send is too small to be news. */
function shownAmounts(totals: ReadonlyMap<string, bigint>, event: string) {
  const known: { asset: string; amount: string }[] = [];
  const large: typeof known = [];
  let unknownTokens = 0;
  for (const [unit, total] of [...totals].sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    const { ticker, decimals } = assetOf(unit);
    // An asset that has no name here keeps its own ID, and its decimals are not known.
    if (ticker === unit) {
      unknownTokens++;
      continue;
    }
    const entry = { asset: ticker, amount: decimalAmount(total, decimals) };
    known.push(entry);
    if (total >= SMALL) large.push(entry);
  }
  const significant = large.length || unknownTokens;
  if (!significant && event === 'sent_out') return null;
  return {
    amounts: significant ? large : known,
    ...(unknownTokens ? { unknownTokens } : {}),
  };
}

/** Joins everything of one kind that one transaction did into one item. */
export function treasuryActivity(rows: readonly Row[]): TreasuryActivity[] {
  const grouped = new Map<string, Row[]>();
  for (const row of rows) {
    const id = `${row.event}:${row.tx_hash}`;
    const own = grouped.get(id);
    if (own) own.push(row);
    else grouped.set(id, [row]);
  }
  return [...grouped].flatMap(([id, own]) => {
    const [{ event, tx_hash: txHash, block_time }] = own;
    const totals = new Map<string, bigint>();
    for (const { amounts } of own)
      for (const [unit, amount] of Object.entries(amounts ?? {}))
        totals.set(unit, (totals.get(unit) ?? 0n) + BigInt(amount));
    const shown = shownAmounts(totals, event);
    if (!shown) return [];
    // One part that cannot be shown leaves the total unknown, never smaller.
    const unavailable =
      own.find((row) => row.unavailable)?.unavailable ??
      (own.some(({ amounts }) => !amounts) ? 'not-read' : undefined);
    const milestones = own.reduce((sum, row) => sum + row.milestones, 0);
    const sources = new Map<string, ActivityTreasury['sources'][number]>();
    for (const row of own) {
      const name =
        row.title ?? row.project_id ?? contractName(row.instance_id, row.label);
      const source = { name, actions: row.actions };
      sources.set(JSON.stringify(source), source);
    }
    return [
      {
        id,
        at: new Date(block_time).toISOString(),
        treasury: {
          event,
          txHash,
          ...(unavailable ? { amounts: null, unavailable } : shown),
          ...(event === 'paid' && milestones && !unavailable
            ? { milestones }
            : {}),
          sources: [...sources.values()],
        },
      },
    ];
  });
}

/** What the tracked treasury contracts did, for the activity feed (#876). */
@Injectable()
export class TreasuryActivityReader {
  private readonly logger = new Logger(TreasuryActivityReader.name);
  private saved: { expires: number; items: TreasuryActivity[] } | undefined;
  private pending: Promise<TreasuryActivity[]> | undefined;

  constructor(
    @InjectDataSource() private readonly db: Pick<DataSource, 'query'>,
    private readonly config: ConfigService,
  ) {}

  /**
   * Every item, shared between readers for a minute. The feed shows the site's own chain
   * and the tracked contracts are on Mainnet, so any other site has none. A failed read
   * keeps the last good one, so a page does not lose its rows.
   */
  async read(): Promise<TreasuryActivity[]> {
    if (this.config.get<string>('CARDANO_NETWORK') !== 'mainnet') return [];
    if (this.saved && this.saved.expires > Date.now()) return this.saved.items;
    this.pending ??= this.load().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  private async load(): Promise<TreasuryActivity[]> {
    try {
      const items = treasuryActivity(
        await this.db.query<Row[]>(TREASURY_ACTIVITY_SQL, [
          ACTIVITY_TREASURY_EVENTS,
        ]),
      );
      this.saved = { expires: Date.now() + ACTIVITY_EPOCH_CACHE_MS, items };
      return items;
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown';
      this.logger.warn(`Treasury activity could not be read: ${reason}`);
      return this.saved?.items ?? [];
    }
  }
}
