import { expect, test } from 'vitest';
import { printBaseline } from './print-baseline';
import { validateRuntimeRevision } from './runtime-settings.contract';

test('prints a publishable baseline of ids and booleans only', () => {
  const env = {
    CARDANO_NETWORK: 'mainnet',
    CLAIM_MAIL_ENABLED: 'true',
    RUNTIME_CONFIG_READ_TOKEN: 'secret-token-value-that-must-not-print',
  };
  const output = printBaseline(env);
  const values = JSON.parse(output) as Record<string, boolean>;
  expect(values).toMatchObject({
    'claim-mail': true,
    'feedback-mail': false,
  });
  expect(values).not.toHaveProperty('govtool-budget-archive');
  // Their baselines live in the frontend env; absent means inherit it.
  expect(values).not.toHaveProperty('sitemap');
  expect(values).not.toHaveProperty('entity-claim-entry');
  expect(output).not.toContain('secret-token');
  expect(
    validateRuntimeRevision(
      {
        schema: 1,
        environment: 'mainnet',
        revision: 1,
        basedOn: 0,
        publishedAt: '2026-12-17T20:00:00.000Z',
        reason: 'Baseline from deployment',
        values,
      },
      'mainnet',
    ).ok,
  ).toBe(true);
});

test('refuses an unknown network', () => {
  expect(() => printBaseline({ CARDANO_NETWORK: 'testnet' })).toThrow(
    /preview or mainnet/,
  );
});
