import 'reflect-metadata';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { RequestMethod, type Type } from '@nestjs/common';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import {
  CUSTOM_ROUTE_ARGS_METADATA,
  GUARDS_METADATA,
  HEADERS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { beforeAll, describe, expect, test } from 'vitest';
import { offlineAnswers } from './offline-allowlist.contract';

const source = join(__dirname, '..');
const refused = [
  /^\/(auth|notes|comments|reactions|voting-center|notifications|entity-review)(\/|$)/,
  /^\/footer\/community-feedback(\/|$)/,
  /^\/(dreps|surveys)$/,
  /^\/dreps\/media$/,
  /^\/dreps\/[^/]+\/activity(\/|$)/,
  /^\/voters\/[^/]+\/delegation$/,
  /^\/actions-proposals\/[^/]+\/(eligibility|comments)$/,
  /claimed-profiles$/,
  /ownership$/,
];
type Route = { controller: Type; method: string; path: string };
const routes: Route[] = [];

/** `:id` and `:voterId` name the same segment. */
const shape = (path: string) => path.replace(/:[^/]+/g, ':');
const paths = (value: unknown) =>
  (Array.isArray(value) ? value : [value ?? '']) as string[];

beforeAll(async () => {
  const files = readdirSync(source, { recursive: true, encoding: 'utf8' });
  for (const file of files.filter((name) => /controller\.ts$/.test(name))) {
    const module = (await import(join(source, file))) as Record<
      string,
      unknown
    >;
    for (const controller of Object.values(module)) {
      if (
        typeof controller !== 'function' ||
        !Reflect.hasMetadata(PATH_METADATA, controller)
      )
        continue;
      const prototype = controller.prototype as Record<string, object>;
      for (const method of Object.getOwnPropertyNames(prototype)) {
        const handler = prototype[method];
        if (Reflect.getMetadata(METHOD_METADATA, handler) !== RequestMethod.GET)
          continue;
        for (const base of paths(
          Reflect.getMetadata(PATH_METADATA, controller),
        ))
          for (const end of paths(Reflect.getMetadata(PATH_METADATA, handler)))
            routes.push({
              controller: controller as Type,
              method,
              path: `/${base}/${end}`.replace(/\/+/g, '/').replace(/\/$/, ''),
            });
      }
    }
  }
}, 120_000);

/** Why a route may not be kept on a device; empty when it may. */
function objections(path: string): string[] {
  if (refused.some((pattern) => pattern.test(path))) return ['refused'];
  const found = routes.filter((route) => shape(route.path) === shape(path));
  if (!found.length) return ['no such GET route'];
  return found.flatMap(({ controller, method }) => {
    const handler = (controller.prototype as Record<string, object>)[method];
    const problems: string[] = [];
    if (
      Reflect.getMetadata(GUARDS_METADATA, handler) ??
      Reflect.getMetadata(GUARDS_METADATA, controller)
    )
      problems.push('has a guard');
    const args = Object.keys(
      (Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, method) as
        object | undefined) ?? {},
    );
    // The response is written to, never read.
    const allowed = [
      RouteParamtypes.QUERY,
      RouteParamtypes.PARAM,
      RouteParamtypes.RESPONSE,
    ].map(String);
    if (
      args.some(
        (key) =>
          key.includes(CUSTOM_ROUTE_ARGS_METADATA) ||
          !allowed.includes(key.split(':')[0]),
      )
    )
      problems.push('reads more than its address');
    const headers = (Reflect.getMetadata(HEADERS_METADATA, handler) ??
      []) as Array<{ name: string; value: string }>;
    for (const { name, value } of headers)
      if (
        (/^cache-control$/i.test(name) && /private/i.test(value)) ||
        (/^vary$/i.test(name) && /cookie/i.test(value))
      )
        problems.push('is marked personal');
    return problems;
  });
}

describe('answers kept for reading offline (#897)', () => {
  test.each(offlineAnswers.flatMap((answer) => answer.routes))(
    '%s is public and the same for every reader',
    (path) => expect(objections(path)).toEqual([]),
  );

  test.each([
    '/notes/all',
    '/notes/drep/:id',
    '/dreps/:voterId/activity',
    '/dreps/my-claimed-profiles',
    '/actions-proposals/:id/eligibility',
    '/auth/session',
    '/voting-center/queue',
  ])('%s could not be added', (path) =>
    expect(objections(path)).not.toEqual([]),
  );

  // The names above are refused by address. This proves the other checks work.
  test('a guard or a request parameter alone refuses a route', () => {
    expect(objections('/dreps/:voterId/retirement')).toContain('has a guard');
    expect(objections('/made/up')).toEqual(['no such GET route']);
  });
});
