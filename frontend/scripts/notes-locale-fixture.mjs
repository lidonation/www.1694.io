import { notesPage } from '../src/tests/fixtures/profileNotes.ts';

// Only the locale spec opts in; SSR gets public data, never the owner payload.
export function createNotesLocaleFixture() {
  let enabled = false;
  return (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'POST' && url.pathname === '/__notes-locale-fixture') {
      const values = url.searchParams.getAll('enabled');
      if (values.length !== 1 || !['true', 'false'].includes(values[0])) {
        res.writeHead(400).end();
        return true;
      }
      enabled = values[0] === 'true';
      res.writeHead(204).end();
      return true;
    }
    if (!enabled || req.method !== 'GET' || url.pathname !== '/notes/drep/7')
      return false;
    const page = notesPage(12, 10, '2', 12);
    page.notes[0].title = 'Maoni ya DRep 日本語';
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(page));
    return true;
  };
}
