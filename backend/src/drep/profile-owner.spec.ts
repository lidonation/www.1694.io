import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { ownedProfileIds } from '../common/profile-owner';
import { DRepRepository } from '../repository/voltaire/dRep.repository';
import { DrepService } from './drep.service';

const testDatabaseUrl = () =>
  process.env.TIMELINE_TEST_DATABASE_URL ??
  process.env.METRICS_TEST_DATABASE_URL ??
  process.env.QUOTA_TEST_DB_URL;

// Isolated schema, not production credentials. Mandatory like existing SQL suites.
describe('profile ownership (PostgreSQL)', () => {
  const schema = `owner_${randomUUID().replaceAll('-', '')}`;
  let db: DataSource;
  let drepService: DrepService;

  beforeAll(async () => {
    if (!testDatabaseUrl()) throw new Error('Set TIMELINE_TEST_DATABASE_URL');
    db = await new DataSource({
      type: 'postgres',
      url: testDatabaseUrl(),
      extra: { max: 1 },
    }).initialize();
    await db.query(`CREATE SCHEMA ${schema}; SET search_path TO ${schema};
      CREATE TABLE drep (id serial PRIMARY KEY,"createdAt" timestamptz DEFAULT now(),"updatedAt" timestamptz DEFAULT now(),"deletedAt" timestamptz);
      CREATE TABLE signature (id serial PRIMARY KEY,"drepId" int,"voterId" text,drep_bech32 text,"stakeKey" text,"signatureKey" text,signature text,type text,"lastSignedIn" timestamptz);
      INSERT INTO drep ("deletedAt") VALUES (NULL),(NULL),(now());
      INSERT INTO signature ("drepId","voterId",drep_bech32,"stakeKey") VALUES
        (1,'drep1a','drep1a','stake_owner'),
        (2,'','','stake_owner'),
        (3,'drep1c','drep1c','stake_owner'),
        (NULL,NULL,NULL,'stake_owner');`);
    const drepRepository = Object.assign(
      Object.create(DRepRepository.prototype),
      { voltaireDb: db },
    ) as DRepRepository;
    drepRepository.findById = async (id: number) =>
      db.query('SELECT id FROM drep WHERE id=$1', [id]);
    drepRepository.updateDrep = () => Promise.resolve({ affected: 1 } as never);
    drepService = Object.assign(Object.create(DrepService.prototype), {
      drepRepository,
    }) as DrepService;
  });
  afterAll(async () => {
    if (db?.isInitialized) {
      await db.query(`DROP SCHEMA ${schema} CASCADE`);
      await db.destroy();
    }
  });

  it('counts only completed claims on live profiles', async () => {
    await expect(ownedProfileIds(db, 'stake_owner')).resolves.toEqual([1]);
    await expect(ownedProfileIds(db, 'stake_other')).resolves.toEqual([]);
    await expect(ownedProfileIds(db, undefined)).resolves.toEqual([]);
  });

  it('returns only completed live claims belonging to the requested session stake key', async () => {
    const repository = Object.assign(Object.create(DRepRepository.prototype), {
      voltaireDb: db,
    }) as DRepRepository;
    const owned = await repository.getSessionClaimedProfiles('stake_owner');
    expect(
      owned.map((row: { claimedDRepId: number }) => row.claimedDRepId),
    ).toEqual([1]);
    await expect(
      repository.getSessionClaimedProfiles('stake_other'),
    ).resolves.toEqual([]);
    await expect(repository.getSessionClaimedProfiles('')).resolves.toEqual([]);
  });

  it('POST /dreps/:id/update is refused for a signed-in user who does not own the profile', async () => {
    await expect(
      drepService.updateDrepInfo(1, {} as never, 'stake_other'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      drepService.updateDrepInfo(2, {} as never, 'stake_owner'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets the owner update and reports an unknown profile as missing', async () => {
    await expect(
      drepService.updateDrepInfo(1, {} as never, 'stake_owner'),
    ).resolves.toEqual({ affected: 1 });
    await expect(
      drepService.updateDrepInfo(99, {} as never, 'stake_owner'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
