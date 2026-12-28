/* Service worker: núcleo en caché al instalar, cache-first con respaldo a red, navegación offline -> index.html.
   La descarga completa (packs de audio incluidos) la hace la página (js/offline.js) en la caché "ptoff-all-<versión>". */
const VERSION = "20261228-054049";
const PREFIX = "ptoff-";
const CORE = PREFIX + "core-" + VERSION;

const SHELL = [
  "index.html",
  "app.css",
  "manifest.webmanifest",
  "js/util.js",
  "js/store.js",
  "js/data.js",
  "js/audio.js",
  "js/pron.js",
  "js/search.js",
  "js/offline.js",
  "js/player.js",
  "js/ui.js",
  "js/v-plan.js",
  "js/v-frases.js",
  "js/v-oido.js",
  "js/v-repaso.js",
  "js/v-buscar.js",
  "js/v-guia.js",
  "js/v-mas.js",
  "js/app.js",
  "icons/icon-192.png",
  "icons/icon-512.png"
];
const OPTIONAL = [
  "data/categories.json",
  "data/phrases.json",
  "data/dialogs.json",
  "data/dictionary.json",
  "data/traps.json",
  "data/guide.json",
  "data/plan.json",
  "packs/index.json",
  "icons/maskable-192.png",
  "icons/maskable-512.png"
];

async function putFresh(cache, url) {
  const resp = await fetch(url, { cache: "reload" });
  if (!resp.ok) throw new Error(url + " " + resp.status);
  await cache.put(url, resp);
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CORE);
    const optional = new Set(OPTIONAL);
    try {
      const r = await fetch("precache-manifest.json", { cache: "no-store" });
      if (r.ok) {
        const m = await r.clone().json();
        await cache.put("precache-manifest.json", r);
        for (const f of (m && m.files) || []) {
          /* todo menos los packs de audio, que descarga la página con progreso */
          if (f && typeof f.url === "string" && !/^packs\/.+\.bin$/.test(f.url) && !SHELL.includes(f.url)) optional.add(f.url);
        }
      }
    } catch (e) { /* sin manifiesto: se usa la lista fija */ }
    await Promise.all(SHELL.map((u) => putFresh(cache, u)));
    await Promise.all([...optional].map((u) => putFresh(cache, u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    /* Solo se borran núcleos viejos. La caché completa de la versión anterior la retira la página
       cuando termina de descargar la nueva, para no quedarse sin audio a mitad de camino. */
    await Promise.all(names
      .filter((n) => n.startsWith(PREFIX + "core-") && n !== CORE)
      .map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

async function cacheFirst(request) {
  const hit = await caches.match(request, { ignoreSearch: true });
  if (hit) return hit;
  try {
    const resp = await fetch(request);
    if (resp && resp.status === 200 && resp.type === "basic") {
      const copy = resp.clone();
      caches.open(CORE).then((c) => c.put(request, copy)).catch(() => {});
    }
    return resp;
  } catch (e) {
    return new Response("", { status: 504, statusText: "Sin conexión" });
  }
}

async function navigate(request) {
  const hit = await caches.match("index.html");
  if (hit) return hit;
  try {
    return await fetch(request);
  } catch (e) {
    return new Response("Sin conexión. Abre la app con internet una vez para guardarla.", {
      status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.searchParams.has("nocache")) return; /* comprobaciones y descargas: siempre a la red */
  if (req.mode === "navigate") { event.respondWith(navigate(req)); return; }
  event.respondWith(cacheFirst(req));
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "version" && event.ports && event.ports[0]) {
    event.ports[0].postMessage({ version: VERSION });
  }
});
