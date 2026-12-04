import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { escapeLikePattern } from 'src/common/like-pattern';
import { GovernanceService } from 'src/governance/governance.service';
import { actionFreshness } from 'src/governance-actions/governance-action-freshness';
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
type StoredRow = Omit<EntityListRow, 'logo' | 'logoAllowed'> & {
  id: string;
  rawLogo: unknown;
};

@Injectable()
export class EntitiesService {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly governance: GovernanceService,
  ) {}

  async list(query: EntitiesQuery): Promise<EntitiesPage> {
    const chainEpoch = await this.governance.getChainEpoch();
    const [page] = await this.db.query<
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
    ]);
    const totalItems = Number(page.total_items);
    return {
      data: page.data.map(({ id, rawLogo, ...row }) => {
        const parsed = logoSchema.safeParse(rawLogo);
        const logo =
          permissionedIdentities.has(id) && parsed.success
            ? {
                light: parsed.data.light,
                dark: parsed.data.dark,
                icon: parsed.data.icon,
              }
            : null;
        return { ...row, logoAllowed: logo !== null, logo };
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
