import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import { DrepService } from './drep.service';
function service() {
  return Object.assign(Object.create(DrepService.prototype), {
    drepRepository: {
      getSingleDrepViaVoterID: vi
        .fn()
        .mockRejectedValue(new NotFoundException()),
    },
    governanceService: {
      getSingleDRep: vi.fn().mockResolvedValue({ metadata: null }),
    },
    blockfrostService: { getDRepInfo: vi.fn(), getDRepMetadata: vi.fn() },
  }) as DrepService;
}
describe('profile existence is independent of provider health and metadata', () => {
  it('preserves a real upstream 404 as missing', async () => {
    const s = service();
    vi.mocked(s['blockfrostService'].getDRepInfo).mockRejectedValue({
      response: { status: 404 },
    });
    await expect(s.getSingleDrepViaVoterID('drep1test')).rejects.toMatchObject({
      status: 404,
    });
  });
  it.each([
    new Error('offline'),
    { response: { status: 429 } },
    { response: { status: 503 } },
  ])('does not translate upstream failure to 404', async (error) => {
    const s = service();
    vi.mocked(s['blockfrostService'].getDRepInfo).mockRejectedValue(error);
    await expect(s.getSingleDrepViaVoterID('drep1test')).rejects.toMatchObject({
      status: 503,
    });
  });
  it('does not turn failed metadata into an absent file', async () => {
    const s = service();
    vi.mocked(s['blockfrostService'].getDRepMetadata).mockRejectedValue(
      new Error('offline'),
    );
    await expect(s.getMetadata('drep1test')).rejects.toMatchObject({
      status: 503,
    });
  });
  it('reports no metadata only after a definitive absent response', async () => {
    const s = service();
    vi.mocked(s['blockfrostService'].getDRepMetadata).mockRejectedValue({
      response: { status: 404 },
    });
    await expect(s.getMetadata('drep1test')).resolves.toBeNull();
  });
});

it('returns fallback chain identity without waiting for optional metadata', async () => {
  const s = service();
  vi.mocked(s['blockfrostService'].getDRepInfo).mockResolvedValue({
    drep_id: 'drep1test',
    amount: '12000000',
    active: true,
  });
  vi.mocked(s['blockfrostService'].getDRepMetadata).mockImplementation(
    () => new Promise(() => {}),
  );
  await expect(s.getSingleDrepViaVoterID('drep1test')).resolves.toMatchObject({
    view: 'drep1test',
    voting_power: '12',
    metadata: null,
  });
  expect(s['blockfrostService'].getDRepMetadata).not.toHaveBeenCalled();
});

it('does not call a published but unavailable document absent', async () => {
  const s = service();
  vi.mocked(s['blockfrostService'].getDRepMetadata).mockResolvedValue({
    url: 'https://example.org/details.json',
    json_metadata: null,
  });
  await expect(s.getMetadata('drep1test')).rejects.toMatchObject({
    status: 503,
  });
});
it('preserves an explicitly malformed document as nonretryable', async () => {
  const s = service();
  vi.mocked(s['blockfrostService'].getDRepMetadata).mockRejectedValue({
    response: { status: 422 },
  });
  await expect(s.getMetadata('drep1test')).rejects.toMatchObject({
    status: 422,
  });
});

it.each([false, 0, ''])(
  'preserves malformed stored JSON %j for the client to classify',
  async (json_metadata) => {
    const s = service();
    vi.mocked(s['governanceService'].getSingleDRep).mockResolvedValue({
      metadata: { json_metadata },
    } as never);
    await expect(s.getMetadata('drep1test')).resolves.toBe(json_metadata);
    expect(s['blockfrostService'].getDRepMetadata).not.toHaveBeenCalled();
  },
);
