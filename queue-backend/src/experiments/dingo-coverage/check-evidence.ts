import { readFileSync } from 'node:fs';
import type { ParityResult } from './contract';
import { compareStake, parseInstant } from './parity';

const USAGE =
  'Usage: check-evidence candidate.json reference.json now-ISO max-age-ms (unreadable or invalid evidence or arguments)';

/** Standalone offline command: reads files only and never sends requests. */
export function checkEvidence(
  args: string[],
  read: (path: string) => string = (path) => readFileSync(path, 'utf8'),
): { result: ParityResult; exitCode: 0 | 1 } {
  const [candidate, reference, now, maxAge] = args;
  try {
    if (args.length !== 4 || !candidate || !reference || !now || !maxAge)
      throw new Error('invalid arguments');
    const result = compareStake(
      JSON.parse(read(candidate)),
      JSON.parse(read(reference)),
      parseInstant(now),
      /^\d+$/.test(maxAge) ? Number(maxAge) : NaN,
    );
    return { result, exitCode: result.status === 'verified' ? 0 : 1 };
  } catch {
    return {
      result: { status: 'unverified', reason: USAGE, totalLovelace: null },
      exitCode: 1,
    };
  }
}

if (require.main === module) {
  const { result, exitCode } = checkEvidence(process.argv.slice(2));
  console.log(JSON.stringify(result));
  process.exitCode = exitCode;
}
