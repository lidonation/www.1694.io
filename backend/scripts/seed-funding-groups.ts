import 'reflect-metadata';
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../src/blockfrost/blockfrost.service';
import { RequestBudget } from '../src/blockfrost/request-budget';
import { readDrepPollPowers } from '../src/funding-groups/drep-poll-powers';
import {
  seedFundingCatalogue,
  validateCatalogue,
} from '../src/funding-groups/funding-groups.seed';

async function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const file =
    args.find((a) => a !== '--check') ??
    resolve(__dirname, '../src/funding-groups/data/catalogue-v2.json');
  const data = validateCatalogue(JSON.parse(readFileSync(file, 'utf8')));
  if (check) {
    console.log(
      `Valid: ${data.groups.length} groups, ${data.cycles.length} cycles`,
    );
    return;
  }
  const db = new DataSource({
    type: 'postgres',
    host: process.env.DATABASE_HOST,
    port: Number(process.env.DATABASE_PORT ?? 5432),
    username: process.env.DATABASE_USERNAME,
    password: process.env.DATABASE_PASSWORD,
    database: process.env.DATABASE_NAME,
  });
  await db.initialize();
  try {
    const config = new ConfigService(process.env);
    const gateway = new BlockfrostService(
      config,
      new HttpService(),
      new RequestBudget(config, db),
    );
    await seedFundingCatalogue(db, data, () =>
      readDrepPollPowers((route, query) =>
        gateway.readGatewayGovernance(route, query),
      ),
    );
    console.log(
      `Loaded: ${data.groups.length} groups, ${data.cycles.length} cycles`,
    );
  } finally {
    await db.destroy();
  }
}
main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : 'Catalogue import failed');
  process.exitCode = 1;
});
