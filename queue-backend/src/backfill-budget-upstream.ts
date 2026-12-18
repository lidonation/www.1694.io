import { Logger, Module, type LoggerService } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { RequestBudget } from './blockfrost/request-budget';
import { BudgetUpstreamModule } from './budget-upstream/budget-upstream.module';
import { BudgetUpstreamBackfill } from './budget-upstream-sync/budget-upstream-backfill';
import { BudgetUpstreamSyncStore } from './budget-upstream-sync/budget-upstream-sync.store';
import { CertifiedFreezeStore } from './budget-upstream-sync/certified-freeze.store';
import { ClosePowersReader } from './budget-upstream-sync/close-powers.reader';
import { BudgetUpstreamVotersStore } from './budget-upstream-voters/budget-upstream-voters.store';
import { configModule, databaseModule } from './common/database-options';

/**
 * Only the stores the backfill needs: no queue workers or schedulers start, and the
 * Cardano gateway is never read because only closed cycles are accepted.
 */
@Module({
  imports: [configModule(), databaseModule(), BudgetUpstreamModule],
  providers: [
    RequestBudget,
    BudgetUpstreamSyncStore,
    CertifiedFreezeStore,
    ClosePowersReader,
    BudgetUpstreamVotersStore,
    BudgetUpstreamBackfill,
  ],
})
class BudgetUpstreamBackfillModule {}

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Logs go to stderr so stdout carries only the JSON report.
const write = (message: unknown, context?: unknown) =>
  process.stderr.write(
    `${typeof context === 'string' ? `[${context}] ` : ''}${
      message instanceof Error
        ? message.message
        : typeof message === 'string'
          ? message
          : JSON.stringify(message)
    }\n`,
  );
const stderrLogger: LoggerService = { log: write, warn: write, error: write };

export function parseCycles(args: string[]) {
  if (!args.length)
    throw new Error(
      'Usage: backfill-budget-upstream <group>/<cycle> [<group>/<cycle> ...]',
    );
  return args.map((arg) => {
    const [group_slug, cycle_slug, ...rest] = arg.split('/');
    if (
      rest.length ||
      !slug.test(group_slug ?? '') ||
      !slug.test(cycle_slug ?? '')
    )
      throw new Error(`Expected <group>/<cycle>, got "${arg}"`);
    return { group_slug, cycle_slug };
  });
}

async function main() {
  const cycles = parseCycles(process.argv.slice(2));
  const app = await NestFactory.createApplicationContext(
    BudgetUpstreamBackfillModule,
    { logger: stderrLogger },
  );
  try {
    const reports = await app.get(BudgetUpstreamBackfill).run(cycles);
    process.stdout.write(`${JSON.stringify(reports, null, 2)}\n`);
    if (reports.some((report) => !report.frozen)) process.exitCode = 2;
  } finally {
    await app.close();
  }
}

if (require.main === module)
  main().catch((error: unknown) => {
    // A voter pass reports each failed cycle inside one AggregateError.
    for (const cause of error instanceof AggregateError
      ? [error, ...(error.errors as unknown[])]
      : [error])
      Logger.error(
        cause instanceof Error
          ? cause.message
          : 'Budget upstream backfill failed',
        'BudgetUpstreamBackfill',
      );
    process.exitCode = 1;
  });
