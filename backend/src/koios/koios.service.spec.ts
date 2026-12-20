import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { of, throwError } from 'rxjs';
import { KoiosService } from './koios.service';

const setup = (url?: string) => {
  const http = { get: vi.fn() };
  const service = new KoiosService(
    new ConfigService({ KOIOS_TREASURY_URL: url }),
    http as unknown as HttpService,
  );
  return { service, http };
};

describe('network-explicit Koios treasury source', () => {
  it('requests the chain epoch and converts lovelace', async () => {
    const { service, http } = setup('https://preview.koios.rest/api/v1/');
    http.get.mockReturnValue(
      of({ data: [{ epoch_no: 594, treasury: '1680000000123456' }] }),
    );
    await expect(service.getTreasuryBalance(594)).resolves.toEqual({
      balance: 1680000000.123456,
      epoch: 594,
    });
    expect(http.get).toHaveBeenCalledWith(
      'https://preview.koios.rest/api/v1/totals',
      {
        params: { _epoch_no: 594 },
        timeout: 5000,
        upstream: 'koios',
        maxRedirects: 0,
      },
    );
  });

  it.each([
    undefined,
    '',
    'ftp://koios.test',
    'http://koios.test/api/v1',
    'https://user:secret@koios.test',
    'https://koios.test/?key=secret',
    'https://koios.test/#fragment',
    'https://koios.test/?',
    'https://koios.test/#',
  ])('rejects absent or unsafe source %s without a request', async (url) => {
    const { service, http } = setup(url);
    await expect(service.getTreasuryBalance(594)).rejects.toThrow();
    expect(http.get).not.toHaveBeenCalled();
  });

  it.each(
    [
      [],
      {},
      [{ epoch_no: 593, treasury: '1' }],
      [{ epoch_no: 594, treasury: null }],
      [{ epoch_no: 594, treasury: '-1' }],
      [{ epoch_no: 594, treasury: 'NaN' }],
      [{ epoch_no: 594, treasury: '45000000000000001' }],
      [
        { epoch_no: 594, treasury: '1' },
        { epoch_no: 594, treasury: '2' },
      ],
    ].map((data) => ({ data })),
  )(
    'rejects unknown, mismatched or malformed balances %#',
    async ({ data }) => {
      const { service, http } = setup('https://koios.test/api/v1');
      http.get.mockReturnValue(of({ data }));
      await expect(service.getTreasuryBalance(594)).rejects.toThrow();
    },
  );

  it('propagates source failure for the panel to isolate', async () => {
    const { service, http } = setup('https://koios.test/api/v1');
    http.get.mockReturnValue(
      throwError(() => new Error('upstream unavailable')),
    );
    await expect(service.getTreasuryBalance(594)).rejects.toThrow(
      'upstream unavailable',
    );
  });
});
