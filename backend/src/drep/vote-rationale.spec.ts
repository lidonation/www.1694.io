import { describe, expect, it, vi } from 'vitest';
import { blake2bHex } from 'blakejs';
import { fetchVoteRationale } from './vote-rationale';
import type { MetadataFetcher } from './metadata-fetcher';
import { NotFoundException } from '@nestjs/common';
import { DrepService } from './drep.service';
const body = Buffer.from('{"body":{"comment":"Published vote rationale"}}');
const hash = blake2bHex(body, undefined, 32);
describe('on-chain vote rationale content', () => {
  it('uses the bounded DNS-pinned fetcher and returns only hash-verified JSON', async () => {
    const fetch = vi.fn().mockResolvedValue(body);
    expect(
      await fetchVoteRationale(
        { fetch } as unknown as MetadataFetcher,
        'https://public.test/vote',
        hash,
      ),
    ).toEqual({ body: { comment: 'Published vote rationale' } });
    expect(fetch).toHaveBeenCalledWith('https://public.test/vote');
  });
  it('rejects hash mismatch, invalid JSON and blocked/failing sources without fallback', async () => {
    for (const [fetch, expectedHash] of [
      [vi.fn().mockResolvedValue(body), '00'.repeat(32)],
      [
        vi.fn().mockResolvedValue(Buffer.from('bad JSON')),
        blake2bHex(Buffer.from('bad JSON'), undefined, 32),
      ],
      [vi.fn().mockRejectedValue(new Error('blocked private IP')), hash],
    ] as const) {
      await expect(
        fetchVoteRationale(
          { fetch } as unknown as MetadataFetcher,
          'https://source.test',
          expectedHash,
        ),
      ).rejects.toThrow('Vote rationale unavailable');
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });
});

describe('vote rationale endpoint scope', () => {
  const anchorUrl = 'https://public.test/cached-vote';
  it('serves repeat requests for the same verified anchor from memory', async () => {
    const fetch = vi.fn().mockResolvedValue(body);
    const fetcher = { fetch } as unknown as MetadataFetcher;
    await fetchVoteRationale(fetcher, anchorUrl, hash);
    await fetchVoteRationale(fetcher, anchorUrl, hash.toUpperCase());
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('refuses to fetch an anchor no stored DRep vote carries', async () => {
    const fetch = vi.fn().mockResolvedValue(body);
    const hasVoteAnchor = vi.fn().mockResolvedValue(false);
    const service = {
      drepRepository: { hasVoteAnchor },
      metadataFetcher: { fetch },
    } as unknown as DrepService;
    await expect(
      DrepService.prototype.getVoteRationale.call(
        service,
        'https://internal.test/probe',
        hash,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(hasVoteAnchor).toHaveBeenCalledWith(
      'https://internal.test/probe',
      hash,
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
