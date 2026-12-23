import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import { DataSource, type QueryRunner } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FundingGroups1796175000000 } from '../../../../backend/src/migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../../../../backend/src/migrations/1796400000000-EntityRegistry';
import { EntityTieRoles1797001008000 } from '../../../../backend/src/migrations/1797001008000-EntityTieRoles';
import { FUNDED_ENTITY_OG_THROTTLE_MS } from '../queue';
import { FundedEntityLinks, fundedEntityWatch } from './funded-entity.watch';
import { watchHarness } from './og-watch.fixture';

const config = (network: string) =>
  ({ get: () => network }) as unknown as ConfigService;

it('queues each entity whose drawn fields changed, once, held five minutes', async () => {
  const world = new Map([
    ['guild', 'a'],
    ['office', 'b'],
  ]);
  const watch = fundedEntityWatch({ prints: async () => world });
  const h = watchHarness();
  await h.run(watch);
  world.set('guild', 'a2').set('newcomer', 'c');
  await h.run(watch);
  await h.run(watch);
  expect(h.taken()).toEqual(['funded-entity/guild', 'funded-entity/newcomer']);
  expect(h.delays.get('funded-entity')).toBe(FUNDED_ENTITY_OG_THROTTLE_MS);
});

it('refuses to guess the network', async () => {
  const query = vi.fn();
  const links = new FundedEntityLinks(
    { query } as unknown as DataSource,
    config('unset'),
  );
  await expect(links.prints()).rejects.toThrow(/network/);
  await expect(links.recipients('a#0')).rejects.toThrow(/network/);
  expect(query).not.toHaveBeenCalled();
});

const url = process.env.BUDGET_TEST_DATABASE_URL;

describe.skipIf(!url)('funded entity registry links', () => {
  const schema = `og_entities_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });
  let edit: QueryRunner;
  const links = (network = 'mainnet') =>
    new FundedEntityLinks(edit as unknown as DataSource, config(network));

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA ${schema}`);
    await db.initialize();
    edit = db.createQueryRunner();
    await new FundingGroups1796175000000().up(edit);
    await edit.startTransaction();
    await new EntityRegistry1796400000000().up(edit);
    await new EntityTieRoles1797001008000().up(edit);
    await edit.commitTransaction();
  });
  afterAll(async () => {
    await edit?.release();
    if (db.isInitialized) await db.destroy();
    if (!admin.isInitialized) return;
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.destroy();
  });

  const tie = (entity: string, digit: string, role = 'recipient') =>
    edit.query(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence,role)
        VALUES($1,'mainnet',$2,'public_record','2026-12-21','fixture',$3)`,
      [entity, `${digit.repeat(64)}#0`, role],
    );

  it('names only the entities a withdrawal pays, on the deployment network', async () => {
    await tie('ent_amaru', 'c');
    await tie('ent_intersect', 'c', 'administrator');
    const ref = `${'C'.repeat(64)}#0`;
    expect(await links().recipients(ref)).toEqual(['amaru']);
    expect(await links('preview').recipients(ref)).toEqual([]);
  });

  it('keys each entity by what its image draws', async () => {
    const before = await links().prints();
    expect([...before.keys()]).toEqual([
      'alphagrowth',
      'amaru',
      'cardano-builder-dao',
      'intersect',
    ]);
    // A description is not drawn; an administered tie is not received.
    await edit.query(
      `UPDATE entity_details SET value='"Changed"' WHERE entity_id='ent_amaru' AND field='description'`,
    );
    await tie('ent_amaru', 'f', 'administrator');
    expect(await links().prints()).toEqual(before);

    await edit.query(
      `UPDATE entity_details SET value='"Amaru Renamed"' WHERE entity_id='ent_amaru' AND field='name'`,
    );
    const renamed = await links().prints();
    expect(renamed.get('amaru')).not.toBe(before.get('amaru'));
    expect(renamed.get('intersect')).toBe(before.get('intersect'));

    await tie('ent_intersect', 'e');
    const tied = (await links().prints()).get('intersect');
    expect(tied).not.toBe(before.get('intersect'));
    // A second recipient shares the payout, so both images change.
    await tie('ent_amaru', 'e');
    expect((await links().prints()).get('intersect')).not.toBe(tied);
  });
});
