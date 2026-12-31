import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';
import {
  buildMirWithdrawals,
  differingEntries,
  genesisKeys,
  readMirTransaction,
  type MirPayment,
  type MirTransaction,
  type Pot,
} from '../src/treasury-matches/mir-withdrawals';

const usage =
  'Usage: collect-mir-withdrawals --check [entry ID ...] | --write <YYYY-MM-DD>';
const koios = 'https://api.koios.rest/api/v1';
const dataFolder = resolve(__dirname, '../src/treasury-matches/data');
const checkedFile = 'mir-withdrawals-2026-12-31.json';
const pageSize = 1000;
const addressesPerRequest = 80;
const hashesPerRequest = 60;
const parallelRequests = 8;
const attempts = 6;

const epochs: Record<Pot, number[]> = {
  treasury: [
    241, 242, 247, 278, 298, 300, 320, 322, 341, 374, 409, 441, 471, 495,
  ],
  reserves: [208, 271, 285, 297, 298],
};
const certificateRoute: Record<Pot, string> = {
  treasury: 'treasury_withdrawals',
  reserves: 'reserve_withdrawals',
};

interface Batch {
  pot: Pot;
  epoch: number;
}

async function request<Result>(
  path: string,
  init: RequestInit,
  readResult: (response: Response) => Result | Promise<Result>,
): Promise<Result> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${koios}/${path}`, {
        ...init,
        signal: AbortSignal.timeout(90_000),
      });
      if (!response.ok)
        throw new Error(
          `HTTP ${response.status} ${(await response.text()).slice(0, 200)}`,
        );
      return await readResult(response);
    } catch (error) {
      if (attempt === attempts)
        throw new Error(`${path}: ${(error as Error).message}`, {
          cause: error,
        });
      await new Promise((done) => setTimeout(done, attempt * 2000));
    }
  }
}

const read = <Row>(path: string, body?: object): Promise<Row[]> =>
  request(
    path,
    body
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {},
    (response) => response.json() as Promise<Row[]>,
  );

/** Reads until a page is not full. The path must have a complete order. */
async function readAll<Row>(path: string, body?: object): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const page = await read<Row>(
      `${path}&limit=${pageSize}&offset=${rows.length}`,
      body,
    );
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

async function inParallel<Item, Row>(
  items: Item[],
  task: (item: Item) => Promise<Row[]>,
): Promise<Row[]> {
  const queue = items.values();
  const results: Row[] = [];
  await Promise.all(
    Array.from({ length: parallelRequests }, async () => {
      for (const item of queue)
        for (const row of await task(item)) results.push(row);
    }),
  );
  return results;
}

const chunk = <Item>(items: Item[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );

const certificatePath = ({ pot, epoch }: Batch) =>
  `${certificateRoute[pot]}?epoch_no=eq.${epoch}`;

async function listPages(batch: Batch) {
  const count = await request(
    `${certificatePath(batch)}&limit=1`,
    { headers: { prefer: 'count=exact' } },
    ({ headers }) => {
      const rows = Number(headers.get('content-range')?.split('/')[1]);
      if (!rows) throw new Error('No row count');
      return rows;
    },
  );
  return Array.from({ length: Math.ceil(count / pageSize) }, (_, page) => ({
    ...batch,
    offset: page * pageSize,
  }));
}

const readCertified = async ({
  offset,
  ...batch
}: Batch & { offset: number }) => {
  const rows = await read<{
    tx_hash: string;
    stake_address: string;
    amount: string;
  }>(
    `${certificatePath(batch)}&select=tx_hash,stake_address,amount&order=tx_hash,stake_address,amount&limit=${pageSize}&offset=${offset}`,
  );
  return rows.map((row) => ({
    ...batch,
    txHash: row.tx_hash,
    stakeAddress: row.stake_address,
    lovelace: BigInt(row.amount),
  }));
};

const readPaid = async (addresses: string[]): Promise<MirPayment[]> => {
  // Governance withdrawals use the type "treasury" too, from epoch 507.
  const rows = await readAll<{
    stake_address: string;
    earned_epoch: number;
    amount: string;
    type: Pot;
  }>(
    'account_reward_history?type=in.(treasury,reserves)&earned_epoch=lt.507&select=stake_address,earned_epoch,amount,type&order=stake_address,earned_epoch,type,amount',
    { _stake_addresses: addresses },
  );
  return rows.map((row) => ({
    pot: row.type,
    epoch: row.earned_epoch,
    stakeAddress: row.stake_address,
    lovelace: BigInt(row.amount),
  }));
};

const readTransactions = async (
  hashes: string[],
): Promise<MirTransaction[]> => {
  const rows = await read<{
    tx_hash: string;
    epoch_no: number;
    block_height: number;
    tx_timestamp: number;
    cbor: string;
  }>('tx_cbor', { _tx_hashes: hashes });
  return rows.map((row) => ({
    hash: row.tx_hash,
    epoch: row.epoch_no,
    blockHeight: row.block_height,
    time: new Date(row.tx_timestamp * 1000).toISOString().replace('.000', ''),
    ...readMirTransaction(row.cbor),
  }));
};

const readRegistrations = (addresses: string[]) =>
  readAll<{
    stake_address: string;
    action_type: string;
    epoch_no: number;
    absolute_slot: number;
  }>(
    'account_update_history?action_type=in.(registration,deregistration)&order=stake_address,absolute_slot,action_type',
    { _stake_addresses: addresses },
  );

/** The addresses that were not registered when any of their unpaid rows fell due. */
async function findDeregistered(unpaid: MirPayment[]): Promise<Set<string>> {
  const addresses = [...new Set(unpaid.map((row) => row.stakeAddress))];
  const updates = await inParallel(
    chunk(addresses, addressesPerRequest),
    readRegistrations,
  );
  const registeredAt = ({ stakeAddress, epoch }: MirPayment) =>
    updates
      .filter(
        (update) =>
          update.stake_address === stakeAddress && update.epoch_no <= epoch,
      )
      .sort((a, b) => a.absolute_slot - b.absolute_slot)
      .at(-1)?.action_type !== 'deregistration';
  const registered = new Set(
    unpaid.filter(registeredAt).map((row) => row.stakeAddress),
  );
  return new Set(addresses.filter((address) => !registered.has(address)));
}

async function readBalances(batches: Batch[]) {
  const wanted = new Set(batches.flatMap(({ epoch }) => [epoch, epoch + 1]));
  const rows = await inParallel([...wanted], (epoch) =>
    read<{ epoch_no: number; treasury: string; reserves: string }>(
      `totals?_epoch_no=${epoch}`,
    ),
  );
  return Object.fromEntries(
    rows.map(({ epoch_no, treasury, reserves }) => [
      epoch_no,
      { treasury, reserves },
    ]),
  );
}

async function collect(batches: Batch[], readOn: string) {
  const [certified, openingBalances] = await Promise.all([
    inParallel(batches, listPages).then((pages) =>
      inParallel(pages, readCertified),
    ),
    readBalances(batches),
  ]);
  const addresses = new Set(certified.map((row) => row.stakeAddress));
  const hashes = new Set(certified.map((row) => row.txHash));
  const transactions = await inParallel(
    chunk([...hashes], hashesPerRequest),
    readTransactions,
  );
  const key = ({ pot, epoch }: Batch) => `${pot}/${epoch}`;
  const included = new Set(batches.map(key));
  const paid = (
    await inParallel(chunk([...addresses], addressesPerRequest), readPaid)
  ).filter((row) => included.has(key(row)));
  const paidKeys = new Set(
    paid.map((row) => `${key(row)}/${row.stakeAddress}`),
  );
  const deregistered = await findDeregistered(
    certified.filter((row) => !paidKeys.has(`${key(row)}/${row.stakeAddress}`)),
  );
  return {
    readOn,
    source: 'https://api.koios.rest',
    genesisKeys: genesisKeys.map((hash) => ({ hash, holder: null })),
    entries: buildMirWithdrawals({
      certified,
      paid,
      transactions,
      deregistered,
      openingBalances,
    }),
  };
}

const allBatches = (Object.keys(epochs) as Pot[]).flatMap((pot) =>
  epochs[pot].map((epoch) => ({ pot, epoch })),
);

async function main() {
  const [mode, ...values] = process.argv.slice(2);
  if (mode === '--write') {
    const [readOn, ...extra] = values;
    if (extra.length || !z.iso.date().safeParse(readOn).success)
      throw new Error(usage);
    const file = resolve(dataFolder, `mir-withdrawals-${readOn}.json`);
    if (existsSync(file)) throw new Error(`${file} exists already`);
    const record = await collect(allBatches, readOn);
    await writeFile(file, `${JSON.stringify(record, null, 2)}\n`, {
      flag: 'wx',
    });
    console.log(`Wrote ${record.entries.length} entries to ${file}`);
    return;
  }
  if (mode !== '--check') throw new Error(usage);
  const text = await readFile(resolve(dataFolder, checkedFile), 'utf8');
  const file = JSON.parse(text) as Awaited<ReturnType<typeof collect>>;
  const unknown = values.filter(
    (value) => !file.entries.some(({ id }) => id === value),
  );
  if (unknown.length) throw new Error(`Unknown entry: ${unknown.join(', ')}`);
  const batches = allBatches.filter(
    ({ pot, epoch }) =>
      !values.length ||
      values.some((value) => value.startsWith(`mir-${pot}-${epoch}-`)),
  );
  const record = await collect(batches, file.readOn);
  const wrong = differingEntries(file.entries, record.entries, values);
  if (wrong.length)
    throw new Error(`The chain gives other figures for ${wrong.join(', ')}`);
  console.log(
    `${values.length || record.entries.length} entries agree with ${checkedFile}`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  // Not only the exit code: the other requests would go on until their queue is empty.
  process.exit(1);
});
