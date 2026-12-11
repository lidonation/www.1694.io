import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';

/** Match the trusted exporter's canonical CIP-129 target even for legacy API URLs. */
export function snapshotDrepAlias(id: string): string {
  let drep: DRep;
  try {
    drep = DRep.from_bech32(id);
  } catch {
    return id;
  }
  try {
    return drep.to_bech32(true);
  } finally {
    drep.free();
  }
}
