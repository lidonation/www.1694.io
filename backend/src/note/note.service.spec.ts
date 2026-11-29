import { describe, it, expect, vi } from 'vitest';
import { HttpException, NotFoundException } from '@nestjs/common';
import { NoteService } from './note.service';

describe('single-note read service', () => {
  const setup = () => {
    const repository = {
      resolveReader: vi.fn().mockResolvedValue({
        ownedDrepIds: [],
        delegatedDrepIds: [],
        delegationCheckFailed: false,
      }),
      findReadTarget: vi.fn().mockResolvedValue({
        id: 1,
        drepId: 1,
        visibility: 'everyone',
        author: { drepId: 1, voterId: 'drep-a' },
      }),
      findReadableById: vi.fn().mockResolvedValue(null),
    };
    const reactions = { findByParent: vi.fn() };
    const comments = { getCommentsWithReactionsAndReplies: vi.fn() };
    const chain = { getStakeAddressInfo: vi.fn() };
    const service = new NoteService(
      repository as never,
      null!,
      null!,
      reactions as never,
      comments as never,
      null!,
      chain as never,
    );
    return { repository, reactions, comments, service, chain };
  };
  it('withholds content and child trees if visibility changed after target lookup', async () => {
    const { service, repository, reactions, comments } = setup();
    await expect(service.getSingleNote('1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(repository.findReadableById).toHaveBeenCalledWith(
      1,
      expect.any(Object),
    );
    expect(reactions.findByParent).not.toHaveBeenCalled();
    expect(comments.getCommentsWithReactionsAndReplies).not.toHaveBeenCalled();
  });
  it('does not fetch content or child trees for a denied delegator note', async () => {
    const { service, repository, reactions, comments } = setup();
    repository.findReadTarget.mockResolvedValue({
      id: 1,
      drepId: 1,
      visibility: 'delegators',
      author: { drepId: 1, voterId: 'drep-a' },
    });
    expect(await service.getSingleNote('1')).toEqual({
      status: 'for_delegators',
      author: { drepId: 1, voterId: 'drep-a' },
      delegationCheckFailed: false,
    });
    expect(repository.findReadableById).not.toHaveBeenCalled();
    expect(reactions.findByParent).not.toHaveBeenCalled();
    expect(comments.getCommentsWithReactionsAndReplies).not.toHaveBeenCalled();
  });
  it('reads an unregistered reward account (404) as no delegation, but rethrows outages', async () => {
    const { service, repository, chain } = setup();
    await service.getSingleNote('1', 'stake-owner').catch(() => undefined);
    const lookup = repository.resolveReader.mock.calls[0][1] as () => Promise<
      string | null
    >;
    chain.getStakeAddressInfo.mockRejectedValueOnce(
      new HttpException('Cardano record not found', 404),
    );
    await expect(lookup()).resolves.toBeNull();
    chain.getStakeAddressInfo.mockRejectedValueOnce(
      new HttpException('Cardano provider unavailable', 503),
    );
    await expect(lookup()).rejects.toBeInstanceOf(HttpException);
  });
});
