import { isDeepStrictEqual } from 'node:util';
import { blake2bHex } from 'blakejs';
import { decodeFirstSync, Tagged } from 'cbor';

export type Pot = 'treasury' | 'reserves';
type Kind = 'transfer' | 'round';

export interface MirPayment {
  pot: Pot;
  epoch: number;
  stakeAddress: string;
  lovelace: bigint;
}

export interface MirTransaction {
  hash: string;
  epoch: number;
  blockHeight: number;
  time: string;
  pot: Pot;
  certificates: number;
  certified: bigint;
  note: string | null;
  signedBy: string[];
}

export interface MirChainData {
  /** One row for each address in a certificate. */
  certified: (MirPayment & { txHash: string })[];
  /** What the ledger paid: one row for each address, pot and epoch. */
  paid: MirPayment[];
  transactions: MirTransaction[];
  /** Addresses with an unpaid row whose last registration change was a deregistration. */
  deregistered: ReadonlySet<string>;
  /** A pot only changes between epochs, so its balance is the one the epoch opened with. */
  openingBalances: Partial<Record<number, Record<Pot, string>>>;
}

/** The mainnet genesis keys, each with its delegate key in the Shelley genesis file. */
const genesisDelegates: Record<string, string> = {
  '162f94554ac8c225383a2248c245659eda870eaa82d0ef25fc7dcd82':
    '4485708022839a7b9b8b639a939c85ec0ed6999b5b6dc651b03c43f6',
  '2075a095b3c844a29c24317a94a643ab8e22d54a3a3a72a420260af6':
    '6535db26347283990a252313a7903a45e3526ec25ddba381c071b25b',
  '268cfc0b89e910ead22e0ade91493d8212f53f3e2164b2e4bef0819b':
    '1d4f2e1fda43070d71bb22a5522f86943c7c18aeb4fa47a362c27e23',
  '60baee25cbc90047e83fd01e1e57dc0b06d3d0cb150d0ab40bbfead1':
    '7f72a1826ae3b279782ab2bc582d0d2958de65bd86b2c4f82d8ba956',
  ad5463153dc3d24b9ff133e46136028bdc1edbb897f5a7cf1b37950c:
    'd9e5c76ad5ee778960804094a389f0b546b5c2b140a62f8ec43ea54d',
  b9547b8a57656539a8d9bc42c008e38d9c8bd9c8adbb1e73ad529497:
    '855d6fc1e54274e331e34478eeac8d060b0b90c1f9e8a2b01167c048',
  f7b341c14cd58fca4195a9b278cce1ef402dc0e06deb77e543cd1757:
    '69ae12f9e45c0c9122356c8e624b1fbbed6c22a2e3b4358cf0cb5011',
};
export const genesisKeys = Object.keys(genesisDelegates);

/**
 * Two genesis keys had new delegates by September 2022: these alone signed the
 * update proposal of both keys in 3abda97c78c71e8a21473529aca94d78d364dfa1a866ef8245885e18085b4e4c.
 * Which delegate belongs to which key is not known, so they only count together.
 */
const laterDelegates = [
  '7f043fe52de60f2c30b31c9d3e3efff5651cdeba2eeba24b438e787b',
  '98599cbfede2ff9471797f7115ce2f745d83026936759fcf95092cc1',
];
const laterDelegated = [
  '2075a095b3c844a29c24317a94a643ab8e22d54a3a3a72a420260af6',
  '268cfc0b89e910ead22e0ade91493d8212f53f3e2164b2e4bef0819b',
];
/** The two addresses that paid the transaction fees. */
const feePayers = [
  'b651c2062463499961b9cd594da399a5ec910fceb5c63f9eb55a224a',
  'd80fe69ded1ff90f41e526d0332a2ff98ba8a0d85ceb8941b5178420',
];

const CERTIFICATES = 4;
const MIR_CERTIFICATE = 6;
const quorum = 5;
const largePayment = 1_000_000_000_000n;
const alonzoEpoch = 290;

const total = (rows: { lovelace: bigint }[]) =>
  rows.reduce((sum, { lovelace }) => sum + lovelace, 0n);

const groupBy = <Row, Key>(rows: Iterable<Row>, keyOf: (row: Row) => Key) => {
  const groups = new Map<Key, Row[]>();
  for (const row of rows) {
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
};

const plain = (value: unknown): unknown => {
  if (value instanceof Map)
    return Object.fromEntries(
      [...value].map(([key, item]) => [String(key), plain(item)]),
    );
  if (Buffer.isBuffer(value)) return `0x${value.toString('hex')}`;
  return Array.isArray(value) ? value.map(plain) : value;
};

/** The metadata is bare in Shelley, first of a list in Mary and tagged from Alonzo. */
function readNote(auxiliary: unknown): string | null {
  let content = auxiliary;
  if (auxiliary instanceof Tagged)
    content = (auxiliary.value as Map<number, unknown>).get(0);
  else if (Array.isArray(auxiliary)) content = auxiliary[0];
  return content instanceof Map && content.size
    ? JSON.stringify(plain(content))
    : null;
}

function readSigners(witnesses: Map<number, [Buffer, Buffer][]>): string[] {
  const hashes = (witnesses.get(0) ?? []).map(([key]) =>
    blake2bHex(key, undefined, 28),
  );
  const later = laterDelegates.filter((hash) => hashes.includes(hash));
  const known = [
    ...Object.values(genesisDelegates),
    ...feePayers,
    ...(later.length === laterDelegates.length ? later : []),
  ];
  const unknown = hashes.find((hash) => !known.includes(hash));
  if (unknown) throw new Error(`Unknown key ${unknown}`);
  return genesisKeys.filter(
    (key) =>
      hashes.includes(genesisDelegates[key]) ||
      (later.length === laterDelegates.length && laterDelegated.includes(key)),
  );
}

export function readMirTransaction(
  cbor: string,
): Pick<
  MirTransaction,
  'pot' | 'certificates' | 'certified' | 'note' | 'signedBy'
> {
  const transaction = decodeFirstSync(cbor) as [
    Map<number, [number, [number, Map<unknown, number | bigint>]][]>,
    Map<number, [Buffer, Buffer][]>,
    ...unknown[],
  ];
  const [body, witnesses] = transaction;
  const certificates = (body.get(CERTIFICATES) ?? []).filter(
    ([type]) => type === MIR_CERTIFICATE,
  );
  const pots = new Set(certificates.map(([, [pot]]) => pot));
  if (pots.size !== 1) throw new Error('Expected certificates for one pot');
  return {
    pot: pots.has(0) ? 'reserves' : 'treasury',
    certificates: certificates.length,
    certified: certificates
      .flatMap(([, [, payments]]) => [...payments.values()])
      .reduce<bigint>((sum, lovelace) => sum + BigInt(lovelace), 0n),
    note: readNote(transaction.at(-1)),
    signedBy: readSigners(witnesses),
  };
}

type Reason = 'replaced' | 'deregistered';
type Settled = MirPayment & {
  txHash: string;
  kind: Kind;
  reason: Reason | null;
};

const paymentKey = ({ pot, epoch, stakeAddress }: MirPayment) =>
  `${pot}/${epoch}/${stakeAddress}`;

/** A treasury epoch is split by size. The reserves are not: only epoch 298 is a transfer. */
const kindOf = ({ pot, epoch, lovelace }: MirPayment): Kind =>
  (pot === 'treasury' ? lovelace >= largePayment : epoch === 298)
    ? 'transfer'
    : 'round';

/** Ties every payment to the certificate it came from, under the ledger rules of its epoch. */
function settle(data: MirChainData, heights: Map<string, number>): Settled[] {
  const paid = new Map(data.paid.map((row) => [paymentKey(row), row.lovelace]));
  const rows = groupBy(data.certified, (row) => paymentKey(row));
  const orphan = [...paid.keys()].find((key) => !rows.has(key));
  if (orphan) throw new Error('A payment is without a certificate');
  return [...rows].flatMap(([key, certified]) => {
    // Until Alonzo a later certificate replaced an earlier one for the same address.
    certified.sort((a, b) => heights.get(a.txHash) - heights.get(b.txHash));
    const last = certified.at(-1);
    if (
      certified.length > 1 &&
      (last.epoch >= alonzoEpoch ||
        heights.get(certified.at(-2).txHash) === heights.get(last.txHash))
    )
      throw new Error(`Cannot order the certificates of epoch ${last.epoch}`);
    const amount = paid.get(key);
    if (amount !== undefined && amount !== last.lovelace)
      throw new Error('A paid amount does not match its certificate');
    if (amount === undefined && !data.deregistered.has(last.stakeAddress))
      throw new Error(`Epoch ${last.epoch} has an unpaid row without a reason`);
    const outcome = amount === undefined ? 'deregistered' : null;
    return certified.map((row) => ({
      ...row,
      kind: kindOf(row),
      reason: row === last ? outcome : 'replaced',
    }));
  });
}

const entryId = ({ pot, epoch, kind }: Settled) =>
  `mir-${pot}-${epoch}-${kind}`;

/** The middle payment. Of an even number, the mean of the middle two, rounded down. */
function summarise(paid: Settled[]) {
  const amounts = paid
    .map(({ lovelace }) => lovelace)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const middle = amounts.length / 2;
  return {
    count: amounts.length,
    smallest: String(amounts[0]),
    median: String(
      (amounts[Math.ceil(middle) - 1] + amounts[Math.floor(middle)]) / 2n,
    ),
    largest: String(amounts.at(-1)),
  };
}

function summariseUnpaid(unpaid: Settled[]) {
  const [reason, ...others] = new Set(unpaid.map((row) => row.reason));
  if (others.length) throw new Error('Expected one reason for unpaid amounts');
  return reason
    ? {
        reason,
        payments: unpaid.length,
        lovelace: String(total(unpaid)),
      }
    : null;
}

export function buildMirWithdrawals(data: MirChainData) {
  const transactions = new Map(data.transactions.map((tx) => [tx.hash, tx]));
  const rowsByTransaction = groupBy(data.certified, (row) => row.txHash);
  for (const { hash, certified, pot, signedBy } of transactions.values()) {
    const rows = rowsByTransaction.get(hash) ?? [];
    if (total(rows) !== certified || rows.some((row) => row.pot !== pot))
      throw new Error(`Transaction ${hash} differs from its rows`);
    if (signedBy.length < quorum)
      throw new Error(`Transaction ${hash} is not signed by five genesis keys`);
  }
  const heights = new Map(
    data.transactions.map(({ hash, blockHeight }) => [hash, blockHeight]),
  );
  const missing = data.certified.find(({ txHash }) => !heights.has(txHash));
  if (missing) throw new Error(`Transaction ${missing.txHash} was not read`);

  const settled = settle(data, heights);
  const entriesOf = new Map(
    [...groupBy(settled, (row) => row.txHash)].map(([hash, rows]) => [
      hash,
      [...new Set(rows.map(entryId))],
    ]),
  );
  return [...groupBy(settled, entryId)]
    .map(([id, rows]) => {
      const { pot, epoch, kind } = rows[0];
      const paid = rows.filter(({ reason }) => !reason);
      const byTransaction = groupBy(rows, (row) => row.txHash);
      const entryTransactions = [...byTransaction.keys()]
        .map((hash) => transactions.get(hash))
        .sort(
          (a, b) =>
            a.blockHeight - b.blockHeight || a.hash.localeCompare(b.hash),
        );
      const signers = new Set(
        entryTransactions.map(({ signedBy }) => signedBy.join()),
      );
      if (signers.size !== 1)
        throw new Error(`The transactions of ${id} have different signers`);
      const balance = (at: number) => {
        const opening = data.openingBalances[at];
        return opening ? { epoch: at, lovelace: opening[pot] } : null;
      };
      return {
        id,
        pot,
        epoch,
        kind,
        ...(pot === 'reserves' && epoch === 297 && { test: true }),
        spendableEpoch: epoch + 1,
        certified: String(total(rows)),
        paid: String(total(paid)),
        notPaid: summariseUnpaid(rows.filter(({ reason }) => reason)),
        recipients: summarise(paid),
        ...(kind === 'transfer' && {
          wallets: paid.map(({ stakeAddress, lovelace }) => ({
            stakeAddress,
            paid: String(lovelace),
          })),
        }),
        potBalance: { before: balance(epoch), after: balance(epoch + 1) },
        notes: [
          ...groupBy(
            entryTransactions.filter(({ note }) => note),
            ({ note }) => note,
          ),
        ].map(([text, { length }]) => ({ text, transactions: length })),
        signedBy: entryTransactions[0].signedBy,
        transactions: entryTransactions.map(({ hash, time, certificates }) => {
          const part = byTransaction.get(hash);
          const alsoIn = entriesOf.get(hash).find((other) => other !== id);
          return {
            hash,
            time,
            certificates,
            certified: String(total(part)),
            paid: String(total(part.filter(({ reason }) => !reason))),
            ...(alsoIn && { alsoIn }),
          };
        }),
      };
    })
    .sort((a, b) => a.epoch - b.epoch || a.id.localeCompare(b.id));
}

export type MirWithdrawal = ReturnType<typeof buildMirWithdrawals>[number];

/** The IDs whose entry is not the same in the file and on the chain, or is in only one of them. */
export function differingEntries(
  saved: MirWithdrawal[],
  chain: MirWithdrawal[],
  ids: string[] = [],
): string[] {
  const savedById = new Map(saved.map((entry) => [entry.id, entry]));
  const chainById = new Map(chain.map((entry) => [entry.id, entry]));
  const asked = ids.length ? ids : [...savedById.keys(), ...chainById.keys()];
  return [...new Set(asked)].filter(
    (id) => !isDeepStrictEqual(savedById.get(id), chainById.get(id)),
  );
}
