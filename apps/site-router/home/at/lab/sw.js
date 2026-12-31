// 옛 KarmoLab 의 서비스 워커를 치움. 안 두면 다녀간 브라우저에는 저장해 둔 옛 화면이 계속 나옴
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) await caches.delete(key);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
})()));
