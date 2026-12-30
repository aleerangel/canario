/* global self, caches, fetch, URL, Response */
/*
 * Service Worker do Canário 1.0 (ADR-005 / ADR-006)
 * - Cache-First / Stale-While-Revalidate para App Shell e assets estáticos
 * - Handlers de Web Push ('push' e 'notificationclick')
 */

const SHELL_CACHE = 'canario-app-shell-v1';
const STATIC_CACHE = 'canario-static-v2';
const SHELL_URLS = ['/', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_URLS).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isStaticAssetRequest(url) {
  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.ico') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname === '/manifest.webmanifest'
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // Dados da API são gerenciados exclusivamente pela camada IndexedDB da aplicação (ADR-005)
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/', copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cachedShell = await caches.match('/');
          if (cachedShell) {
            return cachedShell;
          }
          return new Response(
            '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Canário Offline</title></head><body><p>Sem conexão no momento. Reabra o aplicativo quando estiver online.</p></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          );
        }),
    );
    return;
  }

  if (isStaticAssetRequest(url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response.ok) {
              cache.put(request, response.clone()).catch(() => undefined);
            }
            return response;
          })
          .catch(() => undefined);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }

        const fresh = await networkPromise;
        return fresh ?? new Response('', { status: 504 });
      }),
    );
  }
});

function sanitizeTargetRoute(rawRoute) {
  if (typeof rawRoute !== 'string' || !rawRoute.startsWith('/') || rawRoute.startsWith('//')) {
    return '/notificacoes';
  }
  return rawRoute;
}

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Canário',
    body: 'Você tem um novo alerta financeiro.',
    targetRoute: '/notificacoes',
    tag: 'canario-alert',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : payload.title,
          body: typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body : payload.body,
          targetRoute: sanitizeTargetRoute(parsed.targetRoute),
          tag: typeof parsed.tag === 'string' && parsed.tag.trim() ? parsed.tag : payload.tag,
        };
      }
    } catch {
      const text = event.data.text();
      if (text) {
        payload.body = text;
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      tag: payload.tag,
      data: { targetRoute: payload.targetRoute },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetRoute = sanitizeTargetRoute(event.notification?.data?.targetRoute);
  const targetUrl = new URL(targetRoute, self.location.origin).toString();

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            if ('navigate' in client) {
              return client.navigate(targetUrl).then(() => client.focus());
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
