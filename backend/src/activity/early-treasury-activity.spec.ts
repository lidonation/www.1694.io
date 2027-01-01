import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EarlyTreasuryPayments } from '../analytics/early-treasury-payments';
import record from '../treasury-matches/data/mir-withdrawals-2026-12-31.json';
import { EarlyTreasuryActivityReader } from './early-treasury-activity';

const MINUTE = 60_000;
const ENDED = {
  id: 'mir-certificates-ended',
  at: '2024-09-01T21:44:51.000Z',
  beforeGovernance: { event: 'certificates_ended' },
};

/** The recorded history (#934) as the page's own service returns it. */
const group = (pot: string) => ({
  entries: record.entries
    .filter((entry) => entry.pot === pot)
    .map((entry) => ({
      id: entry.id,
      epoch: entry.epoch,
      kind: entry.kind,
      firstPaidAt: entry.transactions[0].time,
      paid: entry.paid,
      purpose: entry.epoch === 374 ? 'Project Catalyst Fund 9' : null,
      transactions: entry.transactions.map(({ hash, time }) => ({
        hash,
        at: time,
      })),
    })),
});
const history = {
  treasury: group('treasury'),
  reserves: group('reserves'),
} as unknown as EarlyTreasuryPayments;

const read = vi.fn<() => Promise<EarlyTreasuryPayments>>();
const readerOn = (network: string) =>
  new EarlyTreasuryActivityReader(
    { read },
    new ConfigService({ CARDANO_NETWORK: network }),
  );

beforeEach(() => {
  vi.useFakeTimers();
  read.mockReset().mockResolvedValue(history);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('treasury history before governance in the activity feed', () => {
  it('has each of the nine transfers once, on its own date, and the end of the certificates', async () => {
    const items = await readerOn('mainnet').read();
    expect(
      items.map(({ id, at }) => `${at.slice(0, 10)} ${id}`).sort(),
    ).toEqual([
      '2021-01-11 mir-treasury-241-transfer',
      '2021-07-15 mir-treasury-278-transfer',
      '2022-02-10 mir-treasury-320-transfer',
      '2022-05-26 mir-treasury-341-transfer',
      '2022-11-08 mir-treasury-374-transfer',
      '2023-05-02 mir-treasury-409-transfer',
      '2023-10-09 mir-treasury-441-transfer',
      '2024-03-06 mir-treasury-471-transfer',
      '2024-07-03 mir-treasury-495-transfer',
      '2024-09-01 mir-certificates-ended',
    ]);
    expect(
      items.find(({ id }) => id === 'mir-treasury-374-transfer')
        ?.beforeGovernance,
    ).toMatchObject({
      event: 'transfer',
      epoch: 374,
      lovelace: '33901607403799',
      purpose: 'Project Catalyst Fund 9',
      transactions: [expect.stringMatching(/^911bbe13[0-9a-f]{56}$/)],
    });
  });

  it('has nothing on other networks, and asks no gateway for it', async () => {
    expect(await readerOn('preview').read()).toEqual([]);
    expect(readerOn('preview').known()).toEqual([]);
    expect(read).not.toHaveBeenCalled();
  });

  it('gives what it knows without waiting, and reads the rest for later', async () => {
    const reader = readerOn('mainnet');
    expect(reader.known()).toEqual([ENDED]);
    expect(reader.known()).toEqual([ENDED]);
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(1);
    expect(reader.known()).toHaveLength(10);
  });

  it('waits for the first read only, and refreshes behind the answer after a minute', async () => {
    const reader = readerOn('mainnet');
    await Promise.all([reader.read(), reader.read()]);
    await reader.read();
    expect(read).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(MINUTE + 1);
    read.mockReturnValue(new Promise(() => {}));
    expect(await reader.read()).toHaveLength(10);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('leaves the transfers out when the gateway fails, asks again after a minute, and then keeps the last good read', async () => {
    read.mockRejectedValue(new ServiceUnavailableException());
    const reader = readerOn('mainnet');
    expect(await reader.read()).toEqual([ENDED]);
    expect(await reader.read()).toEqual([ENDED]);
    expect(read).toHaveBeenCalledTimes(1);

    const afterRefresh = async () => {
      vi.advanceTimersByTime(MINUTE + 1);
      await reader.read();
      await vi.advanceTimersByTimeAsync(0);
      return reader.read();
    };
    read.mockResolvedValue(history);
    expect(await afterRefresh()).toHaveLength(10);
    read.mockRejectedValue(new ServiceUnavailableException());
    expect(await afterRefresh()).toHaveLength(10);
    expect(read).toHaveBeenCalledTimes(3);
  });
});
