import 'reflect-metadata';
import 'dotenv/config';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DataSource } from 'typeorm';
import { SyncedProposalsReader } from '../src/actions-proposals/synced-proposals.reader';
import {
  cycleSlug,
  frozenCycleFileName,
  frozenCycleMeasurement,
  renderFrozenCycleSeed,
} from '../src/funding-groups/frozen-cycle-seed.contract';
import { readFrozenCycle } from '../src/funding-groups/frozen-cycle-seed';
import { FundingGroupsService } from '../src/funding-groups/funding-groups.service';

async function main() {
  const [key, ...extra] = process.argv.slice(2);
  const [group, cycle, ...rest] = (key ?? '').split('/');
  if (
    extra.length ||
    rest.length ||
    !cycleSlug.test(group) ||
    !cycleSlug.test(cycle ?? '')
  )
    throw new Error('Usage: export-frozen-cycle <group>/<cycle>');
  const db = await new DataSource({
    type: 'postgres',
    host: process.env.DATABASE_HOST,
    port: Number(process.env.DATABASE_PORT ?? 5432),
    username: process.env.DATABASE_USERNAME,
    password: process.env.DATABASE_PASSWORD,
    database: process.env.DATABASE_NAME,
    extra: { options: '-c default_transaction_read_only=on' },
  }).initialize();
  try {
    const { cycle: entry } = await new FundingGroupsService(db).findCycle(
      group,
      cycle,
    );
    if (!entry || entry.state !== 'closed')
      throw new Error(`Cycle ${key} is not closed`);
    const { skipped } = await new SyncedProposalsReader(db).read(
      group,
      entry,
      [],
    );
    const seed = await readFrozenCycle(db, group, cycle, skipped);
    const file = frozenCycleFileName(seed);
    const target = resolve(__dirname, '../src/funding-groups/data', file);
    const bytes = renderFrozenCycleSeed(seed);
    try {
      await writeFile(target, bytes, { flag: 'wx' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if ((await readFile(target, 'utf8')) !== bytes)
        throw new Error(
          `Different export already exists at ${file}; review the conflict`,
          { cause: error },
        );
    }
    console.log(
      JSON.stringify(
        {
          file,
          fingerprint: seed.certification.fingerprint,
          catalogue: {
            groupSlug: group,
            slug: cycle,
            state: 'closed',
            proposalList: {
              submittedNotImported: frozenCycleMeasurement(seed),
            },
            upstream: {
              ballotId: seed.ballot,
              ...(seed.source.module_vote_slug
                ? { moduleVoteSlug: seed.source.module_vote_slug }
                : {}),
            },
          },
        },
        null,
        2,
      ),
    );
  } finally {
    await db.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Frozen cycle export failed',
  );
  process.exitCode = 1;
});
