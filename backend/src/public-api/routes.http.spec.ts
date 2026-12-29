import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type PublicApi, servePublicApi } from '../../test/helpers/public-api';
import { PUBLIC_ROUTES } from './routes';

describe('the routes of /v1', () => {
  let api: PublicApi;
  beforeEach(async () => {
    api = await servePublicApi({});
  });
  afterEach(() => api.close());

  it('gives each route a name of its own', () => {
    const names = PUBLIC_ROUTES.map(({ operationId }) => operationId);
    expect(new Set(names).size).toBe(names.length);
  });

  it('answers the routes about the API itself', async () => {
    const { body } = await api.get('/v1');
    expect(body).toMatchObject({ version: 1, network: 'preview' });
    expect((await api.get('/v1/openapi.json')).body).toHaveProperty('paths');
  });
});
