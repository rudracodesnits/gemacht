import { readdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const assets = [
  '/',
  '/index.html',
  '/capture.js',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/192.png',
  '/512.png',
  '/mask.png',
  ...readdirSync('dist/assets').map((x) => '/assets/' + x),
];
const hash = createHash('sha256');
for (const file of assets.slice(1)) hash.update(readFileSync('dist' + file));
const version = 'gemacht-' + hash.digest('hex').slice(0, 16);
writeFileSync(
  'dist/sw.js',
  `
const version=${JSON.stringify(version)},assets=${JSON.stringify(assets)}
self.addEventListener('install',event=>event.waitUntil(caches.open(version).then(cache=>cache.addAll(assets))))
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('gemacht-')&&k!==version).map(k=>caches.delete(k)))).then(()=>clients.claim())))
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url)
 if(event.request.method!=='GET'||url.origin!==location.origin||url.search||!assets.includes(url.pathname))return
 event.respondWith(caches.open(version).then(cache=>cache.match(url.pathname,{ignoreVary:true})).then(hit=>hit||fetch(event.request)))
})
`,
);
