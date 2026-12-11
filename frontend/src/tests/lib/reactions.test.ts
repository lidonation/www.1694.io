import { test, expect } from 'vitest';
import { summarizeReactions } from '@/lib/reactions';

test('counts each reaction type and marks the current voter’s own reactions', () => {
  const { mine, counts } = summarizeReactions(
    [
      { type: 'like', voter: 'me' },
      { type: 'like', voter: 'you' },
      { type: 'rocket', voter: 'you' },
      { type: 'thumbsdown', voter: 'me' },
    ],
    'me',
  );
  expect(counts).toEqual({ like: 2, thumbsup: 0, thumbsdown: 1, rocket: 1 });
  expect(mine).toEqual({ like: true, thumbsdown: true });
});

test('treats missing reactions as all zero', () => {
  expect(summarizeReactions(undefined, 'me')).toEqual({
    mine: {},
    counts: { like: 0, thumbsup: 0, thumbsdown: 0, rocket: 0 },
  });
});

test('reads bounded count rows and viewer flags without inventing voter identities', () => {
  expect(
    summarizeReactions(
      [
        { type: 'like', count: 200000, mine: true },
        { type: 'rocket', count: 2, mine: false },
      ],
      'me',
    ),
  ).toEqual({
    counts: { like: 200000, thumbsup: 0, thumbsdown: 0, rocket: 2 },
    mine: { like: true },
  });
});
