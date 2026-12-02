import { PATHS } from '@/constants/paths';
import { readNotesPage } from '@/services/requests/getProfileNotes';

export const GLOBAL_NOTES_RETURN = '__1694GlobalNotesReturn';
export function globalNotesDetailHref(
  path: string,
  page: number,
  network = '',
) {
  const query = new URLSearchParams({
    notesFrom: 'global',
    notesPage: String(page),
  });
  if (network) query.set('network', network);
  return `${path}?${query}`;
}
export function globalNotesReturnHref(search: string, fallback: string) {
  const query = new URLSearchParams(search);
  if (query.get('notesFrom') !== 'global') return fallback;
  const pages = query.getAll('notesPage');
  const page = readNotesPage(pages.length === 1 ? pages[0] : undefined);
  const next = new URLSearchParams();
  if (page > 1) next.set('page', String(page));
  const network = query.get('network');
  if (network) next.set('network', network);
  return `${PATHS.notes}${next.size ? `?${next}` : ''}`;
}

const positionKey = '1694.globalNotesReturn';
function listAddress() {
  const query = new URLSearchParams(window.location.search);
  query.sort();
  return `${window.location.pathname}?${query}`;
}
export function rememberGlobalNotesPosition(position: {
  id: number;
  top: number;
}) {
  window.history.replaceState(
    { ...window.history.state, [GLOBAL_NOTES_RETURN]: position },
    '',
  );
  try {
    sessionStorage.setItem(
      positionKey,
      JSON.stringify({ ...position, address: listAddress() }),
    );
  } catch {}
}
export function readGlobalNotesPosition(): { id: number; top: number } | null {
  let position = window.history.state?.[GLOBAL_NOTES_RETURN];
  if (!position) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(positionKey) || 'null');
      if (saved?.address === listAddress()) position = saved;
    } catch {}
  }
  return position &&
    Number.isSafeInteger(position.id) &&
    position.id > 0 &&
    Number.isFinite(position.top) &&
    position.top >= 0
    ? position
    : null;
}
