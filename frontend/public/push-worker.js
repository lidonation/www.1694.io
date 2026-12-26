// Shows web push notifications (#769). It handles no page requests and caches nothing.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) =>
  event.waitUntil(self.clients.claim()),
);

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
