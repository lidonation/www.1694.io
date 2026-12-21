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
      reactions as never,
      comments as never,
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

describe('owner-only rationale copy reads', () => {
  const setup = (ownedDrepIds: number[]) => {
    const repository = {
      resolveReader: vi.fn().mockResolvedValue({
        ownedDrepIds,
        delegatedDrepIds: [1],
        delegationCheckFailed: false,
      }),
      getProfileNotes: vi.fn().mockResolvedValue({ notes: [] }),
      findReadTarget: vi
        .fn()
        .mockResolvedValue({ id: 1, drepId: 1, visibility: 'everyone' }),
      findReadableById: vi
        .fn()
        .mockResolvedValue({ id: 1, content: 'Full text' }),
    };
    const service = new NoteService(
      repository as never,
      { findByParent: vi.fn() } as never,
      { getCommentsWithReactionsAndReplies: vi.fn() } as never,
      null!,
    );
    return { repository, service };
  };
  it.each([[[]], [[2]]])(
    'refuses list and full-text copy for a non-owner session (%j)',
    async (...[ids]) => {
      const { service, repository } = setup(ids);
      await expect(
        service.getProfileNotes(1, { ownerOnly: 'true' }, 'other'),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.getSingleNote('1', 'other', true),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.getProfileNotes).not.toHaveBeenCalled();
      expect(repository.findReadableById).not.toHaveBeenCalled();
    },
  );
  it('lets the owner copy with the normal visibility predicate and no writes', async () => {
    const { service, repository } = setup([1]);
    await expect(
      service.getProfileNotes(1, { ownerOnly: 'true' }, 'owner'),
    ).resolves.toMatchObject({ notes: [] });
    await expect(
      service.getSingleNote('1', 'owner', true),
    ).resolves.toMatchObject({ content: 'Full text' });
    expect(repository.getProfileNotes).toHaveBeenCalledTimes(1);
  });
});

describe('global list reader scope', () => {
  it('is stable for reordered permission sets and changes on account, ownership, delegation or failed verification', async () => {
    const reader = {
      ownedDrepIds: [2, 1],
      delegatedDrepIds: [3],
      delegationCheckFailed: false,
    };
    const repository = {
      resolveReader: vi.fn().mockResolvedValue(reader),
      getNotesWithVisibility: vi.fn().mockResolvedValue({ notes: [] }),
    };
    const service = new NoteService(repository as never, null!, null!, null!);
    const first = await service.getAllNotes('account-a');
    expect(first.readerScope).toMatch(/^[a-f0-9]{64}$/);
    reader.ownedDrepIds.reverse();
    expect((await service.getAllNotes('account-a')).readerScope).toBe(
      first.readerScope,
    );
    expect((await service.getAllNotes('account-b')).readerScope).not.toBe(
      first.readerScope,
    );
    reader.delegatedDrepIds = [];
    expect((await service.getAllNotes('account-a')).readerScope).not.toBe(
      first.readerScope,
    );
    reader.delegatedDrepIds = [3];
    reader.ownedDrepIds = [];
    expect((await service.getAllNotes('account-a')).readerScope).not.toBe(
      first.readerScope,
    );
    reader.ownedDrepIds = [1, 2];
    reader.delegationCheckFailed = true;
    expect((await service.getAllNotes('account-a')).readerScope).not.toBe(
      first.readerScope,
    );
  });
});

describe('global list author names', () => {
  const author = (voterId: string | null) => ({
    drepId: 1,
    voterId,
    displayName: voterId ?? '1',
    imageUrl: null,
  });
  const setup = (read: (id: string, resource: string) => Promise<unknown>) => {
    const repository = {
      resolveReader: vi.fn().mockResolvedValue({
        ownedDrepIds: [],
        delegatedDrepIds: [],
        delegationCheckFailed: false,
      }),
      getNotesWithVisibility: vi.fn().mockResolvedValue({
        notes: [{ author: author(DREP) }, { author: author(null) }],
      }),
    };
    const chain = { readGatewayDrepProfile: vi.fn(read) };
    return new NoteService(repository as never, null!, null!, chain as never);
  };
  const DREP = 'drep1y24exvddjfweyrwga7duag35hcgztlgw5jy27j35rkt6ygcq9605l';

  it('names and pictures authors from their on-chain metadata', async () => {
    const service = setup((_id, resource) =>
      Promise.resolve(
        resource === 'detail'
          ? {
              drep_id: DREP,
              hex: '22ab9331ad925d920dc8ef9bcea234be1025fd0ea488af4a341d97a223',
              amount: '0',
              active: true,
              retired: false,
              has_script: false,
            }
          : {
              drep_id: DREP,
              url: 'https://example.test/m.jsonld',
              hash: 'a'.repeat(64),
              json_metadata: {
                body: {
                  givenName: 'Ada',
                  image: { contentUrl: 'https://example.test/a.png' },
                },
              },
            },
      ),
    );
    const { notes } = await service.getAllNotes();
    expect(notes[0].author).toMatchObject({
      displayName: 'Ada',
      imageUrl: 'https://example.test/a.png',
    });
    expect(notes[1].author).toMatchObject({ displayName: '1' });
  });

  it('keeps the credential as the name when the gateway cannot answer', async () => {
    const service = setup(() => Promise.reject(new Error('offline')));
    const { notes } = await service.getAllNotes();
    expect(notes[0].author).toMatchObject({
      displayName: DREP,
      imageUrl: null,
    });
  });
});

describe('new-note notification audience', () => {
  it('keeps only signers whose live delegation names the DRep in any encoding', async () => {
    const DREP = 'drep1y24exvddjfweyrwga7duag35hcgztlgw5jy27j35rkt6ygcq9605l';
    const LEGACY = 'drep14wfnrtvjtkfqmj80n082yd97zqjl6r4y3zh55dqaj73zxypxf7z';
    const repository = {
      write: vi.fn().mockResolvedValue({ id: 1, attachments: [], uploads: [] }),
    };
    const chain = {
      getStakeAddressInfo: vi.fn((key: string) =>
        key === 'down'
          ? Promise.reject(new Error('offline'))
          : Promise.resolve({
              drep_id: { a: LEGACY, b: DREP, c: null, d: 'drep1other' }[key],
            }),
      ),
    };
    const service = new NoteService(
      repository as never,
      null!,
      null!,
      chain as never,
    );
    await service.registerNote({} as never, {} as never);
    const delegatorsOf = repository.write.mock.calls[0][3] as (
      drepId: string,
      keys: string[],
    ) => Promise<string[]>;
    expect(await delegatorsOf(DREP, ['a', 'b', 'c', 'd', 'down'])).toEqual([
      'a',
      'b',
    ]);
  });
});

describe('note OG image queue (#800)', () => {
  const stored = {
    id: 8,
    tag: null,
    attachments: [],
    uploads: [],
    version: 2,
  };
  const setup = (write = vi.fn().mockResolvedValue(stored)) => {
    const repository = {
      write,
      deleteOwnedNote: vi.fn().mockResolvedValue({ deleted: true }),
    };
    const og = { changed: vi.fn().mockResolvedValue(true) };
    const service = new NoteService(
      repository as never,
      null!,
      null!,
      null!,
      og as never,
    );
    return { service, og, repository };
  };
  const session = { id: 1, stakeKey: 'stake1' } as never;

  it('holds a public note a minute; a narrowed or deleted note goes at once', async () => {
    const write = vi
      .fn()
      .mockResolvedValueOnce({ ...stored, visibility: 'everyone' })
      .mockResolvedValueOnce({ ...stored, visibility: 'myself' });
    const { service, og } = setup(write);
    await service.registerNote({ title: 'T' } as never, session);
    await service.updateNoteInfo(
      '8',
      { visibility: 'myself' } as never,
      session,
    );
    await service.deleteNote(8, session);
    expect(og.changed.mock.calls).toEqual([
      ['note', '8', 60_000],
      ['note', '8', 0],
      ['note', '8', 0],
    ]);
  });

  it('queues nothing when the write fails', async () => {
    const { service, og } = setup(vi.fn().mockRejectedValue(new Error('409')));
    await expect(
      service.updateNoteInfo('8', {} as never, session),
    ).rejects.toThrow('409');
    expect(og.changed).not.toHaveBeenCalled();
  });

  it('still writes when no queue is wired', async () => {
    const service = new NoteService(
      { write: vi.fn().mockResolvedValue(stored) } as never,
      null!,
      null!,
      null!,
    );
    await expect(
      service.registerNote({} as never, session),
    ).resolves.toMatchObject({ noteAdded: 8 });
  });
});
