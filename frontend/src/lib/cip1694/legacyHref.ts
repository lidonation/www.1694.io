import { cipSections } from './sections';
import { headerDestinations as routes } from '@/components/layout/header.types';

const legacyIds = new Set<string>(cipSections.map(({ id }) => id));

export function legacyCipHref(hash: string, search = ''): string | null {
  let id: string;
  try {
    id = decodeURIComponent(hash.slice(1));
  } catch {
    return null;
  }
  return legacyIds.has(id) ? `${routes.cip1694}${search}#${id}` : null;
}
