import { z } from 'zod';
import { pageNumber, pageSize } from 'src/common/validation';
import { entityCatalogueSchema } from './entity-registry.schema';

export const ENTITIES_PAGE_SIZE = 24;
/** Ordered by figures that are not in the database, so every match is read before paging. */
export const FIGURE_SORTS = ['awarded', 'paid', 'last-award'] as const;
export const entitiesQuerySchema = z
  .object({
    q: z.string().trim().max(512).default(''),
    kind: entityCatalogueSchema.shape.entities.element.shape.kind.optional(),
    profile: z.enum(['claimed', 'unclaimed']).optional(),
    page: pageNumber(1),
    limit: pageSize(ENTITIES_PAGE_SIZE),
    /** `proposals` counts governance actions and off-chain proposals together. */
    sort: z
      .enum([
        'name',
        'proposals',
        'off-chain-proposals',
        'received',
        'administered',
        ...FIGURE_SORTS,
      ])
      .catch('awarded'),
    /** Without it, names run A to Z and everything else starts with the most. */
    dir: z.enum(['asc', 'desc']).optional(),
    /** The one currency that `awarded` and `paid` compare. Nothing is converted into it. */
    currency: z
      .string()
      .regex(/^[A-Za-z0-9]{1,16}$/)
      .default('ADA'),
  })
  .refine((value) => Number.isSafeInteger((value.page - 1) * value.limit), {
    path: ['page'],
    message: 'Page offset is too large',
  });
export type EntitiesQuery = z.infer<typeof entitiesQuerySchema>;
