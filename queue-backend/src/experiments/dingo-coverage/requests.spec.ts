import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { of, throwError } from 'rxjs';
import { BlockfrostService } from '../../blockfrost/blockfrost.service';
import {
  RequestBudget,
  ProviderDeferred,
} from '../../blockfrost/request-budget';
import { REQUESTS } from './requests';

function setup() {
  const config = new ConfigService({
    CARDANO_API_URL: 'http://isolated.invalid/api/v0',
    CARDANO_API_PROJECT_ID: 'dummy',
  });
  const http = { get: vi.fn(), post: vi.fn() };
  const classifier = new RequestBudget(config, { query: vi.fn() } as never);
  const budget = {
    scope: () => 'isolated',
    acquire: () => Promise.resolve(),
    failure: (scope: string, error: unknown) =>
      classifier.failure(scope, error),
  };
  return {
    http,
    service: new BlockfrostService(
      config,
      http as unknown as HttpService,
      budget as never,
    ),
  };
}

describe('sanitized request inventory (not live Dingo coverage)', () => {
  it.each(REQUESTS)(
    '$method keeps its exact path, pagination and payload',
    async ({ method, args, path, response }) => {
      const { service, http } = setup();
      http.get.mockReturnValue(of({ data: response }));
      await expect(
        (
          service[method] as (...args: (string | number)[]) => Promise<unknown>
        ).apply(service, args),
      ).resolves.toEqual(response);
      expect(http.get).toHaveBeenCalledExactlyOnceWith(
        `http://isolated.invalid/api/v0${path}`,
        expect.objectContaining({ headers: { project_id: 'dummy' } }),
      );
      expect(http.post).not.toHaveBeenCalled();
    },
  );
  it('inventories every provider GET wrapper on the service', () => {
    const wrappers = Object.getOwnPropertyNames(BlockfrostService.prototype)
      .filter((name) => name.startsWith('get') && name !== 'getIpfsContent')
      .sort();
    expect([...new Set(REQUESTS.map(({ method }) => method))].sort()).toEqual(
      wrappers,
    );
  });
  it('does not turn a missing DRep into an empty balance', async () => {
    const { service, http } = setup();
    http.get.mockReturnValue(
      throwError(() => ({ response: { status: 404, data: 'missing' } })),
    );
    await expect(service.getDRepInfo('missing')).rejects.toMatchObject({
      status: 404,
    });
    expect(http.get).toHaveBeenCalledTimes(1);
  });
  it.each([403, 429])(
    'keeps %s as a deferral, not evidence that an endpoint is unsupported',
    async (status) => {
      const { service, http } = setup();
      http.get.mockReturnValue(throwError(() => ({ response: { status } })));
      await expect(service.getDRepInfo('drep1')).rejects.toBeInstanceOf(
        ProviderDeferred,
      );
      expect(http.get).toHaveBeenCalledTimes(1);
    },
  );
  it('validates submission bytes and ambiguity only through a mock; never retries', async () => {
    const { service, http } = setup();
    await expect(service.submitTransaction('')).rejects.toMatchObject({
      status: 400,
    });
    expect(http.post).not.toHaveBeenCalled();
    http.post.mockReturnValue(
      throwError(() => ({ response: { status: 503 } })),
    );
    await expect(service.submitTransaction('a100')).rejects.toMatchObject({
      status: 503,
      response: { code: 'SUBMISSION_OUTCOME_UNKNOWN' },
    });
    expect(http.post).toHaveBeenCalledExactlyOnceWith(
      'http://isolated.invalid/api/v0/tx/submit',
      Buffer.from('a100', 'hex'),
      expect.objectContaining({
        headers: { project_id: 'dummy', 'Content-Type': 'application/cbor' },
      }),
    );
    expect(http.get).not.toHaveBeenCalled();
  });
});
