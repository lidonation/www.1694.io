import { PayloadTooLargeException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { createNoteSchema, updateNoteSchema } from '../dto/createNoteDto';
import { NoteWritePipe } from './note-write.pipe';
const valid = {
  title: 'A note',
  content: 'Long enough content',
  visibility: 'myself',
  idempotencyKey: 'retry-key-123',
};
describe('note write boundary', () => {
  it('strips forged identity and keeps only canonical tags', () => {
    expect(
      createNoteSchema.parse({
        ...valid,
        drep: 'other',
        author: 9,
        stake_addr: 'other',
        note_tag: ['ignored'],
        tag: ['  One   tag ', 'one tag'],
      }),
    ).toEqual({ ...valid, tag: ['One tag'] });
  });
  it.each([
    { title: 'aa' },
    { title: 'x'.repeat(256) },
    { content: 'too short' },
    { visibility: 'public' },
    { tag: [1] },
    { tag: ['a,b'] },
    { links: [{ text: 'site', url: 'http://example.org' }] },
    { idempotencyKey: '' },
  ])('refuses invalid fields %j', (patch) => {
    expect(createNoteSchema.safeParse({ ...valid, ...patch }).success).toBe(
      false,
    );
  });
  it('uses 413 for the technical ceiling, accepts the boundary', () => {
    const pipe = new NoteWritePipe(createNoteSchema);
    expect(
      pipe.transform({ ...valid, content: 'a'.repeat(50000) }),
    ).toMatchObject({ content: 'a'.repeat(50000) });
    try {
      pipe.transform({ ...valid, content: 'a'.repeat(50001) });
      throw new Error('accepted');
    } catch (error) {
      if (!(error instanceof PayloadTooLargeException)) throw error;
      expect(error.getStatus()).toBe(413);
      expect(error.getResponse()).toMatchObject({
        issues: [
          {
            path: 'content',
            message: expect.any(String) as string,
            code: expect.any(String) as string,
            location: 'body',
          },
        ],
      });
    }
  });
  it('requires a loaded version, not client identity, for partial updates', () => {
    expect(updateNoteSchema.safeParse({ title: 'Changed' }).success).toBe(
      false,
    );
    expect(
      updateNoteSchema.parse({ title: 'Changed', version: 1, drep: 'other' }),
    ).toEqual({ title: 'Changed', version: 1 });
  });
});
