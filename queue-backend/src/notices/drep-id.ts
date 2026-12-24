import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';

/** A DRep credential in the CIP-129 form the gateway answers with; null when it is not one. */
export function gatewayDrepId(credential: string): string | null {
  try {
    const drep = DRep.from_bech32(credential);
    try {
      return drep.to_bech32(true);
    } finally {
      drep.free();
    }
  } catch {
    return null;
  }
}
