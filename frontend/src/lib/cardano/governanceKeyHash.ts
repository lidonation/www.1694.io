import { bech32 } from 'bech32';
import type { GovernanceIdentity } from '@/auth/governanceSession';
import { addressBech32ToHex, drepKeyHash } from './address';

export function governanceKeyHash({ role, credential }: GovernanceIdentity) {
  try {
    switch (role) {
      case 'drep':
        return drepKeyHash(credential);
      case 'delegator':
      case 'stakeholder':
        return /^e[01]([0-9a-f]{56})$/.exec(
          addressBech32ToHex(credential),
        )?.[1];
      case 'keyholder': {
        const address = addressBech32ToHex(credential);
        if (/^[0246][01]/.test(address)) return address.slice(2, 58);
        return;
      }
      case 'spo':
      case 'committee': {
        const { prefix, words } = bech32.decode(credential);
        if (prefix !== (role === 'spo' ? 'pool' : 'cc_hot')) return;
        const bytes = Buffer.from(bech32.fromWords(words));
        if (role === 'committee' && bytes.length === 29 && bytes[0] === 2)
          return bytes.subarray(1).toString('hex');
        if (bytes.length === 28) return bytes.toString('hex');
      }
    }
  } catch {
    return undefined;
  }
}
