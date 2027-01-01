
const CACHE = 'volleyball-tracker-v5';
const FILES = [
 './',
 './index.html',
 './manifest.webmanifest',
 './icon.svg'
];

self.addEventListener('install', event => {
 event.waitUntil(
  caches.open(CACHE)
   .then(cache => cache.addAll(FILES))
   .then(() => self.skipWaiting())
 );
});

self.addEventListener('activate', event => {
 event.waitUntil(
  caches.keys().then(keys =>
   Promise.all(
    keys.filter(key =>
     key.startsWith('volleyball-tracker-') &&
     key !== CACHE
    ).map(key => caches.delete(key))
   )
  ).then(() => self.clients.claim())
 );
});

self.addEventListener('fetch', event => {
 if(event.request.method !== 'GET') return;
 const url=new URL(event.request.url);
 if(url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;

 event.respondWith(
  fetch(event.request).then(async response => {
   if(response.ok){
    const copy = response.clone();
    // Cache update is best-effort; do not turn a good network response into an error.
    try {const cache=await caches.open(CACHE);await cache.put(event.request,copy);}catch(e){}
   }
   return response;
  }).catch(async () => {
   const cache=await caches.open(CACHE);
   const cached = await cache.match(event.request);
   if(cached) return cached;
   if(event.request.mode === 'navigate'){
    return cache.match('./index.html');
   }
   return Response.error();
  })
 );
});
