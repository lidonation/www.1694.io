import { expect, test } from 'vitest';

test('Mesh loads in jsdom with browser text encoding available', async () => {
  const bytes = new TextEncoder().encode('Cardano');
  expect(new TextDecoder().decode(bytes)).toBe('Cardano');
  const { Serialization } = await import('@meshsdk/core-cst');
  expect(Serialization.Transaction).toBeDefined();
});
