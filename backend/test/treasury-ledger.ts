import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { DataSource } from 'typeorm';
import { TreasuryActionMatches1798380000000 } from '../src/migrations/1798380000000-TreasuryActionMatches';
import { TreasuryContract1798390000000 } from '../src/migrations/1798390000000-TreasuryContract';
import { TreasuryMovements1798410000000 } from '../src/migrations/1798410000000-TreasuryMovements';
import { TreasuryBalanceCheck1798420000000 } from '../src/migrations/1798420000000-TreasuryBalanceCheck';
import { TreasurySundae1798448400000 } from '../src/migrations/1798448400000-TreasurySundae';
import { TreasuryPauseAmounts1798581600000 } from '../src/migrations/1798581600000-TreasuryPauseAmounts';
import { TreasuryReviewedViews1798860000000 } from '../src/migrations/1798860000000-TreasuryReviewedViews';
import { TreasuryVendorReview1798856400000 } from '../src/migrations/1798856400000-TreasuryVendorReview';
import { KindsOfWork1798855200000 } from '../src/migrations/1798855200000-KindsOfWork';
import matches from '../src/treasury-matches/data/action-matches-2026-12-27.json';
import type { SundaeMilestone } from '../src/treasury-contracts/milestone-evidence';
import type { TreasuryRecord } from '../src/treasury-contracts/treasury-record.reader';

const LEDGER = join(__dirname, 'treasury-ledger-2026-12-27.json.gz');

/** A site where the treasury job has never run. */
export const emptyTreasuryRecord = (): TreasuryRecord => ({
  tracked: false,
  matches: [],
  sharing: [],
  cycles: [],
  contracts: [],
  projects: [],
  unknown: [],
});

/**
 * The tables the API reads, empty but for the reviewed matches and kinds of work of the first imports.
 * Needs the entity registry; vendors that a later migration adds to it are stand-ins.
 */
export async function createTreasuryTables(db: DataSource): Promise<void> {
  const vendors = [
    ...new Set(matches.flatMap(({ vendorEntityId }) => vendorEntityId ?? [])),
  ];
  await db.transaction(async ({ queryRunner }) => {
    await queryRunner.query(
      `WITH added AS (INSERT INTO entities(id,slug,kind)
         SELECT id,replace(substr(id,5),'_','-'),'company' FROM unnest($1::text[]) id
         ON CONFLICT DO NOTHING RETURNING id,slug)
       INSERT INTO entity_slugs(slug,entity_id) SELECT slug,id FROM added`,
      [vendors],
    );
    for (const migration of [
      new TreasuryActionMatches1798380000000(),
      new TreasuryContract1798390000000(),
      new TreasuryMovements1798410000000(),
      new TreasuryBalanceCheck1798420000000(),
      new TreasurySundae1798448400000(),
      new TreasuryPauseAmounts1798581600000(),
      new KindsOfWork1798855200000(),
      new TreasuryVendorReview1798856400000(),
      new TreasuryReviewedViews1798860000000(),
    ])
      await migration.up(queryRunner);
  });
}

/**
 * What the queue worked out from all 1,371 recorded Mainnet transactions of the 15
 * contracts, up to block 14,366,359 on 27 December 2026. A test in queue-backend
 * (treasury-transactions.sql.spec.ts) keeps the file equal to its own results.
 */
export async function loadTreasuryLedger(
  db: DataSource,
  readAt = new Date(),
): Promise<void> {
  await db.query('TRUNCATE treasury_contract CASCADE');
  const ledger = JSON.parse(
    gunzipSync(readFileSync(LEDGER)).toString(),
  ) as Record<string, object[]>;
  for (const table of [
    'treasury_contract',
    'treasury_transaction',
    'treasury_project',
    'treasury_milestone',
    'treasury_contract_movement',
  ])
    await db.query(
      `INSERT INTO ${table} SELECT * FROM json_populate_recordset(NULL::${table},$1)`,
      [
        JSON.stringify(
          ledger[table].map((row) => ({
            network: 'mainnet',
            ...(table === 'treasury_contract'
              ? { read_at: readAt, found_at: readAt, balance_alerted: false }
              : {}),
            ...(table === 'treasury_transaction'
              ? {
                  block_hash: '0'.repeat(64),
                  actions: [],
                  inputs: [],
                  outputs: [],
                  withdrawn: '0',
                  donation: '0',
                }
              : {}),
            ...row,
          })),
        ),
      ],
    );
}

/** Puts projects in the last good reading of Sundae's site, in place of any before it. */
export async function loadSundaeReading(
  db: DataSource,
  projects: readonly {
    instanceId: string;
    projectId: string;
    milestones?: readonly SundaeMilestone[];
  }[],
): Promise<void> {
  await db.query('TRUNCATE treasury_sundae_reading CASCADE');
  await db.query(
    `INSERT INTO treasury_sundae_reading(network,read_at) VALUES('mainnet',now())`,
  );
  for (const { instanceId, projectId, milestones = [] } of projects)
    await db.query(
      `INSERT INTO treasury_sundae_project(network,instance_id,project_id,milestones)
       VALUES('mainnet',$1,$2,$3)`,
      [instanceId, projectId, JSON.stringify(milestones)],
    );
}
