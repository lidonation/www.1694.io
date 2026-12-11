import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { gatewayDrepNames } from './gateway-drep-names';

const DREP = 'drep1y24exvddjfweyrwga7duag35hcgztlgw5jy27j35rkt6ygcq9605l';
const HEX = '22ab9331ad925d920dc8ef9bcea234be1025fd0ea488af4a341d97a223';

function chain(givenName: unknown, fail = false) {
  return {
    readGatewayDrepProfile: vi.fn((_id: string, resource: string) => {
      if (fail) return Promise.reject(new Error('offline'));
      return Promise.resolve(
        resource === 'detail'
          ? {
              drep_id: DREP,
              hex: HEX,
              amount: '0',
              active: true,
              retired: false,
              has_script: false,
            }
          : {
              drep_id: DREP,
              url: 'https://example.test/m.jsonld',
              hash: 'a'.repeat(64),
              json_metadata: { body: { givenName } },
            },
      );
    }),
  } as unknown as BlockfrostService;
}

describe('gatewayDrepNames', () => {
  it.each([
    ['  Ada  ', 'Ada'],
    [{ '@value': 'Ada' }, 'Ada'],
    ['', null],
    [42, null],
  ])('reads the published name %j from the gateway', async (given, name) => {
    expect(await gatewayDrepNames(chain(given), [DREP, DREP])).toEqual(
      new Map([[DREP, name]]),
    );
  });

  it('names nobody when the gateway cannot answer, without failing', async () => {
    expect(await gatewayDrepNames(chain('Ada', true), [DREP])).toEqual(
      new Map([[DREP, null]]),
    );
  });
});
