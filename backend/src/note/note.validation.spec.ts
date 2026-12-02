import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from 'vitest';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { NoteController } from './note.controller';
import { NoteService } from './note.service';
import { VoterService } from 'src/voter/voter.service';
import {
  createValidationTestApp,
  expectValidationError,
} from '../../test/helpers/validation-test-app';

describe('NoteController request validation', () => {
  let app: INestApplication;
  const noteService = {
    getAllNotes: vi.fn(async () => []),
    getSingleNote: vi.fn(async () => ({})),
    registerNote: vi.fn(async () => ({ noteAdded: 1 })),
    updateNoteInfo: vi.fn(async () => ({})),
    deleteNote: vi.fn(() => Promise.resolve()),
  };
  const voterService = {
    getAdaHolderCurrentDelegation: vi.fn(async () => ({ drep_id: 'd' })),
  };
  const http = () => request(app.getHttpServer());

  // What NewNoteForm / UpdateNoteForm send.
  const note = {
    title: 'Why I voted yes',
    tag: ['treasury'],
    content: '<p>Because</p>',
    visibility: 'everyone',
    idempotencyKey: 'request-key-123',
  };

  beforeAll(async () => {
    app = await createValidationTestApp(NoteController, [
      { provide: NoteService, useValue: noteService },
      { provide: VoterService, useValue: voterService },
    ]);
  });
  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());

  describe('GET /notes/all', () => {
    it('ignores forged identities in bracket keys', async () => {
      await http()
        .get(
          '/notes/all?stakeKeys%5BstakeKey%5D=owner&stakeKeys%5BstakeKeyBech32%5D=stake1u&currentNoteCursor=12',
        )
        .expect(200);
      expect(voterService.getAdaHolderCurrentDelegation).not.toHaveBeenCalled();
      expect(noteService.getAllNotes).toHaveBeenCalledWith(undefined, {
        currentNoteCursor: 12,
      });
    });
    it('works with no query at all', async () => {
      await http().get('/notes/all').expect(200);
      expect(noteService.getAllNotes).toHaveBeenCalledWith(undefined, {});
    });

    it.each(['0', '-1', '1.5', 'abc', '2147483648', '1e2', ''])(
      'rejects invalid page %s',
      async (page) => {
        await http().get('/notes/all').query({ page }).expect(400);
        expect(noteService.getAllNotes).not.toHaveBeenCalled();
      },
    );
    it('validates numbered pages and rejects mixed or repeated paging', async () => {
      await http().get('/notes/all?page=3&stakeKey=owner').expect(200);
      expect(noteService.getAllNotes).toHaveBeenCalledWith(undefined, {
        page: 3,
      });
      await http().get('/notes/all?page=1&page=2').expect(400);
      await http().get('/notes/all?page=2&currentNoteCursor=1').expect(400);
    });
    it('rejects a non-numeric cursor', async () => {
      const res = await http()
        .get('/notes/all')
        .query({ currentNoteCursor: 'abc' })
        .expect(400);
      expectValidationError(res.body, 'query', 'currentNoteCursor');
    });
  });

  it('GET /notes/:id/single validates the id', async () => {
    await http().get('/notes/5/single').expect(200);
    expect(noteService.getSingleNote).toHaveBeenCalledWith(
      '5',
      undefined,
      false,
    );
    const res = await http().get('/notes/abc/single').expect(400);
    expectValidationError(res.body, 'param', 'id');
  });

  it('validates owner-only copy mode rather than coercing arbitrary strings', async () => {
    await http().get('/notes/5/single?ownerOnly=true').expect(200);
    expect(noteService.getSingleNote).toHaveBeenCalledWith(
      '5',
      undefined,
      true,
    );
    await http().get('/notes/5/single?ownerOnly=garbage').expect(400);
    await http()
      .get('/notes/5/single?ownerOnly=true&ownerOnly=false')
      .expect(400);
  });

  describe('DELETE /notes/:id', () => {
    it('passes one validated id and only the session identity', async () => {
      await http().delete('/notes/5').send({ author: 999 }).expect(204);
      expect(noteService.deleteNote).toHaveBeenCalledWith(5, undefined);
    });
    it.each(['abc', '0', '-1', '1,2', '2147483648'])(
      'rejects invalid id %s before invoking deletion',
      async (id) => {
        const response = await http().delete(`/notes/${id}`).expect(400);
        expectValidationError(response.body, 'param', 'id');
        expect(noteService.deleteNote).not.toHaveBeenCalled();
      },
    );
  });

  describe('POST /notes/new', () => {
    it('accepts the frontend payload and strips unknown keys', async () => {
      await http()
        .post('/notes/new')
        .send({ ...note, id: 3, author: 9 })
        .expect(201);
      expect(noteService.registerNote).toHaveBeenCalledWith(note, undefined);
    });

    it('accepts a note without tags', async () => {
      const { tag, ...untagged } = note;
      expect(tag).toBeDefined();
      await http().post('/notes/new').send(untagged).expect(201);
    });

    it.each([
      ['title', { ...note, title: '   ' }],
      ['content', { ...note, content: '' }],
      ['visibility', { ...note, visibility: 'public' }],
      ['tag', { ...note, tag: 'treasury' }],
      ['idempotencyKey', { ...note, idempotencyKey: undefined }],
    ])('rejects a bad %s', async (path, body) => {
      const res = await http().post('/notes/new').send(body).expect(400);
      expectValidationError(res.body, 'body', path);
      expect(noteService.registerNote).not.toHaveBeenCalled();
    });
  });

  describe('POST /notes/:id/update', () => {
    it('accepts the frontend payload', async () => {
      const { idempotencyKey, ...fields } = note;
      expect(idempotencyKey).toBeDefined();
      await http()
        .post('/notes/4/update')
        .send({ ...fields, version: 1 })
        .expect(201);
      expect(noteService.updateNoteInfo).toHaveBeenCalledWith(
        '4',
        { ...fields, version: 1 },
        undefined,
      );
    });

    it('rejects a bad id or body', async () => {
      const bad = await http()
        .post('/notes/0/update')
        .send({ version: 1 })
        .expect(400);
      expectValidationError(bad.body, 'param', 'id');
      const res = await http()
        .post('/notes/4/update')
        .send({ ...note, version: undefined })
        .expect(400);
      expectValidationError(res.body, 'body', 'version');
      expect(noteService.updateNoteInfo).not.toHaveBeenCalled();
    });
  });
});
