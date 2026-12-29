const version='clarity-static-dev'
const assets=['/','/icon192.png','/icon512.png','/manifest.webmanifest',/*ASSETS*/]
self.addEventListener('install',event=>event.waitUntil(caches.open(version).then(c=>c.addAll(assets))))
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('clarity-static-')&&k!==version).map(k=>caches.delete(k))))))
self.addEventListener('fetch',event=>{
const r=event.request,u=new URL(r.url)
if(r.method!=='GET'||u.origin!==self.location.origin||r.headers.has('authorization')||u.search)return
if(r.mode==='navigate'&&!u.pathname.startsWith('/api/'))event.respondWith(fetch(r).catch(()=>caches.match('/')))
else if(assets.includes(u.pathname))event.respondWith(caches.match(r).then(response=>response||fetch(r)))
})
