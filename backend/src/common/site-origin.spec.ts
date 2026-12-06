import { expect, it } from 'vitest';
import { siteOrigin } from './site-origin';

it.each([
  ['mainnet', 'https://www.1694.io'],
  ['preview', 'https://preview.1694.io'],
  ['preprod', 'https://preview.1694.io'],
])('serves %s from %s', (network, origin) => {
  expect(siteOrigin(network)).toBe(origin);
});
