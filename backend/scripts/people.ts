import 'reflect-metadata';
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { DataSource, type EntityManager } from 'typeorm';
import {
  parsePeople,
  removePerson,
  seedPeople,
  validatePeople,
} from '../src/entity-registry/entity-people.seed';
import {
  checkSources,
  sampleSources,
} from '../src/entity-registry/entity-people.sources';

const USAGE = `Usage:
  people.ts check <file>    check a private people file without a database
  people.ts sources <file>  open every source and report those that do not name the person with the role or link
  people.ts sample <file>   list one source in five for a second reader
  people.ts import <file>   add its people and roles
  people.ts remove <id>     delete a person for good`;

async function withDatabase<T>(run: (manager: EntityManager) => Promise<T>) {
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
    return await db.transaction(run);
  } finally {
    await db.destroy();
  }
}

async function read(url: string) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; source check)' },
    signal: AbortSignal.timeout(20_000),
  });
  return { status: response.status, body: await response.text() };
}

async function main([command, target]: string[]) {
  if (!target) throw new Error(USAGE);
  if (command === 'remove') {
    const result = await withDatabase((m) => removePerson(m, target));
    console.log(`${target}: ${result}. Delete them from the private file too.`);
    return;
  }
  if (!['check', 'sources', 'sample', 'import'].includes(command))
    throw new Error(USAGE);
  const file = parsePeople(readFileSync(target, 'utf8'));
  if (command === 'sources') {
    const problems = await checkSources(file, read);
    for (const { personId, record, url, problem } of problems)
      console.log(`${personId}, ${record}: ${url} ${problem}`);
    console.log(`Sources to open by hand: ${problems.length}`);
    return;
  }
  if (command === 'sample') {
    for (const { personId, record, url } of sampleSources(file))
      console.log(`- [ ] ${personId}, ${record}: ${url}`);
    return;
  }
  if (command === 'check') {
    console.log(`Valid: ${validatePeople(file).people.length} people`);
    return;
  }
  const { created, added, skipped } = await withDatabase((m) =>
    seedPeople(m, file),
  );
  console.log(
    `Created: ${created} people; added ${added} records to existing people; skipped ${skipped} removed people`,
  );
}

main(process.argv.slice(2)).catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : 'Failed');
  process.exitCode = 1;
});
