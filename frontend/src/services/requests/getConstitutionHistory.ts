import { CONFIGURED_NETWORK } from '@/constants/urls';
import {
  constitutionHistorySchema,
  type ConstitutionHistory,
} from '@/lib/constitutionHistory';
import { getPublicJson } from './getPublicJson';

/**
 * GET /constitution for this site's network. An answer for another network is
 * refused like a failed request: a Preview page never shows mainnet versions
 * or mainnet's version in force. Not cached, so Try again asks the ledger anew.
 */
export async function getConstitutionHistory(): Promise<
  ConstitutionHistory | undefined
> {
  const history = await getPublicJson<ConstitutionHistory>(
    'constitution',
    constitutionHistorySchema,
  );
  return history?.network === CONFIGURED_NETWORK ? history : undefined;
}
