// Keep the app shell available. Trip balances and transfer slips require a live connection.
const prefix='trip-pocket:'+self.registration.scope+':';
const cacheName=prefix+'techno31-management-delete-2';
const shell=['./','./index.html','./style.css','./config.js','./ledger.js','./app.js','./manage.js','./bill-math.js','./bills.html','./manifest.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png','./trip-case.png','./trip-bill.png'];
const allowed=new Set(shell.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const u=new URL(e.request.url);u.hash='';
 if(e.request.mode==='navigate')u.search='';
 if(!allowed.has(u.href))return;
 e.respondWith(fetch(e.request).catch(async()=>await (await caches.open(cacheName)).match(u.href)||Response.error()));
});
