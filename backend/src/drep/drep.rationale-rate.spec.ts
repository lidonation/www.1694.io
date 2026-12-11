import {
  HttpException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { bech32 } from 'bech32';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DrepService } from './drep.service';

const keyHash = Buffer.alloc(28, 7);
const legacyId = bech32.encode('drep', bech32.toWords(keyHash));
const canonicalId = bech32.encode(
  'drep',
  bech32.toWords(Buffer.concat([Buffer.from([0x22]), keyHash])),
);

const record = { epoch: 1200, rationale: { votes: 4, with_rationale: 3 } };

function setup(read: () => Promise<unknown>) {
  const getGatewayDrepVotingData = vi.fn(read);
  const service = Object.assign(Object.create(DrepService.prototype), {
    blockfrostService: { getGatewayDrepVotingData },
  }) as DrepService;
  return { service, getGatewayDrepVotingData };
}

describe('DRep rationale rate', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the canonical credential from the gateway on every request', async () => {
    const { service, getGatewayDrepVotingData } = setup(() =>
      Promise.resolve(record),
    );
    const rate = { snapshotEpoch: 1199, verified: 3, votes: 4 };
    await expect(service.getRationaleRate(legacyId)).resolves.toEqual(rate);
    await expect(service.getRationaleRate(legacyId)).resolves.toEqual(rate);
    expect(getGatewayDrepVotingData.mock.calls).toEqual([
      ['drep-voting-record', 'limit=1&offset=0', canonicalId],
      ['drep-voting-record', 'limit=1&offset=0', canonicalId],
    ]);
  });

  it.each(['drep1invalid', `${canonicalId.slice(0, -1)}q`])(
    'returns 404 for an invalid credential without a gateway read (%s)',
    async (id) => {
      const { service, getGatewayDrepVotingData } = setup(() =>
        Promise.resolve(record),
      );
      await expect(service.getRationaleRate(id)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(getGatewayDrepVotingData).not.toHaveBeenCalled();
    },
  );

  it('maps a gateway outage to 503 without logging it a second time', async () => {
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const { service } = setup(() =>
      Promise.reject(
        new HttpException('Gateway voting data is unavailable', 503),
      ),
    );
    await expect(service.getRationaleRate(legacyId)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it('maps a record without valid rationale counts to 503 and logs why', async () => {
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const { service } = setup(() => Promise.resolve({ epoch: 1200 }));
    await expect(service.getRationaleRate(legacyId)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'DRep rationale rate unavailable (Invalid gateway rationale record)',
      DrepService.name,
    );
  });
});
