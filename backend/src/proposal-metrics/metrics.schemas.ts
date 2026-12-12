import { z } from 'zod';
import { routeId } from 'src/common/validation';

/** Query of GET /metrics; `category`/`committee` are comma separated. */
export const metricsQuerySchema = z.object({
  s: z.string().optional(),
  category: z.string().optional(),
  committee: z.string().optional(),
});
export type MetricsQuery = z.output<typeof metricsQuerySchema>;

/** `:username` of GET /metrics/catalyst-proposals/:username. */
export const catalystUsernameParam = routeId;
