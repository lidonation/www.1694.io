import { withdrawalDifferences } from '../src/treasury-matches/withdrawal-check';
import record from '../src/treasury-matches/data/mir-withdrawals-2026-12-31.json';

// Compares the stored amounts with what our API reads from the gateway:
//   node --require ts-node/register scripts/check-mir-withdrawals.ts [API address]
const api = process.argv[2] ?? 'https://api.1694.io';
const WINDOW = 60;

async function gatewayRewards() {
  const epochs = record.entries.map(({ epoch }) => epoch);
  const [first, last] = [Math.min(...epochs), Math.max(...epochs)];
  const windows: number[] = [];
  for (let from = first; from <= last; from += WINDOW) windows.push(from);
  const parts = await Promise.all(
    windows.map(async (from) => {
      const to = Math.min(from + WINDOW - 1, last);
      const url = `${api}/analytics/treasury?from=${from}&to=${to}`;
      const response = await fetch(url, {
        signal: AbortSignal.timeout(90_000),
      });
      if (!response.ok) throw new Error(`${url} answered ${response.status}`);
      const { out } = await response.json();
      if (out?.status !== 'complete')
        throw new Error(`The gateway did not return epochs ${from} to ${to}`);
      return out.data as { epoch: number; legacyTreasuryRewards: string }[];
    }),
  );
  return parts.flat();
}

async function main() {
  const differences = withdrawalDifferences(
    record.entries,
    await gatewayRewards(),
  );
  for (const { epoch, stored, gateway } of differences)
    console.error(`Epoch ${epoch}: stored ${stored}, gateway ${gateway}`);
  if (differences.length) process.exitCode = 1;
  else console.log('Every epoch matches the gateway.');
}
void main();
