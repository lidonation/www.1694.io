import { loadHistoryPage } from '@/lib/cip1694/history.server';

export async function GET(request: Request) {
  const values = new URL(request.url).searchParams.getAll('page');
  const raw = values.length ? values[0] : '1';
  const page = Number(raw);
  if (
    values.length > 1 ||
    !/^[1-9]\d*$/.test(raw) ||
    !Number.isSafeInteger(page)
  )
    return Response.json({ error: 'Invalid page' }, { status: 400 });
  try {
    return Response.json(await loadHistoryPage(page));
  } catch {
    return Response.json({ error: 'Archive unavailable' }, { status: 502 });
  }
}
