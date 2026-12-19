/* Momentum mobile m0.92: la pagina e i dati restano sul telefono e si aprono anche senza rete (scritto da prepara_pages_mobile_v4.py).
   L'installazione scarica i file uno alla volta, a pezzi, e dice alle pagine aperte quanto ha scaricato (mm-agg, p da 0 a 1);
   la pagina si scarica una volta e si salva come index.html e come ./ */
const C="momentum-m0.92",F=["./", "index.html", "dati/base.js", "dati/nuvola_grande.js", "dati_m/varianti.js", "dati_m/nuvole/sp_eur_10_pac.js", "dati_m/nuvole/sp_eur_10_pic.js", "dati_m/nuvole/sp_eur_20_pac.js", "dati_m/nuvole/sp_eur_20_pic.js", "dati_m/nuvole/sp_usd_20_pac.js", "dati_m/nuvole/sp_usd_20_pic.js", "dati_m/nuvole/w_eur_10_pac.js", "dati_m/nuvole/w_eur_10_pic.js", "dati_m/nuvole/w_eur_20_pac.js", "dati_m/nuvole/w_eur_20_pic.js", "dati_m/nuvole/w_usd_10_pac.js", "dati_m/nuvole/w_usd_10_pic.js", "dati_m/nuvole/w_usd_20_pac.js", "dati_m/nuvole/w_usd_20_pic.js"],N=10329259;
const avvisa=p=>self.clients.matchAll({includeUncontrolled:true,type:"window"}).then(cl=>cl.forEach(x=>x.postMessage({tipo:"mm-agg",p})));
self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil((async()=>{const c=await caches.open(C);let fatto=0,ultimo=0;
  for(const u of F){if(u==="./")continue;
    const r=await fetch(new Request(u,{cache:"reload"}));if(!r.ok)throw new Error(u+" "+r.status);
    const tipo=r.headers.get("Content-Type")||"",pezzi=[];
    if(r.body&&r.body.getReader){const rd=r.body.getReader();
      for(;;){const {done,value}=await rd.read();if(done)break;pezzi.push(value);fatto+=value.byteLength;
        const p=Math.min(.99,fatto/N);if(p-ultimo>=.02){ultimo=p;avvisa(p);}}}
    else{const a=await r.arrayBuffer();pezzi.push(a);fatto+=a.byteLength;}
    const blob=new Blob(pezzi,{type:tipo}),risp=()=>new Response(blob,{headers:{"Content-Type":tipo}});
    await c.put(u,risp());if(u==="index.html")await c.put("./",risp());}
  await avvisa(1);})());});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith("momentum-")&&n!==C).map(n=>caches.delete(n)))).then(()=>self.clients.claim()));});
self.addEventListener("fetch",e=>{const r=e.request;if(r.method!=="GET")return;const u=new URL(r.url);
  if(u.origin!==location.origin||u.pathname.endsWith("versione.json")||u.pathname.includes("/prova_"))return;   /* 19/12: le pagine di prova delle icone vanno lette dalla rete */
  e.respondWith(caches.match(r,{ignoreSearch:true}).then(x=>x||(r.mode==="navigate"?caches.match("index.html"):null)).then(x=>x||fetch(r)));});
