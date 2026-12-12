'use strict';
/* Bookcraft service worker. Bump V on every release; old bc-* caches are deleted on activate. */
const V = 'bc-v5';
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
/* extend the worker's life for a background write; harmless if the worker is already winding down */
const later = (ev, p) => { try { ev.waitUntil(p); } catch (e) { /* ignore */ } };

/* Cross-origin isolation: adds the two headers that unlock multi-threaded WebAssembly (faster Kokoro voice).
   "credentialless" keeps Google Fonts, incompetech music and Hugging Face working without extra CORS setup. */
function isolate(r) {
  if (!r || r.status === 0 || r.type === 'opaque' || r.type === 'error') return r;
  const h = new Headers(r.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'credentialless');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

function cacheFor(url) {
  const u = new URL(url);
  if (isModel(u)) return C.model;
  const r = rel(u);
  if (r != null) {
    if (r.startsWith('vendor/')) return C.vendor;
    if (r.startsWith('books/') && (/\.pdf$/i.test(r) || /^books\/parsed\/.+\.json$/i.test(r))) return C.books;
    if (r.startsWith('music/')) return C.music;
    if (r === '' || r === 'index.html' || r === 'manifest.webmanifest' || r === 'offline-manifest.json' || r.startsWith('icons/')) return C.shell;
    return C.runtime;
  }
  return u.hostname === 'incompetech.com' ? C.music : C.runtime;
}

/* This release replaces poisoned caches, so take over right away. */
self.addEventListener('install', () => { self.skipWaiting(); });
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
/* IMPORTANT: the network response is returned immediately and cached in the background.
   Waiting for the cache write before answering made the page see nothing until a whole
   92 MB file had finished downloading, which is what caused the "waiting for data" stalls. */
async function cacheFirst(ev, req, name, opts) {
  const c = await caches.open(name);
  const hit = await c.match(req, opts);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    const huge = /\.onnx$/i.test(new URL(req.url).pathname) || (+res.headers.get('content-length') || 0) > 25e6;
    if (cacheable(res) && res.status === 200 && !huge) later(ev, put(c, req, res.clone()));
    return res;
  } catch (e) { return offlineRes(); }
}
async function netFirst(ev, req) {
  const c = await caches.open(cacheFor(req.url));
  try {
    const res = await Promise.race([fetch(req, { cache: 'no-cache' }), sleep(4000).then(() => { throw new Error('timeout'); })]);
    if (cacheable(res) && res.status === 200) later(ev, put(c, req, res.clone()));
    return res;
  } catch (e) {
    return (await c.match(req, { ignoreSearch: true })) || offlineRes();
  }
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
  const go = p => e.respondWith(p.then(isolate));
  if (r.mode === 'navigate' && rp != null) return go(nav(r));
  if (isModel(u)) return go(cacheFirst(e, r, C.model));
  if (u.hostname === 'incompetech.com' || (rp && rp.startsWith('music/'))) return go(music(r));
  if (rp == null) return; /* other cross-origin: network only */
  if (rp.startsWith('vendor/')) return go(cacheFirst(e, r, C.vendor, { ignoreSearch: true }));
  if (rp.startsWith('books/') && (/\.pdf$/i.test(rp) || /^books\/parsed\/.+\.json$/i.test(rp))) return go(bookPdf(r));
  if (rp === '' || rp === 'index.html') return go(nav(r));
  if (rp === 'manifest.webmanifest' || rp === 'offline-manifest.json' || rp.startsWith('icons/') || /^books\/(books|categories)\.json$/.test(rp)) return go(netFirst(e, r));
});

/* ---------- pack downloads ---------- */
const MAX_PARALLEL = 2;      /* big files (21 MB wasm) must not fight each other */
const TRIES = 4;
const STALL_MS = 30000;      /* abort a file that has sent no data for this long */
const jobs = new Map();

const fileName = url => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop()) || url; } catch (e) { return url; } };
const TYPES = { wasm: 'application/wasm', mjs: 'text/javascript', js: 'text/javascript', json: 'application/json', webmanifest: 'application/manifest+json', css: 'text/css', woff2: 'font/woff2', woff: 'font/woff', png: 'image/png', mp3: 'audio/mpeg', pdf: 'application/pdf', onnx: 'application/octet-stream', bin: 'application/octet-stream', gz: 'application/gzip', html: 'text/html' };
/* The body we store is already decoded, so we never copy Content-Encoding / Vary / etc. from the server. */
function typeFor(url, res) {
  const ext = (fileName(url).split('.').pop() || '').toLowerCase();
  const server = (res.headers.get('content-type') || '').split(';')[0].trim();
  if (ext === 'wasm' || ext === 'mjs' || ext === 'js') return TYPES[ext]; /* wasm streaming and module imports are strict */
  return server || TYPES[ext] || 'application/octet-stream';
}

async function download(url, job, onFrac) {
  const ac = new AbortController();
  job.aborts.add(ac);
  let timer, stalled = false;
  const kick = () => { clearTimeout(timer); timer = setTimeout(() => { stalled = true; ac.abort(); }, STALL_MS); };
  try {
    kick();
    const res = await fetch(url, { mode: 'cors', cache: 'reload', signal: ac.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const path = new URL(url).pathname;
    if (ct.includes('text/html') && !/\.html?$/i.test(path) && !path.endsWith('/')) throw new Error('the server returned a web page instead of the file');
    const len = +res.headers.get('content-length') || 0, encoded = !!res.headers.get('content-encoding');
    const reader = res.body.getReader(), parts = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length; kick();
      onFrac(len ? Math.min(0.99, got / len) : 0);
    }
    if (!got) throw new Error('empty response');
    if (len && !encoded && got !== len) throw new Error(`incomplete download (${got} of ${len} bytes)`);
    return { blob: new Blob(parts), type: typeFor(url, res) };
  } catch (err) {
    if (stalled) throw new Error('no data for ' + STALL_MS / 1000 + ' seconds');
    throw err;
  } finally {
    clearTimeout(timer);
    job.aborts.delete(ac);
  }
}

async function precache({ pack, urls }) {
  const old = jobs.get(pack);
  if (old && !old.done) { old.cancel = true; old.superseded = true; old.aborts.forEach(a => a.abort()); } /* a retry replaces the previous attempt */
  const job = { cancel: false, done: false, superseded: false, aborts: new Set() };
  jobs.set(pack, job);
  const total = urls.length, queue = [...urls], inflight = new Map();
  let done = 0, bytes = 0, failed = null;
  const report = () => {
    if (job.superseded) return;
    let partial = 0; inflight.forEach(f => { partial += f; });
    say({ type: 'PROGRESS', pack, done: Math.min(total, done + partial), total, bytes });
  };
  report();

  const one = async url => {
    const cname = cacheFor(url), cache = await caches.open(cname);
    if (await cache.match(url)) { done++; report(); return; }
    let last;
    for (let a = 0; a < TRIES; a++) {
      if (job.cancel || failed) return;
      try {
        inflight.set(url, 0);
        const { blob, type } = await download(url, job, f => { inflight.set(url, f); report(); });
        if (job.cancel) { inflight.delete(url); return; }
        await cache.put(url, new Response(blob, { status: 200, headers: { 'Content-Type': type, 'Content-Length': String(blob.size) } }));
        if (!(await cache.match(url))) throw new Error('the browser did not keep the file (storage full?)');
        inflight.delete(url);
        bytes += blob.size; done++; report(); return;
      } catch (err) {
        inflight.delete(url);
        if (job.cancel) return;
        last = err;
        if (/quota/i.test(String(err && (err.name + err.message)))) break;
        await sleep(600 * 2 ** a);
      }
    }
    failed = { url, message: `${fileName(url)}: ${String((last && (last.name === 'QuotaExceededError' ? 'not enough storage space' : last.message)) || last)}` };
  };

  await Promise.all(Array.from({ length: Math.min(MAX_PARALLEL, queue.length) }, async () => {
    while (queue.length && !job.cancel && !failed) await one(queue.shift());
  }));
  job.done = true;
  if (job.superseded) return; /* the newer job reports instead */
  if (job.cancel) say({ type: 'CANCELLED', pack });
  else if (failed) say({ type: 'ERROR', pack, url: failed.url, message: failed.message });
  else say({ type: 'DONE', pack });
}
async function remove({ pack, urls }) {
  if (urls) for (const u of urls) { const c = await caches.open(cacheFor(u)); await c.delete(u); }
  if (pack === 'voice') { await caches.delete(C.model); await caches.delete('transformers-cache'); await caches.delete('kokoro-voices'); }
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
  else if (m.type === 'CANCEL') { const j = jobs.get(m.pack); if (j) { j.cancel = true; j.aborts.forEach(a => a.abort()); } }
  else if (m.type === 'REMOVE') e.waitUntil(remove(m).then(() => reply(e, { type: 'REMOVED', pack: m.pack })));
  else if (m.type === 'STATUS') e.waitUntil(status().then(s => reply(e, s)));
});
