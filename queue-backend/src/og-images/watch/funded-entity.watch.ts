import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { FUNDED_ENTITY_OG_THROTTLE_MS } from '../queue';
import type { OgWatch } from './og-watch';

/**
 * Per entity, a digest of exactly what its image draws from the registry:
 * name, kind, funding groups (the MBO group chip) and the actions it receives,
 * each marked when another entity receives it too. Claim status, links and
 * descriptions are not drawn, so editing them queues nothing.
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
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
  ) {}

  private network() {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (!['mainnet', 'preview', 'preprod'].includes(network))
      throw new Error('The entity chain network cannot be established.');
    return network;
  }

  /** Slugs of the entities a withdrawal pays, for an action ref `<tx>#<index>`. */
  async recipients(actionRef: string): Promise<string[]> {
    const rows = await this.db.query<{ slug: string }[]>(
      FUNDED_ENTITY_RECIPIENTS_SQL,
      [this.network(), actionRef.toLowerCase()],
    );
    return rows.map((row) => row.slug);
  }

  async prints(): Promise<Map<string, string>> {
    const rows = await this.db.query<{ slug: string; print: string }[]>(
      FUNDED_ENTITY_FINGERPRINTS_SQL,
      [this.network()],
    );
    return new Map(rows.map((row) => [row.slug, row.print]));
  }
}

/** Registry edits (#798): a rename, a new kind, a funding group or a newly tied payout. */
export const fundedEntityWatch = (
  links: Pick<FundedEntityLinks, 'prints'>,
): OgWatch => ({
  type: 'funded-entity',
  throttleMs: FUNDED_ENTITY_OG_THROTTLE_MS,
  observe: async () => ({
    current: new Map(
      [...(await links.prints())].map(([slug, print]) => [slug, { print }]),
    ),
  }),
});
