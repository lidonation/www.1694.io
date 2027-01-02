/**
 * The review area's addresses (spec 18 section 3). Kept free of imports so
 * the request proxy (`i18n/bareRoutes.ts`) and the screens share one list.
 */

/** The queues with a screen, in the column's order (spec 18 section 4). */
export const reviewQueues = [
  'claims',
  'disputes',
  'changes',
  'plutus',
  'ties',
  'treasury',
  'kinds',
] as const;
export type ReviewQueue = (typeof reviewQueues)[number];
/** Every first segment under /review: the queues, then the look-up. */
export const reviewSections = [...reviewQueues, 'entities'] as const;
export type ReviewSection = (typeof reviewSections)[number];
/** Sections with a page per item. */
export const reviewItemSections = [
  'claims',
  'disputes',
  'changes',
  'plutus',
  'ties',
  'treasury',
  'kinds',
  'entities',
] as const satisfies readonly ReviewSection[];

export const isReviewSection = (value: string): value is ReviewSection =>
  (reviewSections as readonly string[]).includes(value);
export const hasReviewItems = (section: string) =>
  (reviewItemSections as readonly string[]).includes(section);

/** `/review`, `/review/<section>` or `/review/<section>/<item>`, before the locale. */
export function reviewPath(section?: ReviewSection, item?: string) {
  if (!section) return '/review';
  return item
    ? `/review/${section}/${encodeURIComponent(item)}`
    : `/review/${section}`;
}

export function reviewEntityMergePath(slug: string, other?: string) {
  const path = `${reviewPath('entities', slug)}/merge`;
  return other ? `${path}?${new URLSearchParams({ with: other })}` : path;
}
