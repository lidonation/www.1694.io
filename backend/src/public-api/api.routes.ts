import { z } from 'zod';
import { count, defineRoute, noInput } from './contract';

/** What this deployment is, for a first call. */
export const describeApi = defineRoute({
  path: '/v1',
  operationId: 'describeApi',
  tag: 'API',
  summary: 'Name, version and network',
  description:
    'Says which Cardano network the answers are about. `api.1694.io` reads mainnet and `preview-api.1694.io` reads the Preview test network.',
  params: noInput,
  query: noInput,
  output: z.object({
    name: z.string(),
    version: count.describe('Major version, as in the path.'),
    network: z.enum(['mainnet', 'preview']),
  }),
  cacheSeconds: 300,
  example: {
    params: {},
    query: {},
    answer: { name: '1694.io public API', version: 1, network: 'mainnet' },
  },
});

export const readSpec = defineRoute({
  path: '/v1/openapi.json',
  operationId: 'getOpenApi',
  tag: 'API',
  summary: 'This description of the API',
  description: 'The OpenAPI 3.1 file for every `/v1` route.',
  params: noInput,
  query: noInput,
  output: z.looseObject({
    openapi: z.string(),
    info: z.looseObject({ title: z.string(), version: z.string() }),
    paths: z.looseObject({}),
  }),
  cacheSeconds: 300,
  example: {
    params: {},
    query: {},
    answer: {
      openapi: '3.1.0',
      info: { title: '1694.io public API', version: '1.0.0' },
      paths: {},
    },
  },
});
