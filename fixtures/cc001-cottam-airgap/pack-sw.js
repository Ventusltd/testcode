// Scope only this TestCode field pack; never cache live GridAtlas or imagery.
const VERSION=__VERSION__;
const key=new URL('index.html',self.registration.scope).href;
const name='gridatlas-cottam-field-'+VERSION;
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('message',e=>{
 if(e.data!=='install-pack'||!e.ports[0])return;
 e.waitUntil((async()=>{
  const port=e.ports[0];
  try{
   const response=await fetch(key,{cache:'no-store'});
   if(!response.ok||response.url!==key)throw Error('unexpected pack response');
   const bytes=await response.clone().arrayBuffer();
   const hex=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
   if(hex!==VERSION||bytes.byteLength>100000)throw Error('pack digest or size mismatch');
   await (await caches.open(name)).put(key,response);
   port.postMessage({ok:true,bytes:bytes.byteLength});
  }catch{port.postMessage({ok:false});}
 })());
});
self.addEventListener('fetch',e=>{
 if(e.request.mode!=='navigate'||e.request.method!=='GET')return;
 const url=new URL(e.request.url);
 if(url.href!==key&&url.href!==self.registration.scope)return;
 e.respondWith((async()=>{
  const cache=await caches.open(name);
  const saved=await cache.match(key);
  if(!saved)return fetch(e.request);
  const headers=new Headers(saved.headers);
  headers.set('X-GridAtlas-Field-Cache',VERSION);
  return new Response(saved.body,{status:saved.status,headers});
 })());
});
