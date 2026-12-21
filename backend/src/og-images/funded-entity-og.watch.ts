import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { entityNetwork } from 'src/entity-registry/entity-network';
import { planDRepOgRenders as planChangedRenders } from './drep-og.watch';
import { OgRenderEnqueuer } from './og-render.enqueuer';
import { FUNDED_ENTITY_OG_THROTTLE_MS } from './queue';

export const FUNDED_ENTITY_OG = 'funded-entity';
export const FUNDED_ENTITY_OG_WATCH_INTERVAL_MS = 15 * 60_000;

/**
 * Per entity, a digest of exactly what its image draws from the registry:
 * name, kind, funding groups (the MBO group chip) and the actions it
 * receives, each marked when another entity receives it too. Claim status, links and descriptions are not drawn, so editing
 * them queues nothing.
 */
export const FUNDED_ENTITY_FINGERPRINTS_SQL = `SELECT e.slug, md5(concat_ws('|', e.kind,
  (SELECT d.value#>>'{}' FROM entity_details d WHERE d.entity_id=e.id AND d.field='name'),
  (SELECT string_agg(g.group_slug, ',' ORDER BY g.group_slug) FROM entity_groups g WHERE g.entity_id=e.id),
  (SELECT string_agg(t.action_ref || CASE WHEN EXISTS(SELECT 1 FROM entity_governance_actions o
      WHERE o.network=t.network AND o.action_ref=t.action_ref AND o.entity_id<>t.entity_id AND o.role='recipient')
      THEN ':shared' ELSE '' END, ',' ORDER BY t.action_ref) FROM entity_governance_actions t
    WHERE t.entity_id=e.id AND t.network=$1 AND t.role='recipient'))) AS print
  FROM entities e ORDER BY e.slug`;

/** Entities that receive one action's withdrawal: the ids its payout re-renders. */
export const FUNDED_ENTITY_RECIPIENTS_SQL = `SELECT e.slug FROM entity_governance_actions t
  JOIN entities e ON e.id=t.entity_id
  WHERE t.network=$1 AND t.action_ref=$2 AND t.role='recipient' ORDER BY e.slug`;

/** The entity registry, read for the funded entity images (#798). */
@Injectable()
export class FundedEntityLinks {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly config: ConfigService,
  ) {}

  /** Slugs of the entities a withdrawal pays, for an action ref `<tx>#<index>`. */
  async recipients(actionRef: string): Promise<string[]> {
    const rows = await this.db.query<{ slug: string }[]>(
      FUNDED_ENTITY_RECIPIENTS_SQL,
      [entityNetwork(this.config), actionRef.toLowerCase()],
    );
    return rows.map((row) => row.slug);
  }

  async fingerprints(): Promise<Map<string, string>> {
    const rows = await this.db.query<{ slug: string; print: string }[]>(
      FUNDED_ENTITY_FINGERPRINTS_SQL,
      [entityNetwork(this.config)],
    );
    return new Map(rows.map((row) => [row.slug, row.print]));
  }
}

/**
 * Queues a funded entity image when a registry edit changes what it draws:
 * a rename, a new kind, a funding group or a newly tied payout. The first
 * read is the baseline; the daily sweep covers anything earlier.
 */
@Injectable()
export class FundedEntityOgWatch {
  private readonly logger = new Logger(FundedEntityOgWatch.name);
  private seen: Map<string, string> | null = null;
  private running = false;

  constructor(
    private readonly links: FundedEntityLinks,
    private readonly enqueuer: OgRenderEnqueuer,
  ) {}

  @Interval(FUNDED_ENTITY_OG_WATCH_INTERVAL_MS)
  async tick() {
    if (this.running) return [];
    this.running = true;
    try {
      const { changed, next } = planChangedRenders(
        this.seen,
        await this.links.fingerprints(),
      );
      this.seen = next;
      for (const slug of changed)
        await this.enqueuer.changed(
          FUNDED_ENTITY_OG,
          slug,
          FUNDED_ENTITY_OG_THROTTLE_MS,
        );
      return changed;
    } catch (error) {
      this.logger.warn(
        `Funded entity OG watch skipped (${error instanceof Error ? error.message : 'unknown error'})`,
      );
      return [];
    } finally {
      this.running = false;
    }
  }
}
