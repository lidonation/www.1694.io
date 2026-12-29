import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { escapeLikePattern } from 'src/common/like-pattern';
import { apiOrigin, siteOrigin } from 'src/common/site-origin';
import { EntityAwardsService } from 'src/entity-registry/entity-awards.service';
import type { AwardSource } from 'src/entity-registry/entity-awards.contract';
import { proposalEntitySource } from 'src/entity-registry/entity-attribution.contract';
import { entityNetwork } from 'src/entity-registry/entity-network';
import { publicEntityLogoSchema } from 'src/entity-registry/entity-registry.schema';
import { GatewayActions } from 'src/governance/gateway-actions';
import { GovernanceService } from 'src/governance/governance.service';
import { unavailable } from './strict-gateway';

type Identity = { id: string; slug: string; kind: string };
type StoredEntity = {
  slug: string;
  kind: string;
  name: string;
  logo: unknown;
};

/** Addresses of pages on the site this network belongs to. */
@Injectable()
export class SiteLinks {
  private readonly origin: string;
  private readonly api: string;

  constructor(config: ConfigService) {
    const network = config.get<string>('CARDANO_NETWORK');
    this.origin = siteOrigin(network);
    this.api = apiOrigin(network);
  }

  /** The site holds the logos of the public record, the API those an entity uploaded. */
  logo = (path: string) =>
    `${path.startsWith('/entity-logos/') ? this.api : this.origin}${path}`;

  entity = (slug: string) =>
    `${this.origin}/cardano-treasury-funded-entities/${slug}`;
  group = (slug: string) => `${this.origin}/cardano-mbos-groups/${slug}`;
  cycle = (group: string, cycle: string) =>
    `${this.origin}/cardano-governance-proposals?group=${group}&cycle=${cycle}`;
  proposal = (id: string) =>
    `${this.origin}/cardano-governance-proposals/${encodeURIComponent(id)}`;
  governanceAction = (id: string) =>
    `${this.origin}/cardano-governance-actions/${encodeURIComponent(id)}`;
  survey = (tx: string, index: number) =>
    `${this.origin}/cardano-governance-surveys/${tx}/${index}`;
}

/**
 * Published facts about entities. It asks for columns by name: the role of these
 * pods cannot read the review notes that the same tables hold.
 */
@Injectable()
export class PublicEntities {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly links: SiteLinks,
  ) {}

  /** The entity a slug answers as now, which can be another one after a merge. */
  async bySlug(slug: string): Promise<Identity | null> {
    const [entity] = await this.db.query<Identity[]>(
      'SELECT id,slug,kind FROM entities WHERE id=entity_by_slug($1)',
      [slug],
    );
    return entity ?? null;
  }

  async list(query: {
    q: string;
    kind?: string;
    page: number;
    pageSize: number;
  }) {
    const [found] = await this.db.query<
      [{ total: number; updated: string | null; rows: StoredEntity[] }]
    >(
      `WITH listed AS MATERIALIZED (
         SELECT e.id,e.slug,e.kind,n.value#>>'{}' AS name
         FROM entities e JOIN entity_details n ON n.entity_id=e.id AND n.field='name'
         WHERE NOT EXISTS (SELECT 1 FROM entity_merges m WHERE m.entity_id=e.id)
           AND n.value#>>'{}' ILIKE $1 AND ($2::text IS NULL OR e.kind=$2)
       ), paged AS (
         SELECT * FROM listed ORDER BY lower(name),slug LIMIT $3 OFFSET $4
       ) SELECT (SELECT count(*)::int FROM listed) AS total,
         (SELECT max(recorded_on)::text FROM entity_details) AS updated,
         COALESCE((SELECT jsonb_agg(jsonb_build_object('slug',p.slug,'kind',p.kind,'name',p.name,
             'logo',(SELECT value FROM entity_details l WHERE l.entity_id=p.id AND l.field='logo'))
           ORDER BY lower(p.name),p.slug) FROM paged p),'[]') AS rows`,
      [
        `%${escapeLikePattern(query.q.trim())}%`,
        query.kind ?? null,
        query.pageSize,
        (query.page - 1) * query.pageSize,
      ],
    );
    return {
      total: found.total,
      updated: found.updated,
      rows: found.rows.map((row) => this.summary(row)),
    };
  }

  async record({ id, slug, kind }: Identity) {
    const [details, groups] = await Promise.all([
      this.db.query<{ field: string; value: unknown; recorded_on: string }[]>(
        'SELECT field,value,recorded_on::text FROM entity_details WHERE entity_id=$1 ORDER BY field',
        [id],
      ),
      this.db.query<{ slug: string; name: string }[]>(
        `SELECT g.slug,g.record->>'name' AS name FROM entity_groups e
         JOIN funding_groups g ON g.slug=e.group_slug WHERE e.entity_id=$1 ORDER BY g.position`,
        [id],
      ),
    ]);
    const text = (field: string) => {
      const value = details.find((detail) => detail.field === field)?.value;
      return typeof value === 'string' ? value : null;
    };
    const name = text('name');
    if (!name) throw unavailable('Entity name');
    return {
      ...this.summary({
        slug,
        kind,
        name,
        logo: details.find(({ field }) => field === 'logo')?.value,
      }),
      description: text('description'),
      links: {
        website: text('website'),
        x: text('x'),
        github: text('github'),
        cardanoForum: text('cardano_forum'),
      },
      groups,
      recordedOn: details.map((detail) => detail.recorded_on).sort()[0],
    };
  }

  /** The one entity behind each of these proposals; one that is shared is left out. */
  async ofProposals(group: string, cycle: string, ids: string[]) {
    if (!ids.length) return new Map<string, never>();
    const rows = await this.db.query<
      { id: string; slug: string; name: string }[]
    >(
      `SELECT p.proposal_id AS id,min(e.slug) AS slug,min(n.value#>>'{}') AS name
       FROM (SELECT DISTINCT entity_id,proposal_id FROM entity_proposals
         WHERE network=$1 AND proposal_source=ANY($2::text[]) AND proposal_id=ANY($3::text[])) p
       JOIN entities e ON e.id=p.entity_id
       JOIN entity_details n ON n.entity_id=e.id AND n.field='name'
       GROUP BY p.proposal_id HAVING count(*)=1`,
      [
        entityNetwork(this.config),
        [group, proposalEntitySource(group, cycle)],
        ids,
      ],
    );
    return new Map(
      rows.map(({ id, slug, name }) => [id, this.link(slug, name)]),
    );
  }

  link = (slug: string, name: string) => ({
    slug,
    name,
    url: this.links.entity(slug),
  });

  /** A logo is published only together with the permission to show it. */
  private summary({ slug, kind, name, logo }: StoredEntity) {
    const published = logo ? publicEntityLogoSchema.safeParse(logo) : null;
    return {
      ...this.link(slug, name),
      kind,
      logo: published?.success
        ? {
            lightUrl: this.links.logo(published.data.light),
            darkUrl: this.links.logo(published.data.dark),
            iconUrl:
              published.data.icon && this.links.logo(published.data.icon),
          }
        : null,
    };
  }
}

/**
 * The awards of the entity page, for people who store the answer: a source that
 * cannot be read fails the whole answer. These pods cannot reach Catalyst Explorer,
 * and may not read who reviewed the match between a withdrawal and its payments.
 */
@Injectable()
export class StrictEntityAwards extends EntityAwardsService {
  constructor(
    @InjectDataSource() db: DataSource,
    config: ConfigService,
    governance: GovernanceService,
    gateway: GatewayActions,
  ) {
    super(db, config, governance, gateway, null);
  }

  protected override async attempt<T>(
    _slug: string,
    source: AwardSource,
    read: () => T | Promise<T>,
  ): Promise<T | null> {
    if (source === 'project-catalyst') return null;
    try {
      return await read();
    } catch (error) {
      throw unavailable(`Awards from ${source}`, error);
    }
  }

  protected override payments() {
    return null;
  }
}
