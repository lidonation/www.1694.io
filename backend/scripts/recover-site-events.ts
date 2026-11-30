import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { DataSource } from 'typeorm';
import {
  describeRecoveryFailure,
  recoverSiteEvents,
} from '../src/common/site-event-recovery';

async function main() {
  const [manifestPath] = process.argv.slice(2);
  if (
    !manifestPath ||
    !process.env.SITE_RECOVERY_DATABASE_URL ||
    !process.env.CARDANO_NETWORK
  )
    throw new Error(
      'Provide manifest path, SITE_RECOVERY_DATABASE_URL and CARDANO_NETWORK',
    );
  const raw: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const db = await new DataSource({
    type: 'postgres',
    url: process.env.SITE_RECOVERY_DATABASE_URL,
  }).initialize();
  try {
    console.log(
      JSON.stringify(
        await recoverSiteEvents(db, raw, process.env.CARDANO_NETWORK),
      ),
    );
  } finally {
    await db.destroy();
  }
}
void main().catch((error: unknown) => {
  console.error(
    `Site-event recovery failed (${describeRecoveryFailure(error)}); no coverage sign-off. Inspect reviewed evidence privately.`,
  );
  process.exitCode = 1;
});
