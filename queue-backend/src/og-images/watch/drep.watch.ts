import { createHash } from 'node:crypto';
import { DREP_OG_THROTTLE_MS } from '../queue';
import {
  canonicalDRepId,
  drepDirectory,
  type DirectoryDRep,
} from '../types/drep';
import { sourceApi } from '../types/governance-action';
import type { OgObservation, OgWatch } from './og-watch';

/** Every registered or retired DRep, page by page. */
export type DRepDirectory = () => AsyncIterable<DirectoryDRep[]>;

export const backendDRepDirectory =
  (
    base = () => process.env.OG_SOURCE_API_URL,
    fetcher: typeof fetch = fetch,
  ): DRepDirectory =>
  () =>
    drepDirectory(sourceApi(base, fetcher), 'includeRetired=true');

/**
 * What the image shows that changes between epochs: the metadata document
 * (name and photo) by its anchor, and retirement. Digested, because Preview
 * lists over 15,000 DReps.
 */
export const drepPrint = ({ metadata, retired }: DirectoryDRep) =>
  createHash('sha256')
    .update(
      JSON.stringify([metadata?.url ?? null, metadata?.hash ?? null, retired]),
    )
    .digest('hex')
    .slice(0, 16);

/**
 * DReps (#795). Retired DReps stay recorded, so their last render is queued
 * once. The list is ranked by voting power, so a DRep can slip between two
 * pages while it is read: one that is not seen keeps its last print.
 */
export const drepWatch = (
  directory: DRepDirectory = backendDRepDirectory(),
): OgWatch => ({
  type: 'drep',
  throttleMs: DREP_OG_THROTTLE_MS,
  async observe(previous) {
    const current = new Map<string, OgObservation>(
      [...previous].map(([id, print]) => [id, { print }]),
    );
    for await (const rows of directory())
      for (const row of rows) {
        const id = canonicalDRepId(row.drepId);
        if (id) current.set(id, { print: drepPrint(row) });
      }
    return { current };
  },
});
