/* Momentum mobile m0.22: la pagina e i dati restano sul telefono e si aprono anche senza rete (scritto da prepara_pages_mobile.py) */
const C="momentum-m0.22",F=["./", "index.html", "dati/base.js", "dati/nuvola_grande.js", "dati_m/varianti.js", "dati_m/nuvole/sp_eur_10_pac.js", "dati_m/nuvole/sp_eur_10_pic.js", "dati_m/nuvole/sp_eur_20_pac.js", "dati_m/nuvole/sp_eur_20_pic.js", "dati_m/nuvole/sp_usd_20_pac.js", "dati_m/nuvole/sp_usd_20_pic.js", "dati_m/nuvole/w_eur_10_pac.js", "dati_m/nuvole/w_eur_10_pic.js", "dati_m/nuvole/w_eur_20_pac.js", "dati_m/nuvole/w_eur_20_pic.js", "dati_m/nuvole/w_usd_10_pac.js", "dati_m/nuvole/w_usd_10_pic.js", "dati_m/nuvole/w_usd_20_pac.js", "dati_m/nuvole/w_usd_20_pic.js"];
self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(u=>new Request(u,{cache:"reload"})))));});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith("momentum-")&&n!==C).map(n=>caches.delete(n)))).then(()=>self.clients.claim()));});
self.addEventListener("fetch",e=>{const r=e.request;if(r.method!=="GET")return;const u=new URL(r.url);
  if(u.origin!==location.origin||u.pathname.endsWith("versione.json"))return;
  e.respondWith(caches.match(r,{ignoreSearch:true}).then(x=>x||(r.mode==="navigate"?caches.match("index.html"):null)).then(x=>x||fetch(r)));});
