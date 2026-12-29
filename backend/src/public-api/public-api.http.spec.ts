import {
  Controller,
  Get,
  type INestApplication,
  Logger,
  NotFoundException,
  Param,
  Req,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AxiosError } from 'axios';
import type { Request } from 'express';
import type { AddressInfo, Server } from 'node:net';
import { QueryFailedError } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GatewayGovernanceUnavailable,
  governanceFailure,
} from 'src/action-surveys/shared/gateway-governance';
import { ProviderDeferred, RequestBudget } from 'src/blockfrost/request-budget';
import { OutboundBusyError } from 'src/common/http/shared/outbound-gate';
import { HealthzModule } from 'src/healthz/healthz.module';
import { configurePublicApi } from './public-api.http';
import { PublicApiController } from './public-api.controller';

const state = { working: 0, finish: [] as (() => void)[] };
const databaseError = (code: string) =>
  new QueryFailedError(
    'SELECT 1',
    [],
    Object.assign(new Error('pg'), { code }),
  );

/** Every way the backend's clients report a source that gave no answer. */
const sourceErrors: Record<string, () => unknown> = {
  'a full gate, seen by a governance read': () =>
    governanceFailure('proposals', new OutboundBusyError()),
  'a governance read without an answer': () =>
    new GatewayGovernanceUnavailable('proposals', null),
  'an axios call that timed out': () =>
    new AxiosError('timeout of 10000ms exceeded', 'ECONNABORTED'),
  'an axios call answered with 502': () =>
    Object.assign(new AxiosError('refused', 'ERR_BAD_RESPONSE'), {
      response: { status: 502 },
    }),
  'a fetch that timed out': () => new DOMException('late', 'TimeoutError'),
  'a fetch without a connection': () => new TypeError('fetch failed'),
  'a database name that does not resolve': () =>
    Object.assign(new Error('getaddrinfo'), { code: 'EAI_AGAIN' }),
};
const programErrors: Record<string, () => unknown> = {
  'a governance read of a record that does not exist': () =>
    new GatewayGovernanceUnavailable('proposals', 404),
  'an axios call the source found wrong': () =>
    Object.assign(new AxiosError('refused', 'ERR_BAD_REQUEST'), {
      response: { status: 400 },
    }),
  'a wrong type in our own code': () => new TypeError('x is not a function'),
};

/** Stands in for the data routes that #901 adds. */
@Controller('v1/probe')
class ProbeController {
  @Get('slow')
  async slow() {
    state.working++;
    await new Promise<void>((done) => state.finish.push(done));
    state.working--;
    return { done: true };
  }
  @Get('session')
  session(@Req() req: Request) {
    return {
      cookie: req.headers.cookie ?? null,
      authorization: req.headers.authorization ?? null,
    };
  }
  @Get('missing')
  missing() {
    throw new NotFoundException('No such record');
  }
  @Get('fault')
  fault() {
    throw new Error('project_id secret-key was refused');
  }
  @Get('gateway-busy')
  gatewayBusy() {
    throw new OutboundBusyError();
  }
  @Get('gateway-throttled')
  gatewayThrottled() {
    throw new ProviderDeferred('scope', 'throttle', Date.now() + 30_000, 429);
  }
  @Get('gateway-slot-refused')
  gatewaySlotRefused() {
    // The way BlockfrostService reports a refused slot.
    return new RequestBudget(new ConfigService())
      .failure('scope', new OutboundBusyError())
      .then((error) => Promise.reject(error));
  }
  @Get('error/:name')
  error(@Param('name') name: string) {
    throw { ...sourceErrors, ...programErrors }[name]();
  }
  @Get('pool-full')
  poolFull() {
    throw new Error('timeout exceeded when trying to connect');
  }
  @Get('query-stopped')
  queryStopped() {
    throw databaseError('08P01');
  }
  @Get('bad-query')
  badQuery() {
    throw databaseError('42703');
  }
}

describe('the public API over HTTP', () => {
  let app: INestApplication;
  let origin: string;
  const call = (path: string, init?: RequestInit) => fetch(origin + path, init);

  beforeEach(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    state.working = 0;
    state.finish = [];
    const testing = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [() => ({ CARDANO_NETWORK: 'preview' })],
        }),
        HealthzModule,
      ],
      controllers: [PublicApiController, ProbeController],
    }).compile();
    app = testing.createNestApplication({ bodyParser: false });
    configurePublicApi(app, { maxRequests: 2, requestTimeoutMs: 400 });
    await app.listen(0, '127.0.0.1');
    const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
    origin = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    state.finish.forEach((done) => done());
    await app.close();
    vi.restoreAllMocks();
  });

  it('names the API, its version and the network', async () => {
    const response = await call('/v1');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      name: '1694.io public API',
      version: 1,
      network: 'preview',
    });
  });

  it('lets any website read answers, errors included, without credentials', async () => {
    for (const path of ['/v1', '/v1/probe/missing', '/v1/probe/pool-full']) {
      const { headers } = await call(path, {
        headers: { Origin: 'https://example.org' },
      });
      expect(headers.get('access-control-allow-origin')).toBe('*');
      expect(headers.get('access-control-allow-credentials')).toBeNull();
      expect(headers.get('access-control-expose-headers')).toContain(
        'Retry-After',
      );
    }
  });

  it('answers a preflight with the read methods only', async () => {
    const { status, headers } = await call('/v1', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://example.org',
        'Access-Control-Request-Method': 'GET',
      },
    });
    expect(status).toBe(204);
    expect(headers.get('access-control-allow-methods')).toBe(
      'GET,HEAD,OPTIONS',
    );
    expect(headers.get('access-control-allow-credentials')).toBeNull();
  });

  it('answers HEAD and refuses every writing method', async () => {
    expect((await call('/v1', { method: 'HEAD' })).status).toBe(200);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const response = await call('/v1', { method });
      expect(response.status).toBe(405);
      expect(response.headers.get('allow')).toBe('GET, HEAD, OPTIONS');
    }
  });

  it('drops a session before any route can see it', async () => {
    const response = await call('/v1/probe/session', {
      headers: {
        Cookie: '__Host-session1694=token',
        Authorization: 'Bearer token',
      },
    });
    expect(await response.json()).toEqual({
      cookie: null,
      authorization: null,
    });
  });

  it.each(['gateway-busy', 'gateway-throttled', 'pool-full', 'query-stopped'])(
    'answers 503 with Retry-After for %s',
    async (route) => {
      const response = await call(`/v1/probe/${route}`);
      expect(response.status).toBe(503);
      expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
      expect(response.headers.get('cache-control')).toBe('no-store');
    },
  );

  it.each(Object.keys(sourceErrors))(
    'answers 503 with Retry-After for %s',
    async (name) => {
      const response = await call(
        `/v1/probe/error/${encodeURIComponent(name)}`,
      );
      expect(response.status).toBe(503);
      expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
    },
  );

  it.each(Object.keys(programErrors))('answers 500 for %s', async (name) => {
    const response = await call(`/v1/probe/error/${encodeURIComponent(name)}`);
    expect(response.status).toBe(500);
  });

  it('asks for a short wait when only a gateway slot was missing', async () => {
    const response = await call('/v1/probe/gateway-slot-refused');
    expect(response.status).toBe(503);
    expect(Number(response.headers.get('retry-after'))).toBeLessThanOrEqual(5);
  });

  it('keeps the status and message of an ordinary refusal', async () => {
    const response = await call('/v1/probe/missing');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      statusCode: 404,
      message: 'No such record',
    });
  });

  it.each(['fault', 'bad-query'])(
    'answers 500 without the cause for %s',
    async (route) => {
      const response = await call(`/v1/probe/${route}`);
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({
        statusCode: 500,
        message: 'Internal server error',
      });
    },
  );

  it('refuses requests over the cap at once, but still answers health checks', async () => {
    const slow = [call('/v1/probe/slow'), call('/v1/probe/slow')];
    await vi.waitFor(() => expect(state.working).toBe(2));
    const refused = await call('/v1');
    expect(refused.status).toBe(503);
    expect(refused.headers.get('retry-after')).toBe('1');
    expect((await call('/healthz/live')).status).toBe(200);

    state.finish.forEach((done) => done());
    for (const response of await Promise.all(slow))
      expect(response.status).toBe(200);
    expect((await call('/v1')).status).toBe(200);
  });

  it('answers 503 when a request takes too long, and survives the late answer', async () => {
    const response = await call('/v1/probe/slow');
    expect(response.status).toBe(503);
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
    state.finish.forEach((done) => done());
    await vi.waitFor(() => expect(state.working).toBe(0));
    expect((await call('/v1')).status).toBe(200);
  });

  it('frees the place of a visitor who leaves', async () => {
    const leaving = new AbortController();
    const slow = [1, 2].map(() =>
      call('/v1/probe/slow', { signal: leaving.signal }).catch(() => null),
    );
    await vi.waitFor(() => expect(state.working).toBe(2));
    leaving.abort();
    await Promise.all(slow);
    await vi.waitFor(async () => expect((await call('/v1')).status).toBe(200));
  });
});
