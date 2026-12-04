import { allTimelineCategories, type TimelineCategory } from './timeline';
export function pulseCategoryUrl(
  url: URL,
  selected: readonly TimelineCategory[],
  position = 'at',
): URL {
  const next = new URL(url);
  if (allTimelineCategories(selected)) next.searchParams.delete('category');
  else next.searchParams.set('category', selected.join(','));
  next.searchParams.delete(position);
  return next;
}
