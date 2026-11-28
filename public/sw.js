// quran.in.th used to host the audio player as a PWA (now at listen.quran.in.th).
// Returning visitors still have its service worker, which would keep serving the old
// cached app here. This replacement clears those caches, unregisters itself and reloads
// open tabs so they get the new home page.
self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(keys.map((key) => caches.delete(key)))
      await self.registration.unregister()
      const clients = await self.clients.matchAll({ type: 'window' })
      for (const client of clients) client.navigate(client.url)
    })(),
  )
})
