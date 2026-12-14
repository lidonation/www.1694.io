import { describe, it, expect } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { RequestBudget, ProviderDeferred } from './request-budget';

function setup(settings: Record<string, string> = {}) {
  return { budget: new RequestBudget(new ConfigService(settings)) };
}
describe('provider error classification and safe configuration', () => {
  it.each([
    [402, 'quota'],
    [429, 'throttle'],
    [401, 'authentication'],
    [403, 'authentication'],
    [418, 'authentication'],
    [503, 'transient'],
  ])(
    'classifies %s without retaining the upstream payload',
    async (status, reason) => {
      const { budget } = setup();
      const error = await budget.failure('shared', {
        response: {
          status,
          data: 'secret-wallet-payload',
          headers: { 'retry-after': '172800' },
        },
      });
      expect(error).toBeInstanceOf(ProviderDeferred);
      expect((error as ProviderDeferred).reason).toBe(reason);
      expect((error as ProviderDeferred).retryAt).toBeGreaterThanOrEqual(
        Date.now() + 172799000,
      );
      expect(JSON.stringify(error)).not.toContain('secret-wallet-payload');
    },
  );
  it('fails closed when requests are not explicitly enabled', async () => {
    const { budget } = setup();
    await expect(budget.acquire('shared', true)).rejects.toMatchObject({
      reason: 'configuration',
    });
    await expect(budget.acquire('shared', false)).rejects.toMatchObject({
      reason: 'configuration',
    });
  });
  it.each([
    { CARDANO_DAILY_LIMIT: '-1' },
    { CARDANO_DAILY_LIMIT: '80001' },
    { CARDANO_DAILY_LIMIT: '10', CARDANO_BATCH_DAILY_LIMIT: '11' },
    { CARDANO_QUOTA_PRIMARY_SCOPE: 'not a scope' },
  ])('rejects unsafe configuration %j', (settings) => {
    expect(() => setup(settings).budget.scope()).toThrow();
  });
  it('keeps the explicit batch stop switch', async () => {
    const { budget } = setup({
      CARDANO_DAILY_LIMIT: '100',
      CARDANO_BATCH_DAILY_LIMIT: '0',
    });
    await expect(budget.acquire('shared', true)).rejects.toMatchObject({
      reason: 'configuration',
    });
    await expect(budget.acquire('shared', false)).resolves.toBeUndefined();
  });
  it('never counts or caps enabled requests', async () => {
    const { budget } = setup({
      CARDANO_DAILY_LIMIT: '1',
      CARDANO_BATCH_DAILY_LIMIT: '1',
    });
    for (let i = 0; i < 5; i++) {
      await expect(budget.acquire('shared', true)).resolves.toBeUndefined();
      await expect(budget.acquire('shared', false)).resolves.toBeUndefined();
    }
    // A provider deferral is per caller: it does not block the next request.
    await budget.failure('shared', { response: { status: 402 } });
    await expect(budget.acquire('shared', true)).resolves.toBeUndefined();
  });
  it('does not circuit-break an authoritative 404', async () => {
    const { budget } = setup();
    await expect(
      budget.failure('shared', { response: { status: 404 } }),
    ).resolves.toMatchObject({ status: 404 });
  });
});
