import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryService } from '@nestjs/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type PublicApi, servePublicApi } from '../../test/helpers/public-api';
import type { RouteDefinition } from './contract';
import { ROUTE_DEFINITION } from './public-route';
import { PUBLIC_ROUTES } from './routes';

describe('the routes of /v1', () => {
  let api: PublicApi;
  beforeEach(async () => {
    api = await servePublicApi({});
  });
  afterEach(() => api.close());

  /** The controller method behind every route that is really served. */
  const served = () =>
    api.app
      .get(DiscoveryService)
      .getControllers()
      .flatMap(({ metatype }) => {
        const { prototype } = metatype as { prototype: Record<string, object> };
        return Object.getOwnPropertyNames(prototype)
          .filter((name) =>
            Reflect.hasMetadata(METHOD_METADATA, prototype[name]),
          )
          .map((name) => ({
            handler: prototype[name],
            definition: Reflect.getMetadata(
              ROUTE_DEFINITION,
              prototype[name],
            ) as RouteDefinition,
          }));
      });

  it('serves every definition, and nothing else', () => {
    const routes = served();
    expect(routes.map(({ definition }) => definition.path).sort()).toEqual(
      PUBLIC_ROUTES.map(({ path }) => path).sort(),
    );
    for (const { handler, definition } of routes) {
      expect(PUBLIC_ROUTES).toContain(definition);
      expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
        RequestMethod.GET,
      );
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
        definition.path.replace('{id}', ':id'),
      );
    }
  });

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
