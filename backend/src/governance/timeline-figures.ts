import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import { ServiceUnavailableException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type {
  TimelineFiguresResponse,
  TimelineSummary,
} from '../common/drep-timeline.contract';
import { drepIdAliasKey, isVotingOption } from './drep-stake.util';
import { TIMELINE_FIGURES_SQL } from './drep-timeline.sql';
import { TimelineFiguresCache } from './timeline-figures-cache';

// 1s is ~60x the large fixture's 17ms p95; see the #448 measurement runbook.
export const FIGURES_STATEMENT_TIMEOUT_MS = 1_000;
const caches = new WeakMap<
  DataSource,
  TimelineFiguresCache<TimelineFiguresResponse>
>();
interface Context {
  revision: string;
  updated_at: Date | string | null;
  aliases: string[];
}
const contextSql = `SELECT r.generation||':'||r.revision::text AS revision,r.updated_at,
  ARRAY(SELECT DISTINCT drep_id FROM dreps WHERE drep_id=$1 OR
    ($2::text IS NOT NULL AND length(hex)>=56 AND lower(right(hex,56))=$2)) AS aliases
  FROM timeline_figures_revision r WHERE r.id=1`;
class SourceChanged extends Error {}

function figuresIdentity(id: string): { key: string; aliases: string[] } {
  try {
    const drep = DRep.from_bech32(id);
    try {
      const key = drep.to_bech32(false);
      return { key, aliases: [...new Set([key, drep.to_bech32(true)])] };
    } finally {
      drep.free();
    }
  } catch {
    return { key: `id:${id}`, aliases: [id] };
  }
}

export async function loadTimelineFigures(
  db: DataSource,
  network: string,
  voterId: string,
  epoch: number,
): Promise<TimelineFiguresResponse> {
  let cache = caches.get(db);
  if (!cache) {
    cache = new TimelineFiguresCache();
    caches.set(db, cache);
  }
  const identity = figuresIdentity(voterId);
  const canonicalDrepId = identity.key;
  const aliasKey = drepIdAliasKey(voterId);
  const parameters = [
    voterId,
    aliasKey.startsWith('hex:') ? aliasKey.slice(4) : null,
  ];
  for (let attempt = 0; attempt < 2; attempt++) {
    const [context] = await db.query<Context[]>(contextSql, parameters);
    if (!context)
      throw new ServiceUnavailableException(
        'Figures source revision is unavailable',
      );
    const key = JSON.stringify([
      network,
      canonicalDrepId,
      epoch,
      context.revision,
      'unknown',
    ]);
    try {
      return await cache.get(key, () =>
        db.transaction('REPEATABLE READ', async (manager) => {
          await manager.query(
            `SET LOCAL statement_timeout = '${FIGURES_STATEMENT_TIMEOUT_MS}ms'`,
          );
          const [snapshot] = await manager.query<Context[]>(
            contextSql,
            parameters,
          );
          if (!snapshot || snapshot.revision !== context.revision)
            throw new SourceChanged();
          const aliases = [
            ...new Set([
              ...identity.aliases,
              ...snapshot.aliases.filter(
                (id) => figuresIdentity(id).key === canonicalDrepId,
              ),
            ]),
          ];
          const [figures] = await manager.query<{ summary: TimelineSummary }[]>(
            TIMELINE_FIGURES_SQL,
            [aliases, epoch, isVotingOption(voterId)],
          );
          if (!figures?.summary)
            throw new ServiceUnavailableException(
              'Figures could not be loaded',
            );
          return {
            summary: figures.summary,
            network,
            canonicalDrepId,
            sourceRevision: snapshot.revision,
            sourceUpdatedAt:
              snapshot.updated_at === null
                ? null
                : new Date(snapshot.updated_at).toISOString(),
            epoch,
            coverage: 'unknown',
          };
        }),
      );
    } catch (error) {
      if (error instanceof SourceChanged) continue;
      throw error;
    }
  }
  throw new ServiceUnavailableException(
    'Figures source changed; retry shortly',
  );
}
