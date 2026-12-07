import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { bech32 } from 'bech32';
import { DrepService } from './drep.service';

const hex = `22${'cd'.repeat(28)}`;
const id = bech32.encode('drep', bech32.toWords(Buffer.from(hex, 'hex')));
const detail = {
  drep_id: id,
  hex,
  amount: '12000000',
  active: true,
  retired: false,
  has_script: false,
};
const anchor = {
  drep_id: id,
  url: 'https://example.org/details.json',
  hash: 'e'.repeat(64),
};

function service(metadata: () => Promise<unknown>, detailRead?: Error) {
  const read = vi.fn((_id: string, resource: 'detail' | 'metadata') =>
    resource === 'detail'
      ? detailRead === undefined
        ? Promise.resolve(detail)
        : Promise.reject(detailRead)
      : metadata(),
  );
  return Object.assign(Object.create(DrepService.prototype), {
    drepRepository: {
      getSingleDrepViaVoterID: vi
        .fn()
        .mockRejectedValue(new NotFoundException()),
    },
    blockfrostService: {
      readGatewayDrepProfile: read,
      getDRepInfo: vi.fn(),
      getDRepMetadata: vi.fn(),
    },
  }) as DrepService;
}

const httpError = (status: number) =>
  Object.assign(new Error(`HTTP ${status}`), { response: { status } });
const absent = () => Promise.reject(httpError(404));

describe('profile existence is independent of provider health and metadata', () => {
  it('preserves a real upstream 404 as missing', async () => {
    const s = service(absent, httpError(404));
    await expect(s.getSingleDrepViaVoterID(id)).rejects.toMatchObject({
      status: 404,
    });
    await expect(s.getMetadata(id)).resolves.toBeNull();
  });

  it.each([new Error('offline'), httpError(429), httpError(503)])(
    'does not translate upstream failure to 404',
    async (error) => {
      const s = service(absent, error);
      await expect(s.getSingleDrepViaVoterID(id)).rejects.toMatchObject({
        status: 503,
      });
      expect(s['blockfrostService'].getDRepInfo).not.toHaveBeenCalled();
    },
  );

  it('does not turn failed metadata into an absent file', async () => {
    const s = service(() => Promise.reject(new Error('offline')));
    await expect(s.getMetadata(id)).rejects.toMatchObject({ status: 503 });
    expect(s['blockfrostService'].getDRepMetadata).not.toHaveBeenCalled();
  });

  it('reports no metadata only after a definitive absent response', async () => {
    const s = service(absent);
    await expect(s.getMetadata(id)).resolves.toBeNull();
  });
});

it('does not call a published but unavailable document absent', async () => {
  const s = service(() => Promise.resolve({ ...anchor, json_metadata: null }));
  await expect(s.getMetadata(id)).rejects.toMatchObject({ status: 503 });
});

it('preserves an explicitly malformed document as nonretryable', async () => {
  const s = service(() => Promise.reject(httpError(422)));
  await expect(s.getMetadata(id)).rejects.toMatchObject({ status: 422 });
});

it.each([false, 0, ''])(
  'classifies a malformed gateway document %j as nonretryable',
  async (json_metadata) => {
    const s = service(() => Promise.resolve({ ...anchor, json_metadata }));
    await expect(s.getMetadata(id)).rejects.toMatchObject({ status: 422 });
  },
);
