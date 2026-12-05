// Gerado por tools/release.py a partir dos arquivos reais da edição.
const FILES = {
  "index.html": "7fb46690e7a87cc08267660fa17db0929403c4ff5024984d9e7af0c6fd095e4b",
  "projetor.html": "8c898d40d30c8049a80e56f52cbc076746bc9201dc3b96006a9a57f309768a55",
  "config.js": "1ddb426f277fe256c6e58ec526d988d0c2221c4dd502b4698aa45239f6278f58",
  "style.css": "58a64e1cc6e937c1509f492038dac600978b6d4d078201f7c9732176c18520f5",
  "departamentos.css": "033f62899b7ebf8d052fb288c1c5b7a42ce6224bb8647d1eedaabe1e5d383b4a",
  "dados/harpa.js": "2e26aafae74c4958221bbbe204f49caef5b61e231b59515d2b99e1fd24ed7e9c",
  "dados/harpa-modelo.json": "96006bb6f7d788a0683ee8a69ca1fe25189015e732cf9439d725d90f148f1e15",
  "css/operator.css": "ca0c70974de8d07eaf8ab27b60ecb6a06e3c8f676ac079da886eaf4c3d6902df",
  "css/stage.css": "fab83c50248b0bdaf092f8e51fc351b87b6d3981781a0784c94f99b72c05ae11",
  "js/app.js": "7dad54e05c47e924b58c0a81b946cd1ed43c97b6091ca140ac8e3dca83cbcaf4",
  "js/auto.js": "e0442f19114b07a9876ca48a606051b7f4d6559ab77a1633b0478b04d6f69896",
  "js/bible.js": "0a7cbc2de0deb58575eae6298449824737a9fc6d6c59e2a26d79f1a605c75efa",
  "js/catalog.js": "d56214df8b3d586473ad3041f23f348a782843f6d0b57744d8750a00f344f431",
  "js/departamentos.js": "47780f15412ad1102f2dfce2e19240fa1a65a705e0bc4b4f673aead3dc2ed9dc",
  "js/desktop-link.js": "1a774670f54358b6467fd4d1239a5702a604c83a38ca78736ab135ed0244435b",
  "js/harpa.js": "35a2f21e224aafdf1b11a3a486b6023e065d40f178676af8b7ecb3efc10df3d3",
  "js/internet.js": "9a0e229c4b8fb94673c087e4543b1f9ca1aa10e5dc8c8c6015c2947550bbb5c2",
  "js/library.js": "afda0268afbc185c617d8f80283da05bc02c28961c8e178572d1b8f6894e13e2",
  "js/offline.js": "54a72f5fed7051f193f45fd16594ecd8fbc082b70b3e314d4ff258a4ce3f41b5",
  "js/projection.js": "58273d5995badb0e2718d1d5d398875f090a704cc27c15c54a2af8147d6c10b0",
  "js/projetor.js": "fedead986157383f3be1081be0ab71fd953599d1daa7781b701c34825e1cb6cd",
  "js/render.js": "6233e5002fc382f3fb4be9c3ab28db41fce30acd6f4c7449392338369a4c1484",
  "js/repertoire.js": "2d7ee92ac446aa8929f43d161eab53951edbad25986c8aa75e54caefee117dfe",
  "js/songs.js": "8242d46e2be91e2a88435c12334c514f359a4ac2b9ba4ea89617e05786dec693",
  "js/storage.js": "237076245d4edc06e84bdb09d0d1eb0e2e4a2212034d75a266d66b5eafe27d3c",
  "js/wallpaper.js": "d7cb36140c4108e52ee2c15e91b147384419295abc5e70af613196aae3c72ba7"
};
const PREFIX = 'ad-kasper-shell:' + self.registration.scope + ':';
const CACHE = PREFIX + '82c2d338d860dbef5a';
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
