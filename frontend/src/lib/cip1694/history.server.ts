import { parseHistoryPage } from './history';

export async function loadHistoryPage(page = 1) {
  const base = process.env.NEXT_PUBLIC_BASE_URL_API?.replace(/\/$/, '');
  if (!base) throw new Error('Archive backend is not configured');
  const response = await fetch(`${base}/cip1694/history?page=${page}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Archive backend is unavailable');
  return parseHistoryPage(await response.json(), page);
}
