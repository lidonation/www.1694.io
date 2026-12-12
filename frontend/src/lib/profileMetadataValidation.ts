import { bech32 } from 'bech32';
import { addressBech32ToHex } from './cardano/address';

export function isProfileLink(uri: string, schemes: string[]) {
  try {
    const url = new URL(uri);
    return (
      schemes.includes(url.protocol) &&
      /^\w+:\/\//.test(uri) &&
      !!url.hostname &&
      !url.username &&
      !url.password &&
      !/[\u0000-\u0020\u007f]/.test(uri)
    );
  } catch {
    return false;
  }
}

export function isProfilePaymentAddress(value: string, network: number) {
  if (!value) return true;
  if (network !== 0 && network !== 1) return false;
  try {
    const hex = addressBech32ToHex(value);
    const header = parseInt(hex.slice(0, 2), 16);
    const prefix = bech32.decode(value, 1023).prefix;
    return (
      header >> 4 <= 7 &&
      (header & 15) === network &&
      prefix === (network === 1 ? 'addr' : 'addr_test')
    );
  } catch {
    return false;
  }
}
