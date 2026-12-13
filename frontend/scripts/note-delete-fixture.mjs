/** CI archive implementation of the standalone delete-note fixture contract. */
export function createNoteDeleteFixture(id) {
  let active = false;
  let deleted = false;
  let failures = 0;
  let deletes = 0;
  const reactions = { like: 1, thumbsup: 2, thumbsdown: 0, rocket: 3 };
  const cards = [7, 6, 5].map((id) => ({
    id,
    title: id === 7 ? 'Treasury' : `Note ${id}`,
    excerpt: 'A governance note.',
    sharing: { 7: 'everyone', 6: 'delegators', 5: 'myself' }[id],
    createdAt: '2026-11-20T00:00:00.000Z',
    editedAt: null,
    tags: [],
    fileCount: 0,
    linkCount: 0,
    reactions,
    responseCount: id === 7 ? 8 : 0,
  }));
  const setHeaders = (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Content-Type', 'application/json');
  };
  return (req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    if (pathname.endsWith('/__global-notes-fixture')) active = false;
    if (
      ![
        '/__note-delete-reset',
        '/__note-delete-state',
        '/notes/drep/7',
        '/notes/7',
        '/notes/7/single',
        '/comments/7/note',
        '/reactions/7/note',
      ].some((route) => pathname.endsWith(route))
    )
      return false;
    if (req.method === 'POST' && pathname.endsWith('/__note-delete-reset')) {
      setHeaders(req, res);
      active = true;
      deleted = false;
      deletes = 0;
      failures = Number(searchParams.get('failures') || 0);
      return res.end('{}');
    }
    if (!active) return false;
    setHeaders(req, res);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      return res.end();
    }
    if (pathname.endsWith('/__note-delete-state'))
      return res.end(JSON.stringify({ deleted, deletes }));
    if (pathname.endsWith('/notes/drep/7')) {
      const owner = req.headers['x-note-delete-reader'] === 'owner';
      const available = cards.filter(
        (n) => !(deleted && n.id === 7) && (owner || n.sharing === 'everyone'),
      );
      const total = available.length;
      const sharing = searchParams.getAll('sharing');
      const notes =
        owner && sharing.length
          ? available.filter((n) => sharing.includes(n.sharing))
          : available;
      return res.end(
        JSON.stringify({
          notes,
          total,
          filteredTotal: notes.length,
          nextCursor: null,
          reader: owner ? 'owner' : 'anonymous',
          sharingCounts: owner
            ? { everyone: Number(!deleted), delegators: 1, myself: 1 }
            : null,
          numbers: {
            total,
            months: ['06', '07', '08', '09', '10', '11'].map((m) => ({
              month: `2026-${m}`,
              count: m === '11' ? total : 0,
            })),
            reactions,
            reactionCount: deleted ? 12 : 18,
            responseCount: deleted ? 0 : 8,
            notesWithResponses: deleted ? 0 : 1,
            averageResponses: deleted ? 0 : 8 / 3,
            tags: [],
          },
        }),
      );
    }
    if (pathname.endsWith('/notes/7') && req.method === 'DELETE') {
      deletes++;
      if (failures-- > 0) {
        res.statusCode = 503;
        return res.end('{}');
      }
      deleted = true;
      res.statusCode = 204;
      return res.end();
    }
    if (pathname.endsWith('/notes/7/single') && !deleted)
      return res.end(
        JSON.stringify({
          id: 7,
          author: { drepId: 7, voterId: id },
          title: 'Treasury',
          content: 'A governance note with responses.',
          createdAt: '2026-11-20T00:00:00.000Z',
          editedAt: null,
          visibility: 'everyone',
          tag: [],
          links: [],
          uploads: [],
          version: 3,
          publishedAt: '2026-11-20T00:00:00.000Z',
          comments: Array.from({ length: 8 }, (_, id) => ({
            id: id + 1,
            comments: [],
          })),
        }),
      );
    if (pathname.endsWith('/comments/7/note'))
      return res.end(
        JSON.stringify({
          comments: [],
          total: deleted ? 0 : 8,
          nextOffset: null,
        }),
      );
    if (pathname.endsWith('/reactions/7/note')) return res.end('[]');
    res.statusCode = pathname.endsWith('/auth/session') ? 401 : 404;
    return res.end('{}');
  };
}
