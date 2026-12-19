import { bech32 } from 'bech32';
import { drepIdAliasKey } from '../governance/drep-stake.util';

/** Shared registry key for GovTool hex and legacy/CIP-129 DRep aliases. */
export const budgetDrepKey = (id: string) =>
  /^[a-f0-9]{56,58}$/i.test(id)
    ? `hex:${id.slice(-56).toLowerCase()}`
    : drepIdAliasKey(id);

/**
 * Profile identity for a stored registry key. A `hex:` key becomes the CIP-129
 * key-hash `drep1…` ID; an `id:` key the registry could not decode stays as
 * its text with no ID, so it is shown rather than dropped.
 */
export function budgetDrepIdentity(key: string): {
  drepId: string | null;
  label: string;
} {
  const hex = /^hex:([0-9a-f]{56})$/.exec(key)?.[1];
  if (hex) {
    const drepId = bech32.encode(
      'drep',
      bech32.toWords(Buffer.from(`22${hex}`, 'hex')),
    );
    return { drepId, label: drepId };
  }
  return { drepId: null, label: key.replace(/^id:/, '') };
}
