// Gerado por tools/release.py a partir dos arquivos reais da edição.
const FILES = {
  "index.html": "3d2b1fb76414c007cb34bd86e12ec22e4f5b102dcb9191f1eb4d2d858cb647dd",
  "projetor.html": "8c898d40d30c8049a80e56f52cbc076746bc9201dc3b96006a9a57f309768a55",
  "config.js": "1ddb426f277fe256c6e58ec526d988d0c2221c4dd502b4698aa45239f6278f58",
  "style.css": "927a099bcba26772d69da6178be085b8cd143ae50a406325aea37ef4345a75db",
  "departamentos.css": "033f62899b7ebf8d052fb288c1c5b7a42ce6224bb8647d1eedaabe1e5d383b4a",
  "dados/harpa.js": "2e26aafae74c4958221bbbe204f49caef5b61e231b59515d2b99e1fd24ed7e9c",
  "dados/harpa-modelo.json": "96006bb6f7d788a0683ee8a69ca1fe25189015e732cf9439d725d90f148f1e15",
  "css/operator.css": "ca0c70974de8d07eaf8ab27b60ecb6a06e3c8f676ac079da886eaf4c3d6902df",
  "css/stage.css": "b1b8618b7e0683cb0abbfff19c2e63d742f50f31f351c251dd7137bbdc2a7c93",
  "js/app.js": "b16541460d01bbe3c69b0f21dc754e355bd31c1efd3cf9aaf690ce98c0663e4a",
  "js/auto.js": "11e65db591687e1f2c61a1164e950c0a5c9302f26c16e18d9e85a749ea156c83",
  "js/bible.js": "f60d818b084ceb68254a8205124c63c0f5081979057da1bafb8db5db2105548e",
  "js/catalog.js": "7ee4242f9962cbb8fbe2f32288b78441f46456414ec63cb1fc9dad4989ad988b",
  "js/departamentos.js": "47780f15412ad1102f2dfce2e19240fa1a65a705e0bc4b4f673aead3dc2ed9dc",
  "js/desktop-link.js": "1a774670f54358b6467fd4d1239a5702a604c83a38ca78736ab135ed0244435b",
  "js/harpa.js": "b56b2f5ed7bad783b972e1ef7dfa6d6d247fbcd6ea77fdf0763d8ea589aafc3c",
  "js/internet.js": "c9f691ee3ee853927a83e642d5ab3a10b4938464abce392e2742cc12904591c1",
  "js/library.js": "90c473fea758f470affb96eb0e32fca48ac9c9b3a3e644f7f35ce893e89b88fc",
  "js/offline.js": "54a72f5fed7051f193f45fd16594ecd8fbc082b70b3e314d4ff258a4ce3f41b5",
  "js/projection.js": "3917b11e0e89c66c7a92109cf672c9ecd1890a5ea164c044534dc621e4e69157",
  "js/projetor.js": "459703667f57a2327fffb0afd5a5a97c3aee1a30bf65cdae6a01184f90840b09",
  "js/render.js": "98b15eb0d7d8c6a7f48ae5497820c69cd81dec23485e553e5999d74387de39d1",
  "js/repertoire.js": "aafcff9a6c36777c0d643b9d078a8ba0f514a74dd76f6e6b4cd2c42d56bcdec4",
  "js/songs.js": "9fc118fbb0e86bf466d4253261b4ffd89d4648098f64940697f704a6c4ecd917",
  "js/storage.js": "237076245d4edc06e84bdb09d0d1eb0e2e4a2212034d75a266d66b5eafe27d3c",
  "js/wallpaper.js": "d7cb36140c4108e52ee2c15e91b147384419295abc5e70af613196aae3c72ba7"
};
const PREFIX = 'ad-kasper-shell:' + self.registration.scope + ':';
const CACHE = PREFIX + 'a5c42c75ff47feff8f';
const ROOT = self.registration.scope;
const urls = new Map(Object.entries(FILES).map(([path, hash]) => [new URL(path, ROOT).href, hash]));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all([...urls].map(async ([url, hash]) => {
      const response = await fetch(url, {cache:'reload'});
      if (!response.ok) throw new Error('Arquivo indisponível: ' + url);
      const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
      const actual = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
      if (actual !== hash) throw new Error('Publicação incompleta: ' + url);
      // Alguns hosts canonizam index.html. Uma navegação offline também precisa
      // poder consumir a resposta com o modo de redirecionamento manual.
      const asset = response.redirected
        ? new Response(response.body, {status: response.status, headers: response.headers})
        : response;
      await cache.put(url, asset);
    }));
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const stale = (await caches.keys()).filter(name => name.startsWith(PREFIX) && name !== CACHE);
    await Promise.all(stale.map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = ''; url.hash = '';
  if (url.href === ROOT) url.pathname += 'index.html';
  if (!urls.has(url.href)) return;
  event.respondWith((async () => {
    const cached = await (await caches.open(CACHE)).match(url.href);
    return cached || fetch(event.request);
  })());
});
