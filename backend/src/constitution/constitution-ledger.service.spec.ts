import type { HttpService } from '@nestjs/axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConstitutionLedgerService } from './constitution-ledger.service';

const reply = {
  data: {
    jsonrpc: '2.0',
    id: 'constitution',
    result: {
      metadata: {
        url: 'ipfs://document',
        hash: 'b368bdad83c727bbfe86425575233fb914eb76d05d89497f7790cf007fd95f52',
      },
      guardrails: {
        hash: 'fa24fb305126805cf2164c161d852a0e7330cf988f1fe558cf7d4a64',
      },
    },
  },
};

function setup(post: ReturnType<typeof vi.fn>) {
  return new ConstitutionLedgerService({
    axiosRef: { post },
  } as unknown as HttpService);
}

describe('ConstitutionLedgerService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shares one request per network and keeps a ledger answer for 15 seconds', async () => {
    vi.useFakeTimers();
    const post = vi.fn().mockResolvedValue(reply);
    const ledger = setup(post);

    const [first, second] = await Promise.all([
      ledger.read('mainnet'),
      ledger.read('mainnet'),
    ]);
    expect(first).toEqual(second);
    expect(post).toHaveBeenCalledOnce();
    expect(post).toHaveBeenCalledWith(
      'https://api.koios.rest/api/v1/ogmios',
      expect.objectContaining({ method: 'queryLedgerState/constitution' }),
      expect.objectContaining({ timeout: 3000, maxRedirects: 0 }),
    );

    await ledger.read('preview');
    expect(post).toHaveBeenLastCalledWith(
      'https://preview.koios.rest/api/v1/ogmios',
      expect.anything(),
      expect.anything(),
    );

    vi.advanceTimersByTime(14_999);
    await ledger.read('mainnet');
    expect(post).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1);
    await ledger.read('mainnet');
    expect(post).toHaveBeenCalledTimes(3);
  });

  it('returns null on failure and retries after 3 seconds', async () => {
    vi.useFakeTimers();
    const post = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(reply);
    const ledger = setup(post);

    await expect(ledger.read('preview')).resolves.toBeNull();
    vi.advanceTimersByTime(2_999);
    await expect(ledger.read('preview')).resolves.toBeNull();
    expect(post).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1);
    await expect(ledger.read('preview')).resolves.toMatchObject({
      guardrailsScriptHash:
        'fa24fb305126805cf2164c161d852a0e7330cf988f1fe558cf7d4a64',
    });
  });
});
