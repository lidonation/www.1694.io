import 'reflect-metadata';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RequestMethod } from '@nestjs/common';
import {
  METHOD_METADATA,
  MODULE_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { MemoryHttpCacheStore } from 'src/common/http/shared/http-cache';

vi.hoisted(() => {
  process.env.CARDANO_API_URL ??= 'https://gateway.test';
  process.env.CARDANO_API_PROJECT_ID ??= 'test';
  process.env.PUBLIC_API_CLIENT_KEY ??= 'k'.repeat(32);
  process.env.CARDANO_NETWORK ??= 'preview';
  process.env.KOIOS_TREASURY_URL ??= 'https://koios.test/api';
});

import { AppModule } from '../app.module';
import type { RouteDefinition } from './contract';
import { READABLE_COLUMNS, READABLE_TABLES } from './database-access';
import {
  publicApiDatabaseOptions,
  publicApiHttpOptions,
  PublicApiModule,
} from './public-api.module';
import { ROUTE_DEFINITION } from './public-route';
import { PUBLIC_ROUTES } from './routes';

type Entry = {
  forwardRef?: () => unknown;
  module?: object;
  imports?: unknown[];
  controllers?: unknown[];
};
type Controller = { name: string; prototype: Record<string, object> };

/** Every module an application loads and every route its controllers answer. */
function inspect(root: object) {
  const modules = new Set<object>();
  const controllers = new Set<Controller>();
  const visit = (entry: Entry) => {
    if (typeof entry.forwardRef === 'function') {
      visit(entry.forwardRef());
      return;
    }
    const target = entry.module ?? entry;
    const read = (key: string) =>
      (Reflect.getMetadata(key, target) ?? []) as unknown[];
    [
      ...read(MODULE_METADATA.CONTROLLERS),
      ...(entry.controllers ?? []),
    ].forEach((controller) => controllers.add(controller as Controller));
    if (modules.has(target)) return;
    modules.add(target);
    [...read(MODULE_METADATA.IMPORTS), ...(entry.imports ?? [])].forEach(
      (next) => visit(next),
    );
  };
  visit(root);
  const handlers = [...controllers].flatMap((controller) => {
    const base = String(Reflect.getMetadata(PATH_METADATA, controller));
    return Object.getOwnPropertyNames(controller.prototype)
      .map((name) => controller.prototype[name])
      .filter((handler) => Reflect.hasMetadata(METHOD_METADATA, handler))
      .map((handler) => {
        const method = Reflect.getMetadata(
          METHOD_METADATA,
          handler,
        ) as RequestMethod;
        const path = String(Reflect.getMetadata(PATH_METADATA, handler));
        return {
          route: `${RequestMethod[method]} /${`${base}/${path}`
            .split('/')
            .filter(Boolean)
            .join('/')}`,
          definition: Reflect.getMetadata(
            ROUTE_DEFINITION,
            handler,
          ) as RouteDefinition,
        };
      });
  });
  return {
    modules: [...modules].map((mod) => (mod as { name?: string }).name),
    handlers,
    routes: handlers.map(({ route }) => route),
  };
}

describe('READABLE_TABLES', () => {
  // The grant fails on an unknown name, and then no public pod starts.
  it('names only tables and views that a migration creates', () => {
    const folder = join(__dirname, '../migrations');
    const created = new Set(
      readdirSync(folder)
        .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
        .flatMap((file) =>
          Array.from(
            readFileSync(join(folder, file), 'utf8').matchAll(
              /CREATE (?:TABLE|VIEW) (?:IF NOT EXISTS )?(?:"?public"?\.)?"?(\w+)/gi,
            ),
            ([, table]) => table,
          ),
        ),
    );
    const own = [...READABLE_TABLES, ...Object.keys(READABLE_COLUMNS)].filter(
      (table) => table !== 'migrations',
    );
    expect(own.filter((table) => !created.has(table))).toEqual([]);
  });
});

describe('PublicApiModule', () => {
  it('has a route for every definition, and a definition for every route', () => {
    const { handlers } = inspect(PublicApiModule);
    const served = handlers.filter(({ route }) => /^\w+ \/v1/.test(route));
    expect(
      served.map(({ definition }) => definition?.operationId).sort(),
    ).toEqual(PUBLIC_ROUTES.map(({ operationId }) => operationId).sort());
    for (const { route, definition } of served)
      expect(route).toBe(`GET ${definition.path.replace(/\{(\w+)\}/g, ':$1')}`);
  });

  it('answers only reads under /v1, health checks and metrics', () => {
    const { routes } = inspect(PublicApiModule);
    expect(routes).toContain('GET /v1');
    expect(
      routes.filter(
        (route) => !/^GET \/(v1|healthz|metrics)(\/|$)/.test(route),
      ),
    ).toEqual([]);
  });

  it('loads no sign-in, queue or live settings module', () => {
    const { modules } = inspect(PublicApiModule);
    for (const name of [
      'AuthModule',
      'JwtModule',
      'QueueModule',
      'NotificationsModule',
      'RuntimeConfigModule',
      'McpModule',
      'ActionSurveysModule',
      'EntityProfileModule',
      'FundingGroupsModule',
    ])
      expect(modules).not.toContain(name);
  });

  it('leaves /v1 and its limits out of the app backend', () => {
    const { modules, routes } = inspect(AppModule);
    expect(modules).not.toContain('PublicApiGuardsModule');
    expect(routes.length).toBeGreaterThan(50);
    expect(routes.filter((route) => /^\w+ \/v1(\/|$)/.test(route))).toEqual([]);
  });

  it('caches upstream answers in limited memory, not in Redis', () => {
    const store = publicApiHttpOptions.store(
      new ConfigService({ PUBLIC_API_CACHE_MAX_BYTES: '1000' }),
    );
    expect(store).toBeInstanceOf(MemoryHttpCacheStore);
    expect(store.maxBytes).toBe(1000);
  });

  it('opens a small pool and never migrates', () => {
    expect(
      publicApiDatabaseOptions(
        new ConfigService({ PUBLIC_API_DATABASE_POOL_SIZE: '3' }),
      ),
    ).toMatchObject({
      poolSize: 3,
      connectTimeoutMS: 2000,
      entities: [],
      migrations: [],
      migrationsRun: false,
      synchronize: false,
    });
  });
});
