import { z } from 'zod';

/** The gateway reads `page` as an unsigned 32-bit number and refuses larger ones. */
export const MAX_NUMBERED_PAGE = 0xffff_ffff;

const count = z.number().int().nonnegative();
export const gatewayPagination = z.object({
  page: count,
  limit: count,
  total: count,
  total_pages: count,
});

export function matchesNumberedPage(
  actual: z.infer<typeof gatewayPagination>,
  requested: { page: number; limit: number },
  rowCount: number,
): boolean {
  const { page, limit, total, total_pages } = actual;
  return (
    page === requested.page &&
    limit === requested.limit &&
    total_pages === Math.ceil(total / limit) &&
    rowCount === Math.min(limit, Math.max(0, total - (page - 1) * limit))
  );
}
