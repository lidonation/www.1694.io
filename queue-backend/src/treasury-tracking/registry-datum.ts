import {
  PlutusData,
  type ConstrPlutusData,
} from '@emurgo/cardano-serialization-lib-nodejs';

export interface RegistryScripts {
  treasuryScriptHash: string;
  /** Null when the instance has no vendor contract: its hash is all zeros. */
  vendorScriptHash: string | null;
}

const NO_VENDOR = '0'.repeat(56);
// A real one is 134 characters. Anyone can post a datum, so a huge one is never parsed.
const MAX_DATUM_LENGTH = 256;

const constructor = (
  data: PlutusData,
  alternative: string,
  fields: number,
): ConstrPlutusData | null => {
  const value = data.as_constr_plutus_data();
  return value?.alternative().to_str() === alternative &&
    value.data().len() === fields
    ? value
    : null;
};

/** The hash of a `Script` credential; null for a key or anything else. */
function scriptHash(credential: PlutusData): string | null {
  const bytes = constructor(credential, '1', 1)?.data().get(0).as_bytes();
  return bytes?.length === 28 ? Buffer.from(bytes).toString('hex') : null;
}

/** The two script hashes in a `REGISTRY` token's inline datum; null when it is not one. */
export function readRegistryDatum(datum: string): RegistryScripts | null {
  if (datum.length > MAX_DATUM_LENGTH) return null;
  try {
    const scripts = constructor(PlutusData.from_hex(datum), '0', 2)?.data();
    if (!scripts) return null;
    const treasuryScriptHash = scriptHash(scripts.get(0));
    const vendor = scriptHash(scripts.get(1));
    if (!treasuryScriptHash || !vendor) return null;
    return {
      treasuryScriptHash,
      vendorScriptHash: vendor === NO_VENDOR ? null : vendor,
    };
  } catch {
    return null;
  }
}
