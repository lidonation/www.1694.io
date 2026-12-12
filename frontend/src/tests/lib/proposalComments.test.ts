import { expect, test } from 'vitest';
import {
  commentThreads,
  proposalCommentsSchema,
  type ProposalComment,
} from '@/lib/proposalComments';
const comment = (
  id: string,
  parent: string | null = null,
): ProposalComment => ({
  id,
  attributes: {
    comment_text: id,
    comment_parent_id: parent,
    createdAt: `2026-12-${id.padStart(2, '0')}T00:00:00Z`,
  },
});
test('sorts roots/replies newest first and folds reply-to-reply to its root', () => {
  const threads = commentThreads([
    comment('1'),
    comment('2', '1'),
    comment('3', '2'),
    comment('4'),
  ]);
  expect(threads.map((t) => t.comment.id)).toEqual(['4', '1']);
  expect(threads[1].replies.map((r) => r.id)).toEqual(['3', '2']);
});
test('keeps orphans visible, deduplicates ids, and terminates cyclic parents', () => {
  const result = commentThreads([
    comment('1', '9'),
    comment('2', '3'),
    comment('3', '2'),
    comment('1', '9'),
  ]);
  expect(
    result.flatMap((t) => [t.comment.id, ...t.replies.map((r) => r.id)]),
  ).toHaveLength(3);
  expect(
    new Set(
      result.flatMap((t) => [t.comment.id, ...t.replies.map((r) => r.id)]),
    ).size,
  ).toBe(3);
});
test('rejects malformed read data and normalizes numeric ids without trusting HTML', () => {
  expect(
    proposalCommentsSchema.safeParse({ data: [{ id: 'bad' }] }).success,
  ).toBe(false);
  expect(
    proposalCommentsSchema.parse({ data: [{ ...comment('1'), id: 1 }] }).data[0]
      .id,
  ).toBe('1');
});
