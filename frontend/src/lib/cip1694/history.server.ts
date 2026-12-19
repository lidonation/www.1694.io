import { urls } from '@/constants/urls';
import { parseHistoryPage } from './history';

export async function loadHistoryPage(page = 1) {
  const base = urls.baseServerUrl.replace(/\/$/, '');
  if (!base) throw new Error('Archive backend is not configured');
  const response = await fetch(`${base}/cip1694/history?page=${page}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Archive backend is unavailable');
  return parseHistoryPage(await response.json(), page);
}
