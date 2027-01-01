import { entityAwardsSchema } from '@/lib/entityBodyOfWork';
import { getEntityPart } from './getEntityPart';

export const getEntityAwards = (slug: string, signal?: AbortSignal) =>
  getEntityPart(slug, 'awards', entityAwardsSchema, signal);
