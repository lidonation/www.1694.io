import { z } from 'zod';
import { pageNumber } from 'src/common/validation';
import { entityCatalogueSchema } from './entity-registry.schema';

export const ENTITIES_PAGE_SIZE = 24;
export const entitiesQuerySchema = z
  .object({
    q: z.string().trim().max(512).default(''),
    kind: entityCatalogueSchema.shape.entities.element.shape.kind.optional(),
    profile: z.enum(['claimed', 'unclaimed']).optional(),
    page: pageNumber(1),
    /** Name A to Z, most proposals first, or largest Awarded first. */
    sort: z.enum(['name', 'proposals', 'awarded']).catch('awarded'),
  })
  .refine(
    (value) => Number.isSafeInteger((value.page - 1) * ENTITIES_PAGE_SIZE),
    {
      path: ['page'],
      message: 'Page offset is too large',
    },
  );
export type EntitiesQuery = z.infer<typeof entitiesQuerySchema>;
