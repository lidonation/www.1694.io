import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { HttpException, Logger } from '@nestjs/common';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { DataSource } from 'typeorm';
import {
  AuxiliaryData,
  BigNum,
  Credential,
  FixedTransaction,
  GeneralTransactionMetadata,
  MetadataJsonSchema,
  PlutusScript,
  PlutusScripts,
  RewardAddress,
  Transaction,
  TransactionBody,
  TransactionHash,
  TransactionInput,
  TransactionInputs,
  TransactionOutputs,
  TransactionWitnessSet,
  Withdrawals,
  encode_json_str_to_metadatum,
  hash_auxiliary_data,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { EntityWalletLinks1796424000000 } from '../../../backend/src/migrations/1796424000000-EntityWalletLinks';
import { EntityWalletLinkTransactions1796424500000 } from '../../../backend/src/migrations/1796424500000-EntityWalletLinkTransactions';
import {
  inspect,
  judge,
  metadataMatches,
  scriptTypeFor,
  transactionConfirmations,
  type OpenChallenge,
} from './proof-evidence';
import { WalletLinkProof, transactionDetail } from './wallet-link-proof';
import { WalletLinkProofRepository } from './wallet-link-proof.repository';

/** Real Preview transactions recorded by #519; the gateway confirmed each on 6 December 2026. */
const evidence = join(
  __dirname,
  '../../../docs/implementation/519-preview-proof',
);
const journal = JSON.parse(
  readFileSync(join(evidence, 'journal.json'), 'utf8'),
) as {
  scriptHash: string;
  rewardAddress: string;
  nonce: string;
  transactions: Record<string, { txHash: string }>;
};
type Recorded = {
  hash: string;
  cbor: string;
  block: string;
  height: number;
  time: number;
};
const recorded = (stage: string): Recorded => {
  const signed = JSON.parse(
    readFileSync(join(evidence, `${stage}.signed.json`), 'utf8'),
  ) as { cborHex: string };
  const koios = JSON.parse(
    readFileSync(join(evidence, `${stage}.koios.json`), 'utf8'),
  );
  let row = Array.isArray(koios) ? koios[0] : koios;
  if (row?.response) row = row.response;
  if (Array.isArray(row)) row = row[0];
  return {
    hash: journal.transactions[stage].txHash,
    cbor: signed.cborHex,
    block: row.block_hash,
    height: row.block_height,
    time: row.tx_timestamp,
  };
};
const ACTION =
  'c4520f3ebae4722b06b9e1aeea1ec70953f6da6654d287e29ca535dcb1ce2899#0';
const ENTITY = 'ent_preview519';
const challenge = (over: Partial<OpenChallenge> = {}): OpenChallenge => ({
  id: randomUUID(),
  entityId: ENTITY,
  network: 'preview',
  actionRef: ACTION,
  stakeAddress: journal.rewardAddress,
  addressKind: 'native_script',
  nonce: journal.nonce,
  issuedAt: new Date('2026-12-06T12:00:00Z'),
  expiresAt: new Date('2026-12-13T12:00:00Z'),
  ...over,
});
const detailOf = (tx: Recorded) =>
  transactionDetail({
    hash: tx.hash,
    block: tx.block,
    block_height: tx.height,
    block_time: tx.time,
    index: 0,
    valid_contract: true,
  });

describe('#520 proof evidence on the recorded #519 Preview transactions', () => {
  it.each([
    ['withdrawal', 'withdrawal'],
    ['delegation', 'vote_delegation'],
    ['deregistration', 'deregistration'],
    ['registration', 'registration'],
  ])('accepts the %s the return credential had to authorise', (stage, kind) => {
    const tx = recorded(stage);
    const seen = inspect(tx.cbor, tx.hash, journal.scriptHash);
    expect(seen).toMatchObject({
      kinds: [kind],
      nativeWitness: true,
      valid: true,
    });
    const type = scriptTypeFor('native_script', seen, null);
    expect(judge(challenge(), detailOf(tx), seen, type)).toEqual({
      found: { kind, scriptType: 'timelock' },
    });
  });

  it.each(['legacy-registration', 'plain-payment'])(
    'refuses %s: the right metadata, but the credential did not have to authorise it',
    (stage) => {
      const tx = recorded(stage);
      const seen = inspect(tx.cbor, tx.hash, journal.scriptHash);
      expect(metadataMatches(seen.metadata, challenge())).toBe(true);
      expect(
        judge(
          challenge(),
          detailOf(tx),
          seen,
          scriptTypeFor('native_script', seen, null),
        ),
      ).toEqual({ refused: 'not_authorised' });
    },
  );

  it('never reads the DRep claim text under label 1694 as a link', () => {
    const tx = recorded('drep-text');
    const seen = inspect(tx.cbor, tx.hash, journal.scriptHash);
    expect(seen.metadata).toBe(journal.nonce);
    expect(judge(challenge(), detailOf(tx), seen, null)).toEqual({
      refused: 'metadata_differs',
    });
  });

  it('refuses outside the window and on any metadata difference', () => {
    const tx = recorded('withdrawal');
    const seen = inspect(tx.cbor, tx.hash, journal.scriptHash);
    const block = new Date(tx.time * 1000);
    const at = (issuedAt: Date, expiresAt: Date) =>
      judge(challenge({ issuedAt, expiresAt }), detailOf(tx), seen, 'timelock');
    expect(
      at(new Date(block.getTime() + 1000), new Date('2027-01-01')),
    ).toEqual({
      refused: 'before_challenge',
    });
    expect(
      at(new Date('2026-12-01'), new Date(block.getTime() - 1000)),
    ).toEqual({
      refused: 'after_expiry',
    });
    for (const over of [
      { entityId: 'ent_other' },
      { nonce: 'f'.repeat(32) },
      { actionRef: ACTION.replace('#0', '#1') },
    ])
      expect(judge(challenge(over), detailOf(tx), seen, 'timelock')).toEqual({
        refused: 'metadata_differs',
      });
    expect(
      metadataMatches(
        { ...(seen.metadata as object), extra: 'x' },
        challenge(),
      ),
    ).toBe(false);
  });

  it('has no evidence when the CBOR is not the transaction asked for', () => {
    const tx = recorded('withdrawal');
    expect(
      inspect(tx.cbor, recorded('delegation').hash, journal.scriptHash),
    ).toBeNull();
    expect(inspect('00', tx.hash, journal.scriptHash)).toBeNull();
  });

  it('refuses a transaction whose Plutus phase failed: its body was never applied', () => {
    const tx = recorded('withdrawal');
    const seen = inspect(tx.cbor, tx.hash, journal.scriptHash);
    const failed = { ...detailOf(tx), validContract: false };
    expect(judge(challenge(), failed, seen, 'timelock')).toEqual({
      refused: 'not_authorised',
    });
  });

  it('accepts a native credential only with its own witness, as #519 proved', () => {
    const tx = recorded('withdrawal');
    const seen = {
      ...inspect(tx.cbor, tx.hash, journal.scriptHash),
      nativeWitness: false,
    };
    expect(scriptTypeFor('native_script', seen, 'timelock')).toBeNull();
    expect(scriptTypeFor('unknown_script', seen, 'plutusV3')).toBe('plutusV3');
    expect(scriptTypeFor('unknown_script', seen, null)).toBeNull();
  });

  it('uses 432 successor blocks on Preview and none on mainnet until set', () => {
    expect(transactionConfirmations('preview')).toBe(432);
    expect(transactionConfirmations('mainnet')).toBeNull();
    expect(transactionConfirmations('mainnet', ' 2160 ')).toBe(2160);
    expect(transactionConfirmations('mainnet', '0')).toBeNull();
  });
});

/** A Plutus V3 script's own withdrawal carrying the link metadata. */
function plutusTransaction(nonce: string) {
  const script = PlutusScript.new_v3(
    Buffer.from('4e4d01000033222220051200120011', 'hex'),
  );
  const hash = script.hash();
  const address = RewardAddress.new(0, Credential.from_scripthash(hash));
  const inputs = TransactionInputs.new();
  inputs.add(
    TransactionInput.new(TransactionHash.from_hex('11'.repeat(32)), 0),
  );
  const body = TransactionBody.new_tx_body(
    inputs,
    TransactionOutputs.new(),
    BigNum.from_str('200000'),
  );
  const withdrawals = Withdrawals.new();
  withdrawals.insert(address, BigNum.zero());
  body.set_withdrawals(withdrawals);
  const metadata = GeneralTransactionMetadata.new();
  const [txHash, index] = ACTION.split('#');
  metadata.insert(
    BigNum.from_str('1694'),
    encode_json_str_to_metadatum(
      JSON.stringify({
        entity: ENTITY,
        action: [txHash, Number(index)],
        nonce,
      }),
      MetadataJsonSchema.BasicConversions,
    ),
  );
  const aux = AuxiliaryData.new();
  aux.set_metadata(metadata);
  body.set_auxiliary_data_hash(hash_auxiliary_data(aux));
  const witnesses = TransactionWitnessSet.new();
  const scripts = PlutusScripts.new();
  scripts.add(script);
  witnesses.set_plutus_scripts(scripts);
  const tx = Transaction.new(body, witnesses, aux);
  return {
    stakeAddress: address.to_address().to_bech32(),
    scriptHash: hash.to_hex(),
    scriptCbor: Buffer.from(script.to_bytes()).toString('hex'),
    cbor: tx.to_hex(),
  };
}

const url =
  process.env.METRICS_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
describe.skipIf(!url)('#520 chain watcher with PostgreSQL', () => {
  const schema = `wallet_link_proof_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource, db: DataSource;
  vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  const txs = new Map<string, Recorded & { valid?: boolean }>();
  const scripts = new Map<
    string,
    { type: string; size: number; cbor: string }
  >();
  let tip = 0;
  let labelled: { tx_hash: string; json_metadata: unknown }[] = [];
  let outage = false;
  // Per-transaction gateway faults: 'missing' answers 404, 'down' answers 503.
  const cborFaults = new Map<string, 'missing' | 'down'>();
  const notFound = () =>
    Promise.reject(new HttpException('Cardano record not found', 404));
  const chain = {
    getLatestBlock: vi.fn(async () => ({ height: tip })),
    getTransactionsByMetadataLabel: vi.fn(async (_l: string, page: number) =>
      page === 1 ? labelled : [],
    ),
    getTransaction: vi.fn(async (hash: string) => {
      const tx = txs.get(hash);
      if (!tx) return notFound();
      return {
        hash,
        block: tx.block,
        block_height: tx.height,
        block_time: tx.time,
        index: 0,
        valid_contract: tx.valid ?? true,
      };
    }),
    getTransactionCbor: vi.fn(async (hash: string) => {
      if (outage) throw new HttpException('Cardano request rejected', 503);
      const fault = cborFaults.get(hash);
      if (fault === 'down')
        throw new HttpException('Cardano request rejected', 503);
      if (fault === 'missing') return notFound();
      const tx = txs.get(hash);
      return tx ? { cbor: tx.cbor } : notFound();
    }),
    getScriptInfo: vi.fn(async (hash: string) => {
      const s = scripts.get(hash);
      return s ? { type: s.type, serialised_size: s.size } : notFound();
    }),
    getScriptCbor: vi.fn(async (hash: string) => {
      const s = scripts.get(hash);
      return s ? { cbor: s.cbor } : notFound();
    }),
  };
  const watcher = () =>
    new WalletLinkProof(chain, new WalletLinkProofRepository(db));
  const attempt = async (
    over: {
      kind?: string;
      stakeAddress?: string;
      issuedAt?: string;
      expiresAt?: string;
      nonce?: string;
    } = {},
  ) => {
    const id = randomUUID();
    await db.query(
      `INSERT INTO entity_wallet_link_attempts(id,entity_id,network,action_ref,stake_address,issued_to,issued_at,expires_at,route,address_kind,nonce)
      VALUES($1,$2,'preview',$3,$4,'stake_test1manager',$5,$6,'transaction',$7,$8)`,
      [
        id,
        ENTITY,
        ACTION,
        over.stakeAddress ?? journal.rewardAddress,
        over.issuedAt ?? '2026-12-06T12:00:00Z',
        over.expiresAt ?? new Date(Date.now() + 86400000).toISOString(),
        over.kind ?? 'native_script',
        over.nonce ?? journal.nonce,
      ],
    );
    return id;
  };
  const state = async (id: string) =>
    (
      await db.query(
        `SELECT state,failure,tx_hash AS "txHash",depth,proof_kind AS kind,script_type AS "scriptType",script_cbor AS "scriptCbor"
        FROM entity_wallet_link_attempts WHERE id=$1`,
        [id],
      )
    )[0];
  const links = () =>
    db.query(
      `SELECT l.method,l.address_kind AS kind,l.attempt_id::text AS "attemptId",e.active_wallet_link_count AS count
      FROM entity_wallet_links l JOIN entities e ON e.id=l.entity_id ORDER BY l.created_at`,
    );
  const records = () =>
    db.query(
      `SELECT change,author FROM entity_records WHERE entity_id=$1 ORDER BY id`,
      [ENTITY],
    );
  const offer = (...stages: (Recorded & { valid?: boolean })[]) => {
    for (const tx of stages) txs.set(tx.hash, tx);
    labelled = [
      { tx_hash: recorded('drep-text').hash, json_metadata: journal.nonce },
      ...stages.map((tx) => ({
        tx_hash: tx.hash,
        json_metadata: {
          nonce: journal.nonce,
          entity: ENTITY,
          action: ACTION.split('#'),
        },
      })),
    ];
  };

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA ${schema}`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}`, max: 4 },
    }).initialize();
    const r = db.createQueryRunner();
    await r.connect();
    try {
      await r.query(`CREATE TABLE entities(id text PRIMARY KEY,active_wallet_link_count integer NOT NULL DEFAULT 0);
        CREATE TABLE entity_records(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,entity_id text NOT NULL REFERENCES entities(id),
          change text NOT NULL,author text NOT NULL,params jsonb);`);
      await new EntityWalletLinks1796424000000().up(r);
      await new EntityWalletLinkTransactions1796424500000().up(r);
    } finally {
      await r.release();
    }
  }, 30000);
  beforeEach(async () => {
    await db.query(`TRUNCATE entity_wallet_links,entity_wallet_link_attempts,entity_records,entities CASCADE;
      INSERT INTO entities(id) VALUES('${ENTITY}')`);
    txs.clear();
    scripts.clear();
    labelled = [];
    outage = false;
    cborFaults.clear();
    vi.clearAllMocks();
  });
  afterAll(async () => {
    await db?.destroy();
    await admin?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin?.destroy();
  });

  it('reads nothing from the chain while no challenge is open', async () => {
    expect((await watcher().run('preview', 432)).open).toBe(0);
    expect(chain.getLatestBlock).not.toHaveBeenCalled();
  });

  it('links a native script only at the depth, once, after a restart and a second run', async () => {
    const tx = recorded('withdrawal');
    offer(tx);
    const id = await attempt();
    tip = tx.height + 431;
    await watcher().run('preview', 432);
    expect(await state(id)).toMatchObject({
      state: 'found',
      depth: 431,
      kind: 'withdrawal',
      txHash: tx.hash,
    });
    expect(await links()).toEqual([]);
    tip = tx.height + 432;
    await Promise.all([
      watcher().run('preview', 432),
      watcher().run('preview', 432),
    ]);
    await watcher().run('preview', 432);
    expect(await state(id)).toMatchObject({ state: 'proved', depth: 432 });
    expect(await links()).toEqual([
      { method: 'transaction', kind: 'native_script', attemptId: id, count: 1 },
    ]);
    expect(await records()).toEqual([
      { change: 'Wallet linked by transaction', author: 'The entity' },
    ]);
  });

  it('refuses the plain payment that carries the right metadata', async () => {
    offer(recorded('plain-payment'));
    const id = await attempt();
    tip = recorded('plain-payment').height + 1000;
    await watcher().run('preview', 432);
    expect(await state(id)).toMatchObject({
      state: 'failed',
      failure: 'not_authorised',
    });
    expect(await links()).toEqual([]);
  });

  it('refuses a transaction older than the challenge', async () => {
    const tx = recorded('delegation');
    offer(tx);
    const id = await attempt({
      issuedAt: new Date((tx.time + 60) * 1000).toISOString(),
    });
    tip = tx.height + 1000;
    await watcher().run('preview', 432);
    expect(await state(id)).toMatchObject({
      state: 'failed',
      failure: 'before_challenge',
    });
  });

  it('leaves the challenge pending when chain evidence is unavailable', async () => {
    offer(recorded('withdrawal'));
    const id = await attempt();
    tip = recorded('withdrawal').height + 1000;
    outage = true;
    await expect(watcher().run('preview', 432)).rejects.toThrow();
    expect(await state(id)).toMatchObject({ state: 'pending', txHash: null });
    expect(await links()).toEqual([]);
  });

  it('un-finds a rolled-back transaction while the challenge lives, and refuses it after expiry', async () => {
    const tx = recorded('registration');
    offer(tx);
    const live = await attempt();
    tip = tx.height + 10;
    await watcher().run('preview', 432);
    expect(await state(live)).toMatchObject({ state: 'found' });
    txs.delete(tx.hash);
    labelled = [];
    await watcher().run('preview', 432);
    expect(await state(live)).toMatchObject({
      state: 'pending',
      txHash: null,
      depth: null,
    });

    await db.query('TRUNCATE entity_wallet_link_attempts CASCADE');
    offer(tx);
    const expiring = await attempt();
    await watcher().run('preview', 432);
    await db.query(
      `UPDATE entity_wallet_link_attempts SET expires_at=block_time+interval '1 second' WHERE id=$1`,
      [expiring],
    );
    txs.delete(tx.hash);
    await watcher().run('preview', 432);
    expect(await state(expiring)).toMatchObject({
      state: 'failed',
      failure: 'rolled_back',
    });
    expect(await links()).toEqual([]);
  });

  it('sends a Plutus script to a person with its CBOR, and links nothing', async () => {
    const plutus = plutusTransaction(journal.nonce);
    const hash = FixedTransaction.from_hex(plutus.cbor)
      .transaction_hash()
      .to_hex();
    const tx = {
      hash,
      cbor: plutus.cbor,
      block: 'ab'.repeat(32),
      height: 5_000_000,
      time: Math.floor(Date.now() / 1000) - 600,
    };
    offer(tx);
    scripts.set(plutus.scriptHash, {
      type: 'plutusV3',
      size: 15,
      cbor: plutus.scriptCbor,
    });
    const id = await attempt({
      kind: 'plutus_script',
      stakeAddress: plutus.stakeAddress,
    });
    tip = tx.height + 432;
    await watcher().run('preview', 432);
    expect(await state(id)).toMatchObject({
      state: 'review',
      scriptType: 'plutusV3',
      scriptCbor: plutus.scriptCbor,
      kind: 'withdrawal',
    });
    expect(await links()).toEqual([]);
    expect(await records()).toEqual([]);
  });
  /** A native challenge found at depth 10, and a second challenge answered by a Plutus withdrawal. */
  const twoChallenges = async () => {
    const native = recorded('withdrawal');
    offer(native);
    const nativeId = await attempt();
    tip = native.height + 10;
    await watcher().run('preview', 432);
    expect(await state(nativeId)).toMatchObject({ state: 'found' });
    const nonce = 'f'.repeat(32);
    const plutus = plutusTransaction(nonce);
    const hash = FixedTransaction.from_hex(plutus.cbor)
      .transaction_hash()
      .to_hex();
    txs.set(hash, {
      hash,
      cbor: plutus.cbor,
      block: 'cd'.repeat(32),
      height: native.height + 5,
      time: Math.floor(Date.now() / 1000) - 600,
    });
    labelled = [
      ...labelled,
      { tx_hash: hash, json_metadata: { nonce, entity: ENTITY } },
    ];
    const plutusId = await attempt({
      kind: 'plutus_script',
      stakeAddress: plutus.stakeAddress,
      nonce,
    });
    tip = native.height + 432;
    return { nativeId, plutusId, hash };
  };

  it('decides nothing on a transaction whose CBOR the gateway lacks, and still settles the others', async () => {
    const { nativeId, plutusId, hash } = await twoChallenges();
    cborFaults.set(hash, 'missing');
    await expect(watcher().run('preview', 432)).resolves.toMatchObject({
      linked: 1,
    });
    expect(await state(plutusId)).toMatchObject({
      state: 'pending',
      txHash: null,
    });
    expect(await state(nativeId)).toMatchObject({ state: 'proved' });
  });

  it('lets one unreadable transaction fail the run only after every other challenge is settled', async () => {
    const { nativeId, plutusId, hash } = await twoChallenges();
    cborFaults.set(hash, 'down');
    await expect(watcher().run('preview', 432)).rejects.toThrow(
      'Cardano request rejected',
    );
    expect(await state(plutusId)).toMatchObject({ state: 'pending' });
    expect(await state(nativeId)).toMatchObject({ state: 'proved' });
    expect(await links()).toHaveLength(1);
  });
});
