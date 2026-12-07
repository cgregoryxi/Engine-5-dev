
/* Engine 5: Playful Patrol 1.0.0. Bump VERSION for every deployed content update. */
const VERSION='1.0.0-bundled';
const PREFIX='engine5-playful-patrol:'+new URL(self.registration.scope).pathname+':';
const CACHE=PREFIX+VERSION;
const configURL=new URL('./offline-manifest.json',self.registration.scope).href;
const indexURL=new URL('./index.html',self.registration.scope).href;
async function readConfig(cache){const response=await cache.match(configURL);if(!response)throw Error('Offline manifest missing');return response.json()}
async function checkCache(){const cache=await caches.open(CACHE),config=await readConfig(cache),missing=[];for(const item of config.files){const url=new URL(item,self.registration.scope).href;if(!await cache.match(url))missing.push(url)}return {version:VERSION,ready:missing.length===0,total:config.files.length,missing,mode:config.mode};}
async function populateCache(){
 const response=await fetch(configURL,{cache:'reload'});if(!response.ok)throw Error('Offline manifest fetch failed');const config=await response.clone().json();if(config.version!==VERSION)throw Error('App/SW version mismatch');
 const cache=await caches.open(CACHE);await cache.put(configURL,response);
 for(const item of config.files){const url=new URL(item,self.registration.scope).href;const response=await fetch(new Request(url,{mode:'cors',credentials:'omit',cache:'reload'}));if(!response.ok||response.type==='opaque')throw Error('Offline asset unavailable: '+url);await cache.put(url,response)}
 const status=await checkCache();if(!status.ready)throw Error('Incomplete offline files');
 /* Deliberately do not skipWaiting on updates: the player chooses when to reload. */
}
self.addEventListener('install',event=>event.waitUntil(populateCache()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('message',event=>{
 if(event.data?.type==='SKIP_WAITING'){self.skipWaiting();return}
 if(event.data?.type==='REPAIR_CACHE'){event.waitUntil((async()=>{let result;try{await populateCache();result=await checkCache()}catch(e){result={ready:false,error:e.message,version:VERSION}}event.ports?.[0]?.postMessage(result)})());return}
 if(event.data?.type==='CACHE_STATUS')event.waitUntil((async()=>{let result;try{result=await checkCache()}catch(e){result={ready:false,error:e.message,version:VERSION}}event.ports?.[0]?.postMessage(result)})());
});
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url),sameOrigin=url.origin===self.location.origin;
 if(sameOrigin&&url.pathname.endsWith('/sw.js'))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE),hit=await cache.match(event.request);if(hit)return hit;
  if(event.request.mode==='navigate'&&sameOrigin){const index=await cache.match(indexURL);if(index)return index}
  try{return await fetch(event.request)}catch(e){return new Response('Offline file unavailable. Reconnect and use Settings > Display > Check offline files again.',{status:503,headers:{'Content-Type':'text/plain'}})}
 })());
});
