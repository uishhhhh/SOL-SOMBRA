// Una versión coherente por sesión. No tocar otras aplicaciones del mismo origen.
const NAME='sol-sombra-2.0.1', OLD=['terraza-app-v3','terraza-tiles-v2'];
const PAGE='./terraza-sol-sombra.html';
const CORE=['./','./index.html',PAGE,'./manifest.json','./vendor/leaflet.js','./vendor/leaflet.css',
  ...['app.js','compute.js','engine.js','geometry.js','map.js','providers.js','search.js','solar.js','storage.js','worker.js','style.css'].map(n=>'./src/'+n)];
const resources=new Set(CORE.map(p=>new URL(p,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(NAME).then(c=>c.addAll(CORE.map(p=>new Request(p,{cache:'reload'}))))));
self.addEventListener('message',e=>{if(e.data==='ACTIVATE')self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(OLD.includes(k)||(k.startsWith('sol-sombra-')&&k!==NAME))await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET'||!r.url.startsWith(self.registration.scope))return;
  const url=new URL(r.url);url.search='';url.hash='';
  if(resources.has(url.href)){
    e.respondWith(caches.open(NAME).then(async c=>await c.match(url.href)||fetch(r)));
  }else if(r.url.startsWith(self.registration.scope+'datos/')){
    e.respondWith((async()=>{
      const c=await caches.open(NAME),hit=await c.match(r);
      if(hit)return hit;
      const response=await fetch(r);
      if(response.ok)try{await c.put(r,response.clone())}catch{}
      return response;
    })());
  }
});
