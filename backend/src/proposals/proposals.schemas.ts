import { z } from 'zod';
import { routeId } from 'src/common/validation';

/** Query of GET /proposals: `query` is a search string (id, tx hash, type). */
export const proposalQuerySchema = z.object({
  query: z.string().max(512),
});

export const proposalIdParam = routeId;
