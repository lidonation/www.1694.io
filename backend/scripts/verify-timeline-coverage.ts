import 'reflect-metadata';
import { readFileSync, statSync } from 'node:fs';
import { DataSource } from 'typeorm';
import {
  describeCoverageFailure,
  reconcileTimelineCoverage,
} from '../src/governance/timeline-reconciliation';
import { timelineCoverageNetwork } from '../src/governance/timeline-coverage';

async function main() {
  const [path] = process.argv.slice(2);
  const url = process.env.TIMELINE_COVERAGE_DATABASE_URL;
  const network = timelineCoverageNetwork();
  if (!path || !url || !network || statSync(path).size > 32 * 1024 * 1024)
    throw new Error(
      'Provide a bounded manifest, database URL and explicit network',
    );
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
  const db = await new DataSource({ type: 'postgres', url }).initialize();
  try {
    const receipt = await reconcileTimelineCoverage(db, raw, network);
    console.log(JSON.stringify(receipt));
    if (receipt.state !== 'verified') process.exitCode = 1;
  } finally {
    await db.destroy();
  }
}
void main().catch((error: unknown) => {
  console.error(
    `Coverage verification failed; no sign-off (${describeCoverageFailure(error)}). Inspect evidence privately.`,
  );
  process.exitCode = 1;
});
