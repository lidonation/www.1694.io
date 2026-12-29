// One worker for the whole site: web push notifications (#769), the offline page,
// static files kept for use without a connection, and updates (#895).
// `/api/push-worker` fills in the two marks below when it serves this file.
const VERSION = '__WORKER_VERSION__';
const OFFLINE_PAGE = '__OFFLINE_PAGE__';

const CACHE_PREFIX = '1694-static-';
const FILES = CACHE_PREFIX + VERSION;
const MAX_FILES = 200;

// A new version waits until the person agrees to it, or closes every tab.
// Not inside `waitUntil`: Chrome then more often delays the change by a minute.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'activate') self.skipWaiting();
});

self.addEventListener('activate', (event) => event.waitUntil(takeOver()));

async function takeOver() {
  const names = await caches.keys().catch(() => []);
  await Promise.allSettled([
    ...names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== FILES)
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
    return (await event.preloadResponse) ?? (await fetch(event.request));
  } catch {
    return new Response(OFFLINE_PAGE, {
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
    return response;
  } catch (failure) {
    const kept = await caches
      .match(request, { cacheName: FILES, ignoreVary: true })
      .catch(() => undefined);
    if (kept) return kept;
    throw failure;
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
