import assert from 'node:assert/strict';
/** CI archive implementation of the standalone global-notes fixture contract. */
export function createGlobalNotesFixture(requests = []) {
  const id = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
  let mode = 'public';
  let active = false;
  const notes = Array.from({ length: 10 }, (_, index) => ({
    id: 30 - index,
    title: index === 0 ? 'Public governance note' : `Public note ${30 - index}`,
    excerpt:
      index === 0
        ? 'A public excerpt for readers without a wallet.'
        : `${'Long content '.repeat(30)}${'x'.repeat(150)}`,
    createdAt: '2026-10-03T00:00:00.000Z',
    publishedAt: '2026-10-03T00:00:00.000Z',
    updatedAt: '2026-10-03T00:00:00.000Z',
    editedAt: null,
    sharing: 'everyone',
    tags: index === 0 ? [] : ['governance'.repeat(12), 'Budget'],
    fileCount: index === 0 ? 0 : 1,
    linkCount: 0,
    reactions: { like: 1, thumbsup: 2, thumbsdown: 0, rocket: 0 },
    responseCount: index,
    author: {
      drepId: 7,
      voterId: id,
      displayName:
        ['Ada Lovelace', ''][index] ??
        'A very long author name that wraps rather than overflowing the card',
      imageUrl: null,
    },
    viewerReactions: [],
  }));
  function data(page = 1) {
    if (mode === 'empty')
      return {
        notes: [],
        total: 0,
        page,
        pageSize: 10,
        totalPages: 0,
        hasMore: false,
        nextCursor: null,
        delegationCheckFailed: false,
        readerScope: 'a'.repeat(64),
      };
    const unsafe = mode === 'unsafe';
    const summaries = unsafe
      ? notes.map((note, index) =>
          index === 0
            ? { ...note, title: 'RESTRICTED_TITLE_SENTINEL', sharing: 'myself' }
            : note,
        )
      : notes.map((note) => ({
          ...note,
          id: note.id - (page - 1) * 10,
          title:
            page === 1 ? note.title : `Older note ${note.id - (page - 1) * 10}`,
        }));
    return {
      notes: summaries,
      total: unsafe ? 9876543 : 20,
      page,
      pageSize: 10,
      totalPages: unsafe ? 987655 : 2,
      hasMore: page < 2,
      nextCursor: page < 2 ? '21' : null,
      delegationCheckFailed: false,
      readerScope: 'a'.repeat(64),
    };
  }
  const setHeaders = (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Content-Type', 'application/json');
  };
  return (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (!url.pathname.startsWith('/api/')) url.pathname = '/api' + url.pathname;
    if (url.pathname === '/api/__global-notes-fixture') {
      setHeaders(req, res);
      mode = url.searchParams.get('mode') || 'public';
      active = mode !== 'off';
      return res.end('{}');
    }
    if (url.pathname === '/api/__note-delete-reset') active = false;
    if (
      !['/api/notes/all', '/api/notes/drep/7'].includes(url.pathname) &&
      !/\/notes\/\d+\/single$/.test(url.pathname)
    )
      return false;
    if (!active) return false;
    setHeaders(req, res);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      return res.end();
    }
    requests.push({
      path: url.pathname,
      query: url.search,
      cookie: req.headers.cookie,
    });
    if (url.pathname === '/api/notes/all') {
      const page = Number(url.searchParams.get('page'));
      assert.ok([1, 2].includes(page));
      if (mode === 'error') {
        res.statusCode = 503;
        return res.end('{}');
      }
      return res.end(JSON.stringify(data(page)));
    }
    if (url.pathname === '/api/notes/drep/7')
      return res.end(
        JSON.stringify({
          notes,
          total: 20,
          filteredTotal: 20,
          nextCursor: '21',
          reader: 'anonymous',
          numbers: null,
        }),
      );
    // The API names the author of a delegators-only note, never its content.
    if (url.pathname === '/api/notes/99/single')
      return res.end(
        JSON.stringify({
          status: 'for_delegators',
          author: { drepId: 7, voterId: id },
          delegationCheckFailed: false,
        }),
      );
    if (/\/notes\/\d+\/single$/.test(url.pathname))
      return res.end(
        JSON.stringify({
          id: Number(url.pathname.split('/').at(-2)),
          author: { drepId: 7, voterId: id },
          title: 'Public governance note',
          content: 'Full readable note body.',
          // Written privately, shared two days later, then edited.
          createdAt: notes[0].createdAt,
          publishedAt: '2026-10-05T00:00:00.000Z',
          editedAt: '2026-10-06T00:00:00.000Z',
          visibility: 'everyone',
          language: 'en',
          tag: ['Treasury', 'Budget'],
          links: [],
          uploads: [],
        }),
      );
    return false;
  };
}
