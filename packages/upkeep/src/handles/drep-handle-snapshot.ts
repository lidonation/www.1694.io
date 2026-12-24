import type { HandleNetwork } from './handle-contract';

/** A Redis hash of DRep ID to handle, plus `checkedAt`: the queue writes it, the API reads it. */
export const drepHandleSnapshotKey = (network: HandleNetwork) =>
  `ada-handle:{${network}}:drep-index:v1`;
