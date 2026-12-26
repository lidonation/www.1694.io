import { z } from 'zod';

export const HISTORY_SOURCE =
  'https://github.com/cardano-foundation/CIPs/pull/380';
export const HISTORY_ID = 'history-of-the-conversation';
export const HISTORY_PAGE_SIZE = 20;
export const HISTORY_TOTAL = 753;
const commentSchema = z.object({
  id: z.string(),
  kind: z.enum(['conversation', 'review']),
  author: z.string(),
  createdAt: z.iso.datetime(),
  body: z.string(),
  url: z.url().refine((url) => url.startsWith(HISTORY_SOURCE + '#')),
  review: z
    .object({
      path: z.string(),
      line: z.number().nullable(),
      originalLine: z.number().nullable(),
    })
    .optional(),
});
const pageSchema = z.object({
  page: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  pageSize: z.literal(HISTORY_PAGE_SIZE),
  total: z.literal(HISTORY_TOTAL),
  comments: z.array(commentSchema).max(HISTORY_PAGE_SIZE),
});
export type HistoryComment = z.infer<typeof commentSchema>;
export type HistoryPage = z.infer<typeof pageSchema>;

/** The GitHub account the page names, or null when it has been deleted. */
export function historyAuthor({ author }: HistoryComment) {
  if (author === '[deleted]') return null;
  return {
    name: author,
    url: `https://github.com/${encodeURIComponent(author)}`,
  };
}

export function parseHistoryPage(value: unknown, page: number): HistoryPage {
  const result = pageSchema.parse(value);
  const expected = Math.max(
    0,
    Math.min(HISTORY_PAGE_SIZE, HISTORY_TOTAL - (page - 1) * HISTORY_PAGE_SIZE),
  );
  if (
    result.page !== page ||
    result.comments.length !== expected ||
    new Set(result.comments.map((c) => c.id)).size !== result.comments.length
  )
    throw new Error('Invalid archive page');
  return result;
}
