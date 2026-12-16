import { bech32 } from 'bech32';
import { profileLookupId } from '@/lib/profileRoute';
import { convertDrepPhraseToCIP105 } from '@/lib';

/**
 * The ID to send to public DRep reads. Keeps a script credential as
 * `drep_script…` (including CIP-129 hex with a 0x23 header) and falls back to
 * the legacy conversion for anything that is not a DRep credential.
 */
export function drepLookupId(id: string): string {
  const cip129Hex = /^2[23][a-f0-9]{56}$/i.test(id)
    ? bech32.encode('drep', bech32.toWords(Buffer.from(id, 'hex')), 200)
    : id;
  return profileLookupId(cip129Hex) ?? convertDrepPhraseToCIP105(id);
}
