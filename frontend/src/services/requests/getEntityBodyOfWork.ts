import { entityBodyOfWorkSchema } from '@/lib/entityBodyOfWork';
import { getEntityPart } from './getEntityPart';

export const getEntityBodyOfWork = (slug: string) =>
  getEntityPart(slug, 'body-of-work', entityBodyOfWorkSchema);
