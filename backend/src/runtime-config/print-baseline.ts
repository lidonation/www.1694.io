import { baselineValues, isRuntimeNetwork } from './runtime-settings.contract';

/**
 * Prints the deployment baseline as a revision `values` map (#727), for the
 * reviewed first revision. Run inside a backend pod so it reads the same env:
 *   node dist/src/runtime-config/print-baseline.js
 * Output is setting ids and booleans only; no env values are printed.
 * Frontend-only settings (claim entry, sitemap) are left out, so the first
 * revision inherits the frontend's own deployment values for them.
 */
export function printBaseline(
  env: Readonly<Record<string, string | undefined>>,
): string {
  const network = env.CARDANO_NETWORK;
  if (!isRuntimeNetwork(network))
    throw new Error('CARDANO_NETWORK must be preview or mainnet');
  return JSON.stringify(baselineValues(env, network, 'backend'), null, 2);
}

if (require.main === module)
  process.stdout.write(`${printBaseline(process.env)}\n`);
