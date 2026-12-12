import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
  readLiveDonorNames,
  removeDonorName,
  replaceDonorName,
} from './donation-donor-names.store';
import type {
  DonorNameSource,
  ProvedDonorName,
} from './donation-donor-names.contract';
import { AddTreasuryHistory1796218000000 } from '../migrations/1796218000000-AddTreasuryHistory';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { DonationDonorNames1796420000000 } from '../migrations/1796420000000-DonationDonorNames';

const url =
  process.env.QUOTA_TEST_DB_URL ?? process.env.METRICS_TEST_DATABASE_URL;

describe.skipIf(!url)('donor-name schema on PostgreSQL', () => {
  const schema = `donor_${randomUUID().replaceAll('-', '')}`;
  const migration = new DonationDonorNames1796420000000();
  let db: DataSource, admin: DataSource, entity: string;
  const insert = (overrides = '') =>
    db.query<Record<string, unknown>[]>(`INSERT INTO donation_donor_names
    (network,epoch,reference,stake_address,drep_profile_id,entity_id,method,proved_at,challenge_id)
    VALUES ('mainnet',1,'donation','stake_a',${overrides || "1,NULL,'signed_message',now(),'challenge'"})`);

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA ${schema}`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const r = db.createQueryRunner();
    await r.connect();
    try {
      await r.query(`CREATE TABLE drep (id serial PRIMARY KEY,"deletedAt" timestamptz);
        CREATE TABLE signature (id serial PRIMARY KEY,"drepId" int REFERENCES drep(id),"stakeKey" text,drep_bech32 text,"voterId" text);`);
      await new FundingGroups1796175000000().up(r);
      await r.startTransaction();
      await new EntityRegistry1796400000000().up(r);
      await r.commitTransaction();
      await new AddTreasuryHistory1796218000000().up(r);
      await r.query(`INSERT INTO treasury_epochs
        (network,epoch,treasury,reserves,fees,deposits_stake,deposits_drep,deposits_proposal,withdrawals_paid,withdrawals_unpaid,incomplete_reason,read_at)
        SELECT network,1,1,1,1,1,1,1,0,0,'missing_opening',now() FROM unnest(ARRAY['mainnet','preview']) network;
        INSERT INTO treasury_movements (network,epoch,kind,reference,amount,tx_hash,occurred_at,paying_addresses)
        SELECT network,1,'donation','donation',1,repeat('a',64),now(),
          '[{"address":"addr_a","stake_address":"stake_a"},{"address":"addr_a2","stake_address":"stake_a"},{"address":"addr_b","stake_address":"stake_b"},{"address":"enterprise","stake_address":null}]'::jsonb
        FROM unnest(ARRAY['mainnet','preview']) network;
        INSERT INTO treasury_movements VALUES ('mainnet',1,'proposal_deposit','deposit',1,repeat('b',64),now(),NULL);`);
      // Apply after the history already exists, as it will on a deployed database.
      await migration.up(r);
      [{ id: entity }] = (await r.query(
        'SELECT id FROM entities ORDER BY id LIMIT 1',
      )) as { id: string }[];
    } finally {
      await r.release();
    }
  });
  beforeEach(async () => {
    await db.query<
      Record<string, unknown>[]
    >(`TRUNCATE donation_donor_names; DELETE FROM signature; DELETE FROM drep;
      INSERT INTO drep(id) VALUES (1),(2);
      INSERT INTO signature ("drepId","stakeKey",drep_bech32,"voterId") VALUES
        (1,'stake_a','drep1','drep1'),(1,'stake_b','drep1','drep1'),(2,'stake_b','drep2','drep2');
      UPDATE entities SET approved_claim_count=1;`);
  });
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.destroy();
    }
  });

  it('requires exactly one existing source, known method, finite proof, challenge, and consistent removal metadata', async () => {
    for (const values of [
      "NULL,NULL,'signed_message',now(),'c'",
      `1,'${entity}','signed_message',now(),'c'`,
      "999,NULL,'signed_message',now(),'c'",
      "1,NULL,'login',now(),'c'",
      "1,NULL,'signed_message','infinity','c'",
      "1,NULL,'signed_message',now(),''",
    ])
      await expect(insert(values)).rejects.toThrow();
    await insert();
    await expect(
      db.query<Record<string, unknown>[]>(
        `UPDATE donation_donor_names SET removal_reason='replaced'`,
      ),
    ).rejects.toThrow();
    await expect(
      db.query<Record<string, unknown>[]>(
        `UPDATE donation_donor_names SET removed_at=now(),removal_reason='unknown'`,
      ),
    ).rejects.toThrow();
    await expect(
      db.query<Record<string, unknown>[]>(
        `UPDATE donation_donor_names SET removed_at=proved_at-interval '1 second',removal_reason='replaced'`,
      ),
    ).rejects.toThrow();
    expect(
      (
        await db.query<Record<string, unknown>[]>(
          `SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name='donation_donor_names'`,
          [schema],
        )
      ).map((r) => r.column_name),
    ).not.toContain('name');
  });

  it('allows one live name per network, reference and stake, keeps ended rows and forbids revival', async () => {
    await insert();
    await expect(insert()).rejects.toThrow(/unique/);
    await db.query<Record<string, unknown>[]>(
      `UPDATE donation_donor_names SET removed_at=now(),removal_reason='replaced'`,
    );
    await insert(`NULL,'${entity}','signed_message_offline',now(),'c2'`);
    await expect(
      db.query<Record<string, unknown>[]>(
        `UPDATE donation_donor_names SET removed_at=NULL,removal_reason=NULL WHERE removal_reason='replaced'`,
      ),
    ).rejects.toThrow();
    await db.query<
      Record<string, unknown>[]
    >(`INSERT INTO donation_donor_names(network,epoch,reference,stake_address,drep_profile_id,method,proved_at,challenge_id)
      VALUES ('preview',1,'donation','stake_a',1,'signed_message',now(),'p'),('mainnet',1,'donation','stake_b',2,'signed_message',now(),'b')`);
    expect(
      await db.query<Record<string, unknown>[]>(
        `SELECT count(*)::int AS total,count(*) FILTER(WHERE removed_at IS NULL)::int AS live FROM donation_donor_names`,
      ),
    ).toEqual([{ total: 4, live: 3 }]);
  });

  it('refuses nonpaying and absent stake keys, forfeited deposits, wrong networks and nonexistent donations', async () => {
    await insert();
    for (const [field, value] of [
      ['stake_address', "'wrong'"],
      ['stake_address', "''"],
      ['reference', "'deposit'"],
      ['reference', "'missing'"],
      ['network', "'preprod'"],
    ]) {
      await expect(
        db.query<
          Record<string, unknown>[]
        >(`INSERT INTO donation_donor_names(network,epoch,reference,stake_address,drep_profile_id,method,proved_at,challenge_id)
        SELECT ${field === 'network' ? value : 'network'},epoch,${field === 'reference' ? value : 'reference'},${field === 'stake_address' ? value : 'stake_address'},drep_profile_id,method,proved_at,challenge_id FROM donation_donor_names LIMIT 1`),
      ).rejects.toThrow();
    }
  });

  it('ends only the lost DRep ownership, including changed signatures, but not incomplete or other-wallet claims', async () => {
    await insert();
    await db.query<
      Record<string, unknown>[]
    >(`INSERT INTO donation_donor_names(network,epoch,reference,stake_address,drep_profile_id,method,proved_at,challenge_id)
      VALUES ('mainnet',1,'donation','stake_b',2,'signed_message',now(),'other');
      INSERT INTO signature("drepId","stakeKey",drep_bech32,"voterId") VALUES (1,'stake_a','','');`);
    await db.query<Record<string, unknown>[]>(
      `UPDATE signature SET "voterId"=NULL WHERE "drepId"=1 AND "stakeKey"='stake_a'`,
    );
    expect(
      await db.query<Record<string, unknown>[]>(
        `SELECT stake_address,removal_reason FROM donation_donor_names ORDER BY stake_address`,
      ),
    ).toEqual([
      { stake_address: 'stake_a', removal_reason: 'claim_ended' },
      { stake_address: 'stake_b', removal_reason: null },
    ]);
    await expect(insert()).rejects.toThrow(/claim/);
    await db.query<Record<string, unknown>[]>(
      `UPDATE drep SET "deletedAt"=now() WHERE id=2`,
    );
    expect(
      (
        await db.query<Record<string, unknown>[]>(
          `SELECT removal_reason FROM donation_donor_names WHERE stake_address='stake_b'`,
        )
      )[0].removal_reason,
    ).toBe('claim_ended');
  });

  it('keeps names while another completed ownership proof remains, then ends on deletion and never restores on reclaim', async () => {
    await insert();
    await db.query<
      Record<string, unknown>[]
    >(`INSERT INTO signature("drepId","stakeKey",drep_bech32,"voterId") VALUES (1,'stake_a','drep1','drep1');
      DELETE FROM signature WHERE id=(SELECT min(id) FROM signature WHERE "drepId"=1 AND "stakeKey"='stake_a')`);
    expect(
      (
        await db.query<Record<string, unknown>[]>(
          `SELECT removed_at FROM donation_donor_names`,
        )
      )[0].removed_at,
    ).toBeNull();
    await db.query<
      Record<string, unknown>[]
    >(`DELETE FROM signature WHERE "drepId"=1 AND "stakeKey"='stake_a';
      INSERT INTO signature("drepId","stakeKey",drep_bech32,"voterId") VALUES (1,'stake_a','drep1','drep1')`);
    expect(
      (
        await db.query<Record<string, unknown>[]>(
          `SELECT removal_reason FROM donation_donor_names`,
        )
      )[0].removal_reason,
    ).toBe('claim_ended');
  });

  it('ends entity names at the last claim withdrawal, in the same transaction and without affecting DReps', async () => {
    await insert(`NULL,'${entity}','signed_message',now(),'e'`);
    await db.query<
      Record<string, unknown>[]
    >(`INSERT INTO donation_donor_names(network,epoch,reference,stake_address,drep_profile_id,method,proved_at,challenge_id)
      VALUES ('mainnet',1,'donation','stake_b',2,'signed_message',now(),'other');`);
    await db.query('UPDATE entities SET approved_claim_count=2 WHERE id=$1', [
      entity,
    ]);
    await db.query('UPDATE entities SET approved_claim_count=1 WHERE id=$1', [
      entity,
    ]);
    expect(
      await db.query(
        'SELECT removed_at FROM donation_donor_names WHERE entity_id=$1',
        [entity],
      ),
    ).toEqual([{ removed_at: null }]);
    await db.transaction(async (tx) => {
      await tx.query<Record<string, unknown>[]>(
        'UPDATE entities SET approved_claim_count=0 WHERE id=$1',
        [entity],
      );
      expect(
        (
          await tx.query<Record<string, unknown>[]>(
            'SELECT removal_reason FROM donation_donor_names WHERE entity_id=$1',
            [entity],
          )
        )[0].removal_reason,
      ).toBe('claim_ended');
    });
    expect(
      (
        await db.query<Record<string, unknown>[]>(
          `SELECT removed_at FROM donation_donor_names WHERE drep_profile_id=2`,
        )
      )[0].removed_at,
    ).toBeNull();
    await expect(
      insert(`NULL,'${entity}','signed_message',now(),'new'`),
    ).rejects.toThrow(/claim/);
  });

  it('rolls back claim ending with the source transaction', async () => {
    await insert();
    await expect(
      db.transaction(async (tx) => {
        await tx.query<Record<string, unknown>[]>('DELETE FROM signature');
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(
      (
        await db.query<Record<string, unknown>[]>(
          'SELECT removed_at FROM donation_donor_names',
        )
      )[0].removed_at,
    ).toBeNull();
  });

  const proof = (changes: Partial<ProvedDonorName> = {}): ProvedDonorName => ({
    network: 'mainnet',
    reference: 'donation',
    stakeAddress: 'stake_a',
    source: { drepProfileId: 1 },
    method: 'signed_message',
    provedAt: new Date('2024-01-01T00:00:00Z'),
    challengeId: 'naming-proof',
    ...changes,
  });

  it('replaces atomically, retaining only pointers and the old proof with its replaced reason', async () => {
    await replaceDonorName(db, proof());
    const latest = await replaceDonorName(
      db,
      proof({
        source: { entityId: entity },
        method: 'signed_message_offline',
        challengeId: 'second-proof',
      }),
    );
    expect(await readLiveDonorNames(db, 'mainnet', 'donation')).toEqual([
      latest,
    ]);
    expect(latest).toMatchObject({
      entityId: entity,
      drepProfileId: null,
      provedAt: new Date('2024-01-01T00:00:00Z'),
    });
    expect(latest).not.toHaveProperty('challengeId');
    expect(latest).not.toHaveProperty('removalReason');
    expect(
      await db.query<Record<string, unknown>[]>(
        `SELECT challenge_id,removal_reason FROM donation_donor_names ORDER BY id`,
      ),
    ).toEqual([
      { challenge_id: 'naming-proof', removal_reason: 'replaced' },
      { challenge_id: 'second-proof', removal_reason: null },
    ]);
  });

  it('rolls back a replacement if the new source or proof is invalid', async () => {
    const original = await replaceDonorName(db, proof());
    await expect(
      replaceDonorName(db, proof({ source: { drepProfileId: 999 } })),
    ).rejects.toThrow();
    await expect(
      replaceDonorName(db, proof({ challengeId: '' })),
    ).rejects.toThrow();
    expect(await readLiveDonorNames(db, 'mainnet', 'donation')).toEqual([
      original,
    ]);
    expect(
      await db.query('SELECT count(*)::int AS total FROM donation_donor_names'),
    ).toEqual([{ total: 1 }]);
  });

  it('removes just the holder slot without a signature and leaves no live trace, even after re-claim', async () => {
    const input = proof();
    await replaceDonorName(db, input);
    await replaceDonorName(db, proof({ network: 'preview' }));
    await replaceDonorName(
      db,
      proof({ stakeAddress: 'stake_b', source: { drepProfileId: 2 } }),
    );
    expect(await removeDonorName(db, { ...input, stakeAddress: 'wrong' })).toBe(
      false,
    );
    expect(await removeDonorName(db, input)).toBe(true);
    expect(await removeDonorName(db, input)).toBe(false);
    expect(
      (await readLiveDonorNames(db, 'mainnet', 'donation')).map(
        (n) => n.stakeAddress,
      ),
    ).toEqual(['stake_b']);
    expect(await readLiveDonorNames(db, 'preview', 'donation')).toHaveLength(1);
    expect(
      await db.query(
        `SELECT removal_reason FROM donation_donor_names WHERE stake_address='stake_a' AND network='mainnet'`,
      ),
    ).toEqual([{ removal_reason: 'removed_by_holder' }]);
  });

  it('serializes competing replacements and never returns more than one live wallet name', async () => {
    const results = await Promise.all([
      replaceDonorName(db, proof({ challengeId: 'first' })),
      replaceDonorName(
        db,
        proof({ challengeId: 'second', source: { entityId: entity } }),
      ),
    ]);
    const live = await readLiveDonorNames(db, 'mainnet', 'donation');
    expect(live).toHaveLength(1);
    expect(results.map((n) => n.id)).toContain(live[0].id);
    expect(
      await db.query(
        `SELECT removal_reason FROM donation_donor_names ORDER BY removed_at NULLS FIRST`,
      ),
    ).toEqual([{ removal_reason: null }, { removal_reason: 'replaced' }]);
  });

  it('serializes reproof against claim withdrawal without a deadlock or a surviving stale name', async () => {
    const sources: DonorNameSource[] = [
      { drepProfileId: 1 },
      { entityId: entity },
    ];
    for (const source of sources) {
      await db.query('TRUNCATE donation_donor_names');
      await replaceDonorName(db, proof({ source }));
      const results = await Promise.allSettled([
        replaceDonorName(db, proof({ source, challengeId: 'reproof' })),
        db.transaction(async (tx) => {
          if ('drepProfileId' in source)
            await tx.query(
              'DELETE FROM signature WHERE "drepId"=$1 AND "stakeKey"=$2',
              [source.drepProfileId, 'stake_a'],
            );
          else
            await tx.query(
              'UPDATE entities SET approved_claim_count=0 WHERE id=$1',
              [source.entityId],
            );
        }),
      ]);
      expect(results[1].status).toBe('fulfilled');
      expect(await readLiveDonorNames(db, 'mainnet', 'donation')).toEqual([]);
      expect(
        await db.query(
          `SELECT DISTINCT removal_reason FROM donation_donor_names WHERE removed_at IS NOT NULL AND removal_reason<>'replaced'`,
        ),
      ).toEqual([{ removal_reason: 'claim_ended' }]);
    }
  });

  it('refuses storage writes for deposits or nonpaying wallets', async () => {
    await expect(
      replaceDonorName(db, proof({ reference: 'deposit' })),
    ).rejects.toThrow();
    await expect(
      replaceDonorName(db, proof({ stakeAddress: 'other' })),
    ).rejects.toThrow();
    expect(await readLiveDonorNames(db, 'mainnet', 'donation')).toEqual([]);
  });

  it('distinguishes a missing donation from an ambiguous reference', async () => {
    await expect(
      replaceDonorName(db, proof({ reference: 'missing' })),
    ).rejects.toThrow(/not found/);
    await db.query(`INSERT INTO treasury_epochs
      (network,epoch,treasury,reserves,fees,deposits_stake,deposits_drep,deposits_proposal,withdrawals_paid,withdrawals_unpaid,incomplete_reason,read_at)
      VALUES ('mainnet',2,1,1,1,1,1,1,0,0,'missing_opening',now());
      INSERT INTO treasury_movements (network,epoch,kind,reference,amount,tx_hash,occurred_at,paying_addresses)
      SELECT 'mainnet',epoch,'donation','dup',1,repeat('c',64),now(),'[{"address":"addr_a","stake_address":"stake_a"}]'::jsonb
      FROM unnest(ARRAY[1,2]) epoch`);
    try {
      await expect(
        replaceDonorName(db, proof({ reference: 'dup' })),
      ).rejects.toThrow(/ambiguous/);
    } finally {
      await db.query(`DELETE FROM treasury_movements WHERE reference='dup';
        DELETE FROM treasury_epochs WHERE network='mainnet' AND epoch=2`);
    }
  });

  it('tolerates small clock skew on a fresh proof but refuses a future one', async () => {
    await insert("1,NULL,'signed_message',now()+interval '30 seconds','skew'");
    expect(
      await removeDonorName(db, {
        network: 'mainnet',
        reference: 'donation',
        stakeAddress: 'stake_a',
      }),
    ).toBe(true);
    await db.query('TRUNCATE donation_donor_names');
    await expect(
      insert("1,NULL,'signed_message',now()+interval '1 hour','future'"),
    ).rejects.toThrow(/already-proved/);
  });

  it('does not lock the profile for signature writes that leave ownership unchanged', async () => {
    await insert();
    const holder = db.createQueryRunner();
    const writer = db.createQueryRunner();
    await holder.connect();
    await writer.connect();
    try {
      await holder.startTransaction();
      await holder.query('SELECT id FROM drep WHERE id=1 FOR UPDATE');
      await writer.query(`SET lock_timeout='300ms'`);
      await writer.query(
        `UPDATE signature SET "voterId"="voterId",drep_bech32=drep_bech32 WHERE "drepId"=1`,
      );
    } finally {
      if (holder.isTransactionActive) await holder.rollbackTransaction();
      await writer.query('RESET lock_timeout');
      await holder.release();
      await writer.release();
    }
    expect(
      (
        await db.query<Record<string, unknown>[]>(
          'SELECT removed_at FROM donation_donor_names',
        )
      )[0].removed_at,
    ).toBeNull();
  });

  it('reverts and reapplies without changing existing treasury history or ownership behavior', async () => {
    const before = await db.query<Record<string, unknown>[]>(
      'SELECT * FROM treasury_movements ORDER BY network,kind',
    );
    const r = db.createQueryRunner();
    await r.connect();
    try {
      await migration.down(r);
      expect(
        await r.query(`SELECT to_regclass('donation_donor_names') AS names`),
      ).toEqual([{ names: null }]);
      await r.query('DELETE FROM signature');
      await migration.up(r);
      expect(await r.query('SELECT * FROM donation_donor_names')).toEqual([]);
    } finally {
      await r.release();
    }
    expect(
      await db.query<Record<string, unknown>[]>(
        'SELECT * FROM treasury_movements ORDER BY network,kind',
      ),
    ).toEqual(before);
  });
});
