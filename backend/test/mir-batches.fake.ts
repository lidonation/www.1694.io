import record from '../src/treasury-matches/data/mir-withdrawals-2026-12-31.json';

const LARGE = 1_000_000_000_000n;
/** Made up: the owner of a large reward from the reserves can be a private person. */
export const hiddenWallet = `stake1${'q'.repeat(53)}`;

/** The gateway's answer for the recorded payments (#934), in the shape of #922. */
export const mirBatches = [
  ...new Set(record.entries.map(({ pot, epoch }) => `${pot}-${epoch}`)),
].map((key) => {
  const entries = record.entries.filter(
    ({ pot, epoch }) => `${pot}-${epoch}` === key,
  );
  const total = (pick: (entry: (typeof entries)[number]) => bigint) =>
    String(entries.reduce((sum, entry) => sum + pick(entry), 0n));
  const transactionsOf = (entry?: (typeof entries)[number]) =>
    (entry?.transactions ?? []).map(({ hash, time }) => ({
      tx_hash: hash,
      at: time,
    }));
  const transfer = entries.find(({ kind }) => kind === 'transfer');
  const round = entries.find(({ kind }) => kind === 'round');
  const largest = BigInt(round?.recipients.largest ?? 0);
  const hidden = largest >= LARGE ? largest : 0n;
  return {
    epoch: entries[0].epoch,
    pot: entries[0].pot,
    certified: total(({ certified }) => BigInt(certified)),
    paid: total(({ paid }) => BigInt(paid)),
    recipients: Number(total(({ recipients }) => BigInt(recipients.count))),
    large_payments: [
      ...(transfer?.wallets ?? []).map(({ stakeAddress, paid }) => ({
        stake_address: stakeAddress,
        amount: paid,
        transactions: transactionsOf(transfer),
      })),
      ...(hidden
        ? [
            {
              stake_address: hiddenWallet,
              amount: String(hidden),
              transactions: transactionsOf(round).slice(0, 1),
            },
          ]
        : []),
    ],
    small_payments: round
      ? {
          recipients: round.recipients.count - (hidden ? 1 : 0),
          amount: String(BigInt(round.paid) - hidden),
          transactions: transactionsOf(round),
        }
      : null,
  };
});
