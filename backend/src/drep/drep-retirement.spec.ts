import { bech32 } from 'bech32';
import { expect, test, vi } from 'vitest';
import { readDrepRetirement } from './drep-retirement';

const id = bech32.encode(
  'drep',
  bech32.toWords([0x22, ...new Array<number>(28).fill(1)]),
);
const update = { action: 'updated', deposit: null };

test('reads the newest registration after metadata updates and previous retirement', async () => {
  const getDRepUpdates = vi
    .fn()
    .mockResolvedValueOnce(Array(100).fill(update))
    .mockResolvedValueOnce([
      { action: 'registered', deposit: '713000000' },
      { action: 'deregistered', deposit: null },
      { action: 'registered', deposit: '500000000' },
    ]);
  await expect(readDrepRetirement({ getDRepUpdates }, id)).resolves.toEqual({
    retired: false,
    deposit: '713000000',
  });
  expect(getDRepUpdates.mock.calls).toEqual([
    [id, 1, 100],
    [id, 2, 100],
  ]);
});

test('does not use a historical deposit after retirement', async () => {
  const getDRepUpdates = vi
    .fn()
    .mockResolvedValue([
      update,
      { action: 'deregistered' },
      { action: 'registered', deposit: '500000000' },
    ]);
  await expect(readDrepRetirement({ getDRepUpdates }, id)).resolves.toEqual({
    retired: true,
  });
});

test.each([null, '1.2', '45000000000000001', undefined])(
  'fails closed without a valid certificate deposit: %s',
  async (deposit) => {
    const getDRepUpdates = vi
      .fn()
      .mockResolvedValue([{ action: 'registered', deposit }]);
    await expect(readDrepRetirement({ getDRepUpdates }, id)).rejects.toThrow(
      'deposit could not be verified',
    );
  },
);

test('accepts the legacy CIP-105 ID the wallet derives and queries the CIP-129 ID', async () => {
  const legacy = bech32.encode(
    'drep',
    bech32.toWords(new Array<number>(28).fill(1)),
  );
  const getDRepUpdates = vi
    .fn()
    .mockResolvedValue([{ action: 'registered', deposit: '500000000' }]);
  await expect(readDrepRetirement({ getDRepUpdates }, legacy)).resolves.toEqual(
    { retired: false, deposit: '500000000' },
  );
  expect(getDRepUpdates).toHaveBeenCalledWith(id, 1, 100);
});

test.each([
  'bad',
  bech32.encode(
    'drep',
    bech32.toWords([0x23, ...new Array<number>(28).fill(1)]),
  ),
  bech32.encode('drep_script', bech32.toWords(new Array<number>(28).fill(1))),
])(
  'rejects invalid or script credentials without querying the gateway: %s',
  async (voterId) => {
    const getDRepUpdates = vi.fn();
    await expect(
      readDrepRetirement({ getDRepUpdates }, voterId),
    ).rejects.toThrow('key DRep credential');
    expect(getDRepUpdates).not.toHaveBeenCalled();
  },
);
