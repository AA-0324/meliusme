// MeliusMe Web Push messaging worker.
// This worker only displays messages and opens the app. It never caches the app shell.

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }

  const title = typeof payload.title === 'string' && payload.title.trim()
    ? payload.title
    : 'MeliusMe Reminder';
  const body = typeof payload.body === 'string' ? payload.body : 'Open MeliusMe to check in.';
  const url = typeof payload.url === 'string' ? payload.url : '/';
  const tag = typeof payload.tag === 'string' && payload.tag
    ? payload.tag
    : `meliusme-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag,
    data: { url },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const requestedUrl = event.notification.data?.url || '/';
  const target = new URL(requestedUrl, self.location.origin);
  if (target.origin !== self.location.origin) {
    target.href = new URL('/', self.location.origin).href;
  }

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) {
      await existing.navigate(target.href);
      return existing.focus();
    }
    return self.clients.openWindow(target.href);
  })());
});
