import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { escapeLikePattern } from 'src/common/like-pattern';
import { GovernanceService } from 'src/governance/governance.service';
import { actionFreshness } from 'src/governance-actions/governance-action-freshness';
import type { EntityFunds } from './entity-funds.contract';
import { EntityFundsService } from './entity-funds.service';
import initial from './data/public-record-2026-11-19.json';
import { entityCatalogueSchema } from './entity-registry.schema';
import { ENTITIES_PAGE_SIZE, type EntitiesQuery } from './entities.schemas';
import { entitiesSql } from './entities.sql';
import type { EntitiesPage, EntityListRow } from './entities.types';

const logoSchema =
  entityCatalogueSchema.shape.entities.element.shape.details.element.shape.value
    .options[1];
const permissionedIdentities = new Set(
  initial.entities
    .filter((e) => e.details.some((d) => d.field === 'logo'))
    .map((e) => e.id),
);
type StoredRow = Omit<EntityListRow, 'logo' | 'logoAllowed' | 'awarded'> & {
  id: string;
  rawLogo: unknown;
};

@Injectable()
export class EntitiesService {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly governance: GovernanceService,
    private readonly funds: EntityFundsService,
  ) {}

  async list(query: EntitiesQuery): Promise<EntitiesPage> {
    const [chainEpoch, [page]] = await Promise.all([
      this.governance.getChainEpoch(),
      this.db.query<
        Array<{
          data: StoredRow[];
          total_entities: string;
          total_items: string;
          read_at: string | null;
        }>
      >(entitiesSql, [
        query.q ? `%${escapeLikePattern(query.q)}%` : '',
        query.kind ?? null,
        query.profile ?? null,
        (query.page - 1) * ENTITIES_PAGE_SIZE,
        ENTITIES_PAGE_SIZE,
      ]),
    ]);
    const figures = page.data.length
      ? await this.funds.read(page.data.map((row) => row.id))
      : new Map<string, EntityFunds>();
    const totalItems = Number(page.total_items);
    return {
      data: page.data.map(({ id, rawLogo, ...row }) => {
        const funds = figures.get(id);
        if (!funds)
          throw new ServiceUnavailableException(
            'Entity figures are unavailable.',
          );
        const parsed = logoSchema.safeParse(rawLogo);
        const logo =
          permissionedIdentities.has(id) && parsed.success
            ? {
                light: parsed.data.light,
                dark: parsed.data.dark,
                icon: parsed.data.icon,
              }
            : null;
        return {
          ...row,
          logoAllowed: logo !== null,
          logo,
          awarded: funds.kind === 'figures' ? funds.awarded : funds,
        };
      }),
      totalEntities: Number(page.total_entities),
      totalItems,
      currentPage: query.page,
      itemsPerPage: ENTITIES_PAGE_SIZE,
      totalPages: Math.ceil(totalItems / ENTITIES_PAGE_SIZE),
      readAt: page.read_at,
      ...actionFreshness({ updated_at: page.read_at, epoch: null }, chainEpoch),
    };
  }
}
