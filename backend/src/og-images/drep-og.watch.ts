import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { bech32 } from 'bech32';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { gatewayFailureReason } from 'src/governance/gateway-failure';
import {
  getPinnedDRepPage,
  type PinnedDRepRow,
  type PinnedPageQuery,
} from 'src/governance/pinned-drep-directory';
import { drepIdAliases } from 'src/governance/timeline-aliases';
import { OgRenderEnqueuer } from './og-render.enqueuer';
import { DREP_OG_THROTTLE_MS } from './queue';

export const DREP_OG = 'drep';
export const DREP_OG_WATCH_INTERVAL_MS = 15 * 60_000;
const PAGE_SIZE = 100;
/** A runaway pager stops here: 200 pages is 20,000 DReps. */
const MAX_PAGES = 200;

type DirectoryPage = {
  snapshot: string;
  rows: Pick<PinnedDRepRow, 'drep_id' | 'retired' | 'metadata'>[];
  pagination: { totalPages: number };
};
export type DirectoryPageReader = (
  query: PinnedPageQuery,
) => Promise<DirectoryPage | null>;

/** A 28-byte hash spelling (CIP-105), not the 29-byte CIP-129 one. */
const isCip105 = (id: string) => {
  try {
    return bech32.fromWords(bech32.decode(id, 200).words).length === 28;
  } catch {
    return false;
  }
};

/** The OG queue's id for a DRep: its CIP-105 spelling, as the page asks for it. */
export const drepOgId = (drepId: string) =>
  drepIdAliases(drepId).find(isCip105) ?? drepId;

/**
 * What a DRep image shows that changes off the epoch cadence: the metadata
 * document (name and photo) by its anchor, and retirement.
 */
export const drepOgFingerprint = (
  row: Pick<PinnedDRepRow, 'retired' | 'metadata'>,
) =>
  JSON.stringify([
    row.metadata?.url ?? null,
    row.metadata?.hash ?? null,
    row.retired,
  ]);

/**
 * Which DReps changed since the last run. The first run only records what it
 * sees (the epoch sweep covers the figures); after that a new DRep or a moved
 * fingerprint is a change. Retired DReps stay recorded, so a final render is
 * queued once and the frozen image is never queued again.
 */
export function planDRepOgRenders(
  previous: ReadonlyMap<string, string> | null,
  current: ReadonlyMap<string, string>,
) {
  const changed = previous
    ? [...current].filter(([id, print]) => previous.get(id) !== print)
    : [];
  return { changed: changed.map(([id]) => id), next: new Map(current) };
}

/**
 * Every registered and retired DRep in the gateway directory, read at one
 * snapshot so a ranking that moves mid-walk neither skips nor repeats a row.
 * Null when the directory is not configured for this network.
 */
export async function observeDRepDirectory(read: DirectoryPageReader) {
  const current = new Map<string, string>();
  let snapshot: string | undefined;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await read({
      page,
      limit: PAGE_SIZE,
      registration: 'registered_or_retired',
      snapshot,
    });
    if (!result) return null;
    snapshot = result.snapshot;
    for (const row of result.rows)
      current.set(drepOgId(row.drep_id), drepOgFingerprint(row));
    if (page >= result.pagination.totalPages) return current;
  }
  return current;
}

/**
 * Queues a DRep OG render (#795) when a DRep's metadata document or its
 * retirement changes on chain. The queue holds each render for a minute and
 * collapses repeats; other replicas watching the same directory add nothing,
 * and a render whose image did not change is skipped by its content hash.
 */
@Injectable()
export class DRepOgWatch {
  private readonly logger = new Logger(DRepOgWatch.name);
  private seen: Map<string, string> | null = null;
  private running = false;
  readPage: DirectoryPageReader;

  constructor(
    gateway: BlockfrostService,
    private readonly enqueuer: OgRenderEnqueuer,
  ) {
    this.readPage = (query) => getPinnedDRepPage(gateway, query);
  }

  @Interval(DREP_OG_WATCH_INTERVAL_MS)
  async tick() {
    if (this.running) return [];
    this.running = true;
    try {
      const current = await observeDRepDirectory(this.readPage);
      if (!current) return [];
      const { changed, next } = planDRepOgRenders(this.seen, current);
      this.seen = next;
      for (const id of changed)
        await this.enqueuer.changed(DREP_OG, id, DREP_OG_THROTTLE_MS);
      return changed;
    } catch (error) {
      // A partial walk is not a view: keep the last one and try next time.
      this.logger.warn(
        `DRep OG watch skipped (${gatewayFailureReason(error)})`,
      );
      return [];
    } finally {
      this.running = false;
    }
  }
}
