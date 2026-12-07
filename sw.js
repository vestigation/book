'use strict';
/* Bookcraft service worker. Bump V on every release; old bc-* caches are deleted on activate. */
const V = 'bc-v1';
const C = { shell: `${V}-shell`, vendor: `${V}-vendor`, runtime: `${V}-runtime`, books: `${V}-books`, music: `${V}-music`, model: `${V}-model` };
const SCOPE = new URL('./', self.registration.scope).href;
const INDEX = SCOPE + 'index.html';
const rel = u => (u.href.startsWith(SCOPE) ? u.href.slice(SCOPE.length) : null);
const isModel = u =>
  /(^|\.)(huggingface\.co|hf\.co)$/.test(u.hostname) ||
  (u.hostname === 'cdn.jsdelivr.net' && /\/npm\/(kokoro-js|onnxruntime-web|@huggingface)/.test(u.pathname)) ||
  /\.onnx$/.test(u.pathname) || /\/voices\/[^/]+\.bin$/.test(u.pathname);
const cacheable = r => r && r.ok && (r.type === 'basic' || r.type === 'cors'); /* opaque responses are never cached */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = async m => { for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(m); };

function cacheFor(url) {
  const u = new URL(url);
  if (isModel(u)) return C.model;
  const r = rel(u);
  if (r != null) {
    if (r.startsWith('vendor/')) return C.vendor;
    if (r.startsWith('books/') && /\.pdf$/i.test(r)) return C.books;
    if (r.startsWith('music/')) return C.music;
    if (r === '' || r === 'index.html' || r === 'manifest.webmanifest' || r === 'offline-manifest.json' || r.startsWith('icons/')) return C.shell;
    return C.runtime;
  }
  return u.hostname === 'incompetech.com' ? C.music : C.runtime;
}

self.addEventListener('install', () => { /* no automatic skipWaiting: the page asks for it */ });
self.addEventListener('activate', e => e.waitUntil((async () => {
  const keep = new Set(Object.values(C));
  for (const k of await caches.keys()) if (k.startsWith('bc-') && !keep.has(k)) await caches.delete(k);
  await self.clients.claim();
})()));

/* ---------- helpers ---------- */
async function put(cache, req, res) { try { await cache.put(req, res); } catch (e) { /* quota or private mode: serve anyway */ } }
async function ranged(req, res) {
  const h = req.headers.get('range');
  if (!h || !res || res.status !== 200 || res.type === 'opaque') return res;
  const m = /bytes=(\d*)-(\d*)/.exec(h);
  if (!m) return res;
  const b = await res.blob(), size = b.size;
  const s = m[1] === '' ? Math.max(0, size - +m[2]) : +m[1];
  const e = m[1] === '' || m[2] === '' ? size - 1 : Math.min(+m[2], size - 1);
  if (s > e || s >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(b.slice(s, e + 1), { status: 206, headers: { 'Content-Type': res.headers.get('Content-Type') || b.type || 'application/octet-stream', 'Content-Length': String(e - s + 1), 'Content-Range': `bytes ${s}-${e}/${size}`, 'Accept-Ranges': 'bytes' } });
}
const offlineRes = () => new Response('Offline', { status: 503, statusText: 'Offline' });

async function nav(req) {
  const c = await caches.open(C.shell);
  try {
    const res = await Promise.race([fetch(req), sleep(3000).then(() => { throw new Error('timeout'); })]);
    if (res.ok && await c.match(INDEX)) put(c, INDEX, res.clone()); /* refresh only if essentials are installed */
    return res;
  } catch (e) {
    return (await c.match(INDEX)) || (await c.match(SCOPE)) || Response.error();
  }
}
async function cacheFirst(req, name, opts) {
  const c = await caches.open(name);
  const hit = await c.match(req, opts);
  if (hit) return hit;
  try { const res = await fetch(req); if (cacheable(res)) await put(c, req, res.clone()); return res; }
  catch (e) { return offlineRes(); }
}
async function swr(req) {
  const c = await caches.open(cacheFor(req.url));
  const hit = await c.match(req, { ignoreSearch: true });
  const net = fetch(req).then(async res => { if (cacheable(res)) await put(c, req, res.clone()); return res; });
  if (hit) { net.catch(() => {}); return hit; }
  try { return await net; } catch (e) { return offlineRes(); }
}
async function bookPdf(req) {
  const c = await caches.open(C.books);
  const hit = await c.match(req, { ignoreSearch: true });
  if (hit) return ranged(req, hit); /* only what the user downloaded is served from cache; nothing is auto-cached */
  try { return await fetch(req); } catch (e) { return offlineRes(); }
}
async function music(req) {
  const c = await caches.open(C.music);
  const hit = await c.match(req, { ignoreSearch: true });
  if (hit && hit.type !== 'opaque') return ranged(req, hit);
  try { return await fetch(req); } catch (e) { return offlineRes(); }
}

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.hostname === 'api.anthropic.com') return; /* never intercepted */
  const rp = u.origin === location.origin ? rel(u) : null;
  if (r.mode === 'navigate' && rp != null) return e.respondWith(nav(r));
  if (isModel(u)) return e.respondWith(cacheFirst(r, C.model));
  if (u.hostname === 'incompetech.com' || (rp && rp.startsWith('music/'))) return e.respondWith(music(r));
  if (rp == null) return; /* other cross-origin: network only */
  if (rp.startsWith('vendor/')) return e.respondWith(cacheFirst(r, C.vendor, { ignoreSearch: true }));
  if (rp.startsWith('books/') && /\.pdf$/i.test(rp)) return e.respondWith(bookPdf(r));
  if (rp === '' || rp === 'index.html') return e.respondWith(nav(r));
  if (rp === 'manifest.webmanifest' || rp === 'offline-manifest.json' || rp.startsWith('icons/') || /^books\/(books|categories)\.json$/.test(rp)) return e.respondWith(swr(r));
});

/* ---------- pack downloads ---------- */
const jobs = new Map();
async function precache({ pack, urls }) {
  const old = jobs.get(pack);
  if (old && !old.done) return;
  const job = { cancel: false, done: false }; jobs.set(pack, job);
  const total = urls.length, queue = [...urls];
  let done = 0, bytes = 0, failed = null;
  const report = () => say({ type: 'PROGRESS', pack, done, total, bytes });
  report();
  const one = async url => {
    const cname = cacheFor(url), cache = await caches.open(cname);
    if (await cache.match(url)) { done++; report(); return; }
    let last;
    for (let a = 0; a < 3; a++) {
      if (job.cancel || failed) return;
      try {
        const res = await fetch(url, { mode: 'cors', cache: cname === C.shell ? 'reload' : 'default' });
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
        const blob = await res.blob();
        await cache.put(url, new Response(blob, { status: 200, headers: res.headers }));
        bytes += blob.size; done++; report(); return;
      } catch (err) {
        last = err;
        if (/quota/i.test(String(err && (err.name + err.message)))) break;
        await sleep(400 * 2 ** a);
      }
    }
    failed = { url, message: String((last && (last.name === 'QuotaExceededError' ? 'QuotaExceededError' : last.message)) || last) };
  };
  await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length && !job.cancel && !failed) await one(queue.shift()); }));
  job.done = true;
  if (job.cancel) say({ type: 'CANCELLED', pack });
  else if (failed) say({ type: 'ERROR', pack, url: failed.url, message: failed.message });
  else say({ type: 'DONE', pack });
}
async function remove({ pack, urls }) {
  if (urls) for (const u of urls) { const c = await caches.open(cacheFor(u)); await c.delete(u); }
  if (pack === 'voice') { await caches.delete(C.model); await caches.delete('transformers-cache'); }
}
async function status() {
  const cached = {}, sizes = {};
  for (const [k, name] of Object.entries(C)) {
    const c = await caches.open(name); cached[k] = [];
    for (const req of await c.keys()) {
      cached[k].push(req.url);
      const res = await c.match(req);
      let n = +res.headers.get('content-length') || 0;
      if (!n && name !== C.model) n = (await res.clone().blob()).size;
      sizes[req.url] = n;
    }
  }
  return { type: 'STATUS', version: V, cached, sizes };
}
const reply = (e, m) => (e.ports && e.ports[0] ? e.ports[0].postMessage(m) : say(m));
self.addEventListener('message', e => {
  const m = e.data || {};
  if (m.type === 'SKIP_WAITING') self.skipWaiting();
  else if (m.type === 'PRECACHE') e.waitUntil(precache(m));
  else if (m.type === 'CANCEL') { const j = jobs.get(m.pack); if (j) j.cancel = true; }
  else if (m.type === 'REMOVE') e.waitUntil(remove(m).then(() => reply(e, { type: 'REMOVED', pack: m.pack })));
  else if (m.type === 'STATUS') e.waitUntil(status().then(s => reply(e, s)));
});
