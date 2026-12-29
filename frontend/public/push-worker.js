// One worker for the whole site: web push notifications (#769), the offline page,
// static files kept for use without a connection, and updates (#895), visited
// public pages (#897) and chosen ones (#898).
// `/api/push-worker` fills in the three marks below when it serves this file.
const VERSION = '__WORKER_VERSION__';
const OFFLINE_PAGE = '__OFFLINE_PAGE__';
// The pages that may be saved and their ages: `workerRules()` in
// `src/lib/offline/rules.ts`.
const RULES = '__OFFLINE_RULES__';

const CACHE_PREFIX = '1694-static-';
const FILES = CACHE_PREFIX + VERSION;
const MAX_FILES = 200;

// Saved pages with the files each needs. Separate, so the limit above never
// takes a file away from a saved page.
const PAGES_PREFIX = '1694-pages-';
const PAGES = PAGES_PREFIX + VERSION;
/** The header of a saved page that says when and how it was saved. */
const COPY = 'X-1694-Copy';
/** A page opened again this soon is not fetched again. */
const FRESH_MS = 60_000;
/** Pages kept for an item reach its list only at the end; none takes longer. */
const KEEPING_MS = 60 * 60_000;

// A new version waits until the person agrees to it, or closes every tab.
// Not inside `waitUntil`: Chrome then more often delays the change by a minute.
self.addEventListener('message', (event) => {
  const { type, url, files } = event.data ?? {};
  if (type === 'activate') self.skipWaiting();
  // A page tells when it has loaded: requests alone cannot tell a visit from a
  // prefetch, or a page from an error that arrived as `200`.
  else if (type === 'visited')
    event.waitUntil(inTurn(() => save(url, files ?? [])));
  else if (type === 'tidy') event.waitUntil(inTurn(tidy));
  // A person chose to keep this page and waits for the outcome (#898).
  else if (type === 'keep')
    event.waitUntil(answer(event, () => save(url, files ?? [], true)));
});

/** Runs `task` in turn and tells the page how it ended. */
const answer = ({ ports: [port] }, task) =>
  inTurn(async () => {
    try {
      port.postMessage(await task());
    } catch ({ name }) {
      port.postMessage({
        state: name === 'QuotaExceededError' ? 'full' : 'failed',
      });
    }
  });

/** One at a time, so tidying never takes a file a page is being saved with. */
let work = Promise.resolve();
const inTurn = (task) => (work = work.then(task).catch(() => {}));

self.addEventListener('activate', (event) => event.waitUntil(takeOver()));

async function takeOver() {
  const names = await caches.keys().catch(() => []);
  await Promise.allSettled([
    ...names
      .filter(
        (name) =>
          (name.startsWith(CACHE_PREFIX) && name !== FILES) ||
          (name.startsWith(PAGES_PREFIX) && name !== PAGES),
      )
      .map((name) => caches.delete(name)),
    // Page requests start at once instead of waiting for this worker to start.
    self.registration.navigationPreload?.enable(),
  ]);
  await self.clients.claim();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.mode === 'navigate') event.respondWith(answerPage(event));
  else if (isStaticFile(request.url)) event.respondWith(answerFile(event));
});

/** Any answer from the server stands, whatever its status. */
async function answerPage(event) {
  try {
    const response =
      (await event.preloadResponse) ?? (await fetch(event.request));
    if (isGone(response))
      event.waitUntil(inTurn(() => forget(event.request.url)));
    return response;
  } catch {
    const saved = await savedAnswer(event.request.url).catch(() => null);
    if (saved) return saved;
    const chosen = await chosenPages().catch(() => new Set());
    // Someone who kept pages for this moment gets the way to them.
    const page = chosen.size
      ? OFFLINE_PAGE.replace('id="saved" hidden', 'id="saved"')
      : OFFLINE_PAGE;
    return new Response(page, {
      status: 503,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }
}

function isStaticFile(url) {
  const { origin, pathname } = new URL(url);
  return (
    origin === self.location.origin &&
    (/^\/(_next\/static|icons)\//.test(pathname) || pathname === '/favicon.ico')
  );
}

/**
 * The network first: the container fills public settings into build files when
 * it starts, so a file can change without changing its name.
 */
async function answerFile(event) {
  const { request } = event;
  try {
    const response = await fetch(request);
    if (mayKeep(response))
      event.waitUntil(keep(request, response.clone()).catch(() => {}));
    // A saved page still open after a release needs files the site has dropped.
    if (response.status === 404)
      return (await keptFile(request, [PAGES])) ?? response;
    return response;
  } catch (failure) {
    const kept = await keptFile(request, [FILES, PAGES]);
    if (kept) return kept;
    throw failure;
  }
}

async function keptFile(request, names) {
  for (const cacheName of names) {
    const kept = await caches
      .match(request, { cacheName, ignoreVary: true })
      .catch(() => undefined);
    if (kept) return kept;
  }
}

function mayKeep(response) {
  return (
    response.status === 200 &&
    !response.redirected &&
    !/private|no-store/i.test(response.headers.get('Cache-Control') ?? '')
  );
}

async function keep(request, response) {
  const files = await caches.open(FILES);
  const [kept, before] = await Promise.all([
    files.match(request, { ignoreVary: true }),
    files.keys(),
  ]);
  const tag = response.headers.get('ETag');
  if (tag && kept?.headers.get('ETag') === tag) {
    // Never awaited: it settles only once the page has dropped its copy too,
    // and a worker with unfinished work cannot be replaced.
    response.body?.cancel().catch(() => {});
    if (before.length <= MAX_FILES / 2) return;
    // The files every page shares were kept first. As the limit comes near, a
    // file in use moves to the end, so it is not the first one removed.
    await files.put(request, kept);
  } else {
    await files.put(request, response);
  }
  const requests = await files.keys();
  await Promise.all(
    requests
      .slice(0, Math.max(0, requests.length - MAX_FILES))
      .map((oldest) => files.delete(oldest)),
  );
}

/** The listed page at an address, under the one address it is saved as. */
function listedPage(address) {
  const url = new URL(address, self.location.origin);
  if (url.origin !== self.location.origin) return null;
  const rule = RULES.pages.find(({ path }) =>
    new RegExp(path).test(url.pathname),
  );
  if (!rule) return null;
  const names = [...url.searchParams.keys()];
  if (
    names.some((name) => !rule.query.includes(name)) ||
    new Set(names).size !== names.length
  )
    return null;
  url.searchParams.sort();
  return { url: url.origin + url.pathname + url.search, kind: rule.kind };
}

/** One value the tabs keep in IndexedDB; `src/lib/offline/store.ts` owns it. */
function readState(key) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('1694-offline', 1);
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore('state');
      opening.result.createObjectStore('answers', { keyPath: 'hash' });
    };
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const read = db.transaction('state').objectStore('state').get(key);
      read.onsuccess = () => resolve(read.result);
      read.onerror = () => reject(read.error);
      db.close();
    };
  });
}
/** Raised by a sign-out or an account change. Copies from before it are void. */
const wipeNumber = async () => (await readState('wipe')) ?? 0;
/** The addresses a person chose to keep. `store.ts` writes the list (#898). */
const chosenPages = async () =>
  new Set(
    ((await readState('chosen')) ?? []).flatMap(({ pages, list }) => [
      ...pages,
      list,
    ]),
  );

const copyOf = (response) => {
  try {
    return JSON.parse(response.headers.get(COPY));
  } catch {
    return null;
  }
};
const inHtml = (html, name) =>
  html.match(new RegExp(`<[^>]*\\sdata-offline-${name}="([^"]*)"`))?.[1];

/**
 * Saves a page and every file it needs, or nothing at all. The page is asked
 * for again without cookies, so nothing personal can be in it. `chosen`: always
 * read anew, and tidied only once the page has listed all it keeps.
 */
async function save(address, files, chosen = false) {
  const failed = { state: 'failed' };
  const page = listedPage(address);
  if (!page) return failed;
  const wipe = await wipeNumber();
  const pages = await caches.open(PAGES);
  const before = await pages.match(page.url);
  const earlier = before && copyOf(before);
  if (
    !chosen &&
    earlier?.wipe === wipe &&
    Math.abs(Date.now() - earlier.at) < FRESH_MS
  )
    return;
  const response = await fetch(page.url, {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    headers: { Accept: 'text/html' },
    // The pages after it wait for their turn.
    signal: AbortSignal.timeout(30_000),
  });
  const at = Date.now();
  if (isGone(response)) {
    await pages.delete(page.url);
    return failed;
  }
  if (response.status !== 200) return failed;
  const html = await response.text();
  // Its main content was found, and it belongs to the release of this worker.
  if (inHtml(html, 'copy') === undefined || !html.trimEnd().endsWith('</html>'))
    return failed;
  if (!isThisRelease(html)) return { state: 'release' };
  const needed = new Set(
    [...filesIn(html), ...files]
      .map((file) => new URL(file, self.location.origin).href)
      .filter(isStaticFile),
  );
  await Promise.all([...needed].map((file) => holdFile(pages, file)));

  const headers = new Headers(response.headers);
  for (const name of ['Content-Encoding', 'Content-Length', 'Set-Cookie'])
    headers.delete(name);
  headers.set(
    COPY,
    JSON.stringify({
      at,
      wipe,
      kind: inHtml(html, 'copy') === 'final' ? 'text' : page.kind,
      deadline: Date.parse(inHtml(html, 'deadline')) || null,
      hides: html.includes('data-offline-text'),
      files: [...needed],
      keeping: chosen,
    }),
  );
  if ((await wipeNumber()) !== wipe) return failed;
  // Replaces the earlier copy, which stays when there is no room for this one.
  await pages.put(page.url, new Response(html, { headers }));
  if ((await wipeNumber()) !== wipe) {
    await pages.delete(page.url);
    return failed;
  }
  if (!chosen) await tidy();
  return { state: 'saved', missing: inHtml(html, 'missing') !== undefined };
}

const isGone = ({ status }) => status === 404 || status === 410;

/** Deletes the copy of a page the site no longer has. */
async function forget(address) {
  const pages = await caches.open(PAGES);
  const page = listedPage(address);
  if (page) await pages.delete(page.url);
  // Links to a DRep open another tab, which says nothing certain about Profile.
  const profile = standInFor(address);
  if (profile && (await pages.match(profile.url))) await save(profile.url, []);
}

/**
 * Every page names its release (`publicEnv.ts`). Its other settings are not
 * compared: a page made at build time leaves out some that others carry.
 */
function isThisRelease(html) {
  const [, settings] = html.match(/__1694_PUBLIC_ENV__=(\{.*?\});/) ?? [];
  const page = JSON.parse(settings ?? '{}');
  return ['releaseVersion', 'buildNumber'].every(
    (name) => page[name] === RULES.release[name],
  );
}

/** The build files a page names in its tags and in its data. */
function filesIn(html) {
  return [
    ...html.matchAll(/static\/(?:chunks|css|media)\/[^"'\\\s<>?]+\.\w+/g),
  ].map(([file]) => `/_next/${file}`);
}

async function holdFile(pages, file) {
  if (await pages.match(file)) return;
  const response =
    (await keptFile(new Request(file), [FILES])) ?? (await fetch(file));
  if (!mayKeep(response)) throw new Error(`Cannot keep ${file}`);
  await pages.put(file, response);
}

/** Older than an age, or from the future: the device clock was changed. */
const isOlderThan = (at, age, now) => at > now || now - at >= age;

/** Deletes copies that are void, expired or past the limit, then lone files. */
async function tidy() {
  const wipe = await wipeNumber();
  const now = Date.now();
  const pages = await caches.open(PAGES);
  const requests = await pages.keys();
  const copies = [];
  for (const request of requests) {
    if (isStaticFile(request.url)) continue;
    const copy = copyOf(await pages.match(request));
    if (
      !copy ||
      copy.wipe !== wipe ||
      now - copy.at >= agesOf(copy.kind).remove
    )
      await pages.delete(request);
    else copies.push({ request, copy });
  }
  copies.sort((a, b) => b.copy.at - a.copy.at);
  // Pages a person chose are kept beside the limit for visited ones, also while
  // the rest of their item is still being saved.
  const chosen = await chosenPages();
  const isChosen = ({ request, copy }) =>
    chosen.has(request.url) || (copy.keeping && now - copy.at < KEEPING_MS);
  const visited = copies.filter((copy) => !isChosen(copy));
  await Promise.all(
    visited.slice(RULES.limit).map(({ request }) => pages.delete(request)),
  );
  const needed = new Set(
    [...copies.filter(isChosen), ...visited.slice(0, RULES.limit)].flatMap(
      ({ copy }) => copy.files,
    ),
  );
  await Promise.all(
    requests
      .filter(({ url }) => isStaticFile(url) && !needed.has(url))
      .map((request) => pages.delete(request)),
  );
}

const agesOf = (kind) => RULES.ages[kind === 'figures' ? 'text' : kind];

/** The page that stands in for a DRep's tab. */
function standInFor(address) {
  const { pathname } = new URL(address);
  const profile = pathname.match(new RegExp(RULES.standIn))?.[1];
  return profile ? listedPage(profile) : null;
}

/** The saved page for an address, or the page that stands in for a DRep's tab. */
async function savedAnswer(address) {
  const page = listedPage(address);
  const saved = page && (await savedPage(page));
  if (saved) return saved;
  const standIn = standInFor(address);
  if (standIn && (await savedPage(standIn)))
    return Response.redirect(standIn.url, 302);
  const list = /^\/[a-z]{2}\/saved$/;
  if (list.test(new URL(address).pathname))
    // The list names the same items in every language, but is kept in theirs.
    for (const url of await chosenPages())
      if (list.test(new URL(url).pathname) && (await savedPage({ url })))
        return Response.redirect(url, 302);
  return null;
}

/**
 * A saved page that may be opened now. What the page must know before it
 * paints goes on its root element: when it was saved, and whether its figures
 * are too old to show. `offline.css` hides them.
 */
async function savedPage({ url }) {
  const response = await caches.match(url, { cacheName: PAGES });
  const copy = response && copyOf(response);
  if (!copy || copy.wipe !== (await wipeNumber())) return null;
  const now = Date.now();
  if (now - copy.at >= agesOf(copy.kind).remove) return null;
  const old =
    copy.kind === 'figures' &&
    (isOlderThan(copy.at, RULES.ages.live.hide, now) ||
      (copy.deadline !== null && copy.deadline <= now));
  // Without marked text there is no telling figures from the rest.
  if (old && !copy.hides) return null;
  const html = (await response.text()).replace(
    '<html',
    `<html data-saved-at="${copy.at}" data-saved-kind="${copy.kind}"${copy.deadline ? ` data-saved-deadline="${copy.deadline}"` : ''}${old ? ' data-saved-old=""' : ''}`,
  );
  const headers = new Headers(response.headers);
  headers.delete(COPY);
  headers.set('Cache-Control', 'no-store');
  return new Response(html, { headers });
}

self.addEventListener('push', (event) => {
  let notice = {};
  try {
    notice = event.data.json();
  } catch {
    // Browsers revoke a site that receives a push without showing anything.
  }
  event.waitUntil(
    self.registration.showNotification(notice.title || '1694', {
      body: notice.body,
      icon: '/icons/1694-192.png',
      data: { url: notice.url },
    }),
  );
});

/** The page a notice links to, or the home page for anything outside this site. */
function pageOf(url) {
  const { origin } = self.location;
  try {
    const page = new URL(url ?? '/', origin);
    if (page.origin === origin) return page.href;
  } catch {
    // Not an address.
  }
  return `${origin}/`;
}

/** The place an address names in any language: tabs carry a language prefix, notices none. */
function placeOf(url) {
  const { pathname, search, hash } = new URL(url);
  const path = pathname.replace(/^\/[a-z]{2}(?=\/|$)/, '') || '/';
  return path + search + hash;
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const page = pageOf(event.notification.data?.url);
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((tabs) => {
        const open = tabs.find((tab) => placeOf(tab.url) === placeOf(page));
        return open ? open.focus() : self.clients.openWindow(page);
      }),
  );
});
