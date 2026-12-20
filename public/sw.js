const CACHE_NAME = 'alwan-kanary-shell-v9'
const APP_SHELL = ['/', '/index.html', '/favicon.svg', '/manifest.webmanifest', '/admin.webmanifest', '/icons/admin-icon.svg', '/icons/admin-192.png', '/icons/admin-512.png', '/icons/icon-192.svg', '/icons/icon-512.svg']

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME)
    await cache.addAll(APP_SHELL)
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((key) => key.startsWith('alwan-kanary-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key)))
    await self.clients.claim()
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    await Promise.all(clients.map((client) => client.postMessage({ type: 'APP_UPDATED', cache: CACHE_NAME })))
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/rest/') || url.pathname.startsWith('/auth/') || url.pathname.startsWith('/storage/')) return

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request, { cache: 'no-store' }).then((response) => {
      if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', response.clone()))
      return response
    }).catch(async () => (await caches.match('/index.html')) || (await caches.match('/'))))
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    // Vite asset filenames are content-hashed: cached files are immutable and safe to reuse.
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME)
      const cached = await cache.match(request)
      if (cached) return cached
      const response = await fetch(request)
      if (response.ok) await cache.put(request, response.clone())
      return response
    })().catch(async () => (await caches.match(request)) || Response.error()))
  }
})

self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data?.text() || '' } }
  const title = data.title || 'تنبيه توظيف جديد – شركة ألوان الكناري'
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || 'وصل طلب توظيف جديد. يرجى مراجعة لوحة الموارد البشرية.',
    icon: '/icons/icon-192.svg',
    badge: '/icons/icon-192.svg',
    tag: data.tag || 'alwan-applicant',
    data: { url: data.url || '/admin' },
    requireInteraction: true
  }))
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/admin', self.location.origin).href
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    const existing = clients.find((client) => client.url.startsWith(self.location.origin))
    if (existing) return existing.navigate(target).then(() => existing.focus())
    return self.clients.openWindow(target)
  }))
})
