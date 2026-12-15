// Cache public release files only. Never store API responses, invites or campaign data.
const scope = self.registration.scope;
const prefix = 'guild:' + scope + ':';
const cacheName = prefix + version;
self.addEventListener('install', e => e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files.map(f=>new URL(f,scope).href)))));
self.addEventListener('message', e=>{if(e.data === 'apply') self.skipWaiting()});
self.addEventListener('activate', e=>e.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith(prefix) && key!==cacheName) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e=>{
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(scope)) return;
  const path = req.url.slice(scope.length).split('?')[0] || 'index.html';
  if(!files.includes(path) && !/^portraits\/[a-f0-9]+\.png$/.test(path) && !/^motion\/(back\/)?(shiny\/)?\d+(-[a-z0-9]+)*\.gif$/.test(path) && path!=='dexinfo.json') return;
  e.respondWith((async()=>{
    const cache = await caches.open(cacheName);
    const key = new URL(path, scope).href;
    const match = await cache.match(key);
    if(match) return match.redirected && req.mode==='navigate' ? new Response(match.body,{headers:match.headers,status:match.status}) : match;
    const response = await fetch(key);
    if(response.ok) await cache.put(key,response.clone()).catch(()=>{});
    return response;
  })());
});
