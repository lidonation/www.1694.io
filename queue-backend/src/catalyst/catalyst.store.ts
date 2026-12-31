import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { EntityReading } from './catalyst.source';
import {
  catalystGroupsFor,
  catalystProposalIdsFor,
} from './shared/catalyst-groups';

@Injectable()
export class CatalystStore {
  constructor(@InjectDataSource('default') private readonly db: DataSource) {}

  /**
   * Replaces an entity's copy, all of it or nothing. A reading without a proposal we have
   * saved is refused, unless we no longer link that proposal ourselves.
   */
  async save({ slug, proposals }: EntityReading, readAt: Date) {
    const ids = proposals.map(({ id }) => id);
    await this.db.transaction(async (db) => {
      const saved: unknown[] = await db.query(
        `INSERT INTO catalyst_entity_reads AS s(entity_slug,read_at) VALUES($1,$2)
         ON CONFLICT(entity_slug) DO UPDATE SET read_at=EXCLUDED.read_at
         WHERE s.read_at<EXCLUDED.read_at RETURNING entity_slug`,
        [slug, readAt],
      );
      // A newer run was here first.
      if (!saved.length) return;
      const lost = await db.query<{ proposal_id: string }[]>(
        `SELECT proposal_id FROM catalyst_entity_proposals
         WHERE entity_slug=$1 AND proposal_id<>ALL($2::text[])
           AND (group_id=ANY($3::text[]) OR proposal_id=ANY($4::text[]))
         ORDER BY 1`,
        [
          slug,
          ids,
          catalystGroupsFor(slug).map(({ id }) => id),
          catalystProposalIdsFor(slug),
        ],
      );
      if (lost.length)
        throw new Error(
          `the reply leaves out ${lost.length} saved proposals, such as ${lost[0].proposal_id}`,
        );
      await db.query(
        'DELETE FROM catalyst_entity_proposals WHERE entity_slug=$1 AND proposal_id<>ALL($2::text[])',
        [slug, ids],
      );
      // In one order, so two entities that share proposals cannot block each other.
      await db.query(
        `INSERT INTO catalyst_proposals AS s
           (id,title,fund,campaign,status,funding_status,amount_requested,amount_received,currency,link,slug,read_at)
         SELECT p.id,p.title,p.fund->>'title',p.campaign->>'title',p.status,p.funding_status,
           p.amount_requested,p.amount_received,p.currency,p.link,p.slug,$2
         FROM jsonb_to_recordset($1::jsonb) p(id text,title text,fund jsonb,campaign jsonb,status text,
           funding_status text,amount_requested numeric,amount_received numeric,currency text,link text,slug text)
         ORDER BY p.id
         ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,fund=EXCLUDED.fund,campaign=EXCLUDED.campaign,
           status=EXCLUDED.status,funding_status=EXCLUDED.funding_status,
           amount_requested=EXCLUDED.amount_requested,amount_received=EXCLUDED.amount_received,
           currency=EXCLUDED.currency,link=EXCLUDED.link,slug=EXCLUDED.slug,read_at=EXCLUDED.read_at
         WHERE s.read_at<=EXCLUDED.read_at`,
        [JSON.stringify(proposals), readAt],
      );
      await db.query(
        `INSERT INTO catalyst_entity_proposals(entity_slug,proposal_id,group_id)
         SELECT $1,p.id,p."groupId" FROM jsonb_to_recordset($2::jsonb) p(id text,"groupId" text)
         ON CONFLICT(entity_slug,proposal_id) DO UPDATE SET group_id=EXCLUDED.group_id`,
        [slug, JSON.stringify(proposals)],
      );
    });
  }
}
