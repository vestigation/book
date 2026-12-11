#!/usr/bin/env node
/* Builds /vendor, /icons and offline-manifest.json from pinned npm packages.
   Usage: node scripts/build-vendor.mjs [--music] [--no-model]
     --music     also copies the MP3s into /music
     --no-model  skips downloading the voice model into vendor/kokoro/model
   The voice model (about 100 MB) is downloaded ONCE from Hugging Face at build time and then served
   from your own site, so your users never depend on Hugging Face. It is kept between builds.
   Set HF_BASE=https://your-mirror/.../resolve/main/ to download it from somewhere else.
   Versions of the core libraries are pinned below. @fontsource versions are resolved once
   and then frozen in scripts/vendor.lock.json (commit it). Needs network + npm + Node 18+. */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OPT = new Set(process.argv.slice(2));
const run = (c, o = {}) => execSync(c, { stdio: 'inherit', ...o });
const out = (...p) => path.join(ROOT, ...p);
const mk = d => fs.mkdirSync(d, { recursive: true });

const CORE = {
  'pdfjs-dist': '4.10.38', mammoth: '1.8.0', jszip: '3.10.1', 'tesseract.js': '5.1.1',
  'kokoro-js': '1.2.1', '@tabler/icons-webfont': '3.19.0', sharp: '0.33.5',
  '@tesseract.js-data/eng': '1.0.0', '@tesseract.js-data/ara': '1.0.0'
};
/* [package slug, files] ; files are fontsource css names (weights, "-italic" for italics) */
const W = (a, it = []) => [...a.map(w => `${w}.css`), ...it.map(w => `${w}-italic.css`)];
const STATIC = {
  inter: W([300, 400, 500, 600, 700, 800]), 'jetbrains-mono': W([400, 500, 600]),
  'eb-garamond': W([400, 500, 600, 700], [400]), lora: W([400, 600, 700], [400]), merriweather: W([400, 700], [400]),
  'dm-sans': W([400, 500, 700]), 'atkinson-hyperlegible': W([400, 700], [400]), amiri: W([400, 700]), cairo: W([400, 600, 700]),
  'playfair-display': W([400, 700]), 'crimson-pro': W([400, 600]), 'libre-baskerville': W([400, 700]), 'source-serif-4': W([400, 600]),
  nunito: W([400, 700]), quicksand: W([400, 600]), 'patrick-hand': W([400]), 'baloo-2': W([400, 600]),
  'cormorant-garamond': W([400, 600, 700]), spectral: W([400, 600, 700]), newsreader: W([400, 600]), 'libre-caslon-text': W([400, 700]),
  vollkorn: W([400, 600, 700]), cardo: W([400, 700]), alegreya: W([400, 600, 700]), 'pt-serif': W([400, 700]), 'noto-serif': W([400, 600, 700]),
  bitter: W([400, 600, 700]), domine: W([400, 600, 700]), 'old-standard-tt': W([400, 700]), manrope: W([400, 600, 700]),
  'work-sans': W([400, 600, 700]), figtree: W([400, 600, 700]), lexend: W([400, 600, 700]), karla: W([400, 600, 700]),
  'courier-prime': W([400, 700]), caveat: W([400, 600, 700]), cinzel: W([400, 600, 700])
};
const VARIABLE = { literata: ['opsz.css', 'opsz-italic.css'], fraunces: ['full.css'] }; /* keeps the opsz axis (literata ships opsz*.css, not full*.css) */
const TRACKS = ['Clean Soul', 'Windswept', 'Autumn Day', 'Bathed in the Light', 'Calmant', 'Dream Culture', 'Enchanted Journey', 'Danse Morialta', 'On the Passing of Time', 'Silver Blue Light', 'Smoother Move', 'Sovereign Quarter', 'Winter Reflections', 'Inner Light', 'Meditation Impromptu 01', 'Meditation Impromptu 02', 'Meditation Impromptu 03', 'Impromptu in Quarter Comma Meantone', 'Tranquility'];
const MUSIC_BASE = 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/';

/* the voice model: one 92 MB quantized model, the tokenizer files and the reading voices */
const VOICE_IDS = ['af_heart', 'af_bella', 'af_nicole', 'am_michael', 'am_fenrir', 'am_puck', 'bf_emma', 'bm_george', 'af_sarah', 'af_nova', 'af_sky', 'af_river', 'am_adam', 'am_onyx', 'bf_isabella', 'bm_lewis'];
const MODEL_FILES = [
  ['config.json', 1], ['tokenizer.json', 1], ['tokenizer_config.json', 1],
  ['onnx/model_quantized.onnx', 80e6],
  ...VOICE_IDS.map(v => [`voices/${v}.bin`, 1e5])
];
const HF = (process.env.HF_BASE || 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/').replace(/\/?$/, '/');

/* ---- resolve + install pinned packages in a temp dir ---- */
const lockFile = out('scripts', 'vendor.lock.json');
const lock = fs.existsSync(lockFile) ? JSON.parse(fs.readFileSync(lockFile, 'utf8')) : {};
const fontPkgs = [...Object.keys(STATIC).map(s => `@fontsource/${s}`), ...Object.keys(VARIABLE).map(s => `@fontsource-variable/${s}`)];
for (const p of fontPkgs) if (!lock[p]) lock[p] = execSync(`npm view ${p} version`).toString().trim();
fs.writeFileSync(lockFile, JSON.stringify(lock, null, 2) + '\n');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-vendor-'));
fs.writeFileSync(path.join(tmp, 'package.json'), '{"name":"bc-vendor","private":true}');
const specs = [...Object.entries(CORE), ...Object.entries(lock)].map(([p, v]) => `${p}@${v}`);
run(`npm install --ignore-scripts --no-audit --no-fund --save-exact ${specs.map(s => `"${s}"`).join(' ')}`, { cwd: tmp });
const NM = path.join(tmp, 'node_modules');
const cp = (from, to) => { mk(path.dirname(to)); fs.cpSync(from, to, { recursive: true }); };
const first = (...c) => c.find(p => fs.existsSync(p));

/* wipe /vendor, but keep the downloaded voice model so it is not fetched on every build */
const KEEP = out('vendor/kokoro/model');
const clean = d => {
  if (!fs.existsSync(d)) return;
  for (const e of fs.readdirSync(d)) {
    const p = path.join(d, e);
    if (p === KEEP) continue;
    if (KEEP.startsWith(p + path.sep)) { clean(p); continue; }
    fs.rmSync(p, { recursive: true, force: true });
  }
};
clean(out('vendor'));

/* ---- fonts: latin, latin-ext, arabic only; unicode-range kept; one fonts.css ---- */
const faces = new Set();
const addCss = (pkgDir, file) => {
  const f = path.join(NM, pkgDir, file);
  if (!fs.existsSync(f)) throw new Error(`missing font css ${pkgDir}/${file}`); /* fail loudly: a skipped font silently falls back */
  for (let b of fs.readFileSync(f, 'utf8').match(/@font-face\s*\{[^}]*\}/g) || []) {
    const m = /url\(\.?\/?(files\/[^)]+\.woff2)\)/.exec(b);
    if (!m || !/-(latin|latin-ext|arabic)-[^/]*\.woff2$/.test(m[1])) continue;
    cp(path.join(NM, pkgDir, m[1]), out('vendor/fonts', m[1]));
    b = b.replace(/src:\s*(url\([^)]*\.woff2\)\s*format\('woff2(?:-variations)?'\))[^;]*;/, 'src:$1;')
      .replace(/url\(\.?\/?files\//g, 'url(files/').replace(/font-family:\s*'([^']+?) Variable'/, "font-family:'$1'")
      .replace(/font-display:\s*\w+/, 'font-display:swap');
    faces.add(b.replace(/\s*\n\s*/g, ' '));
  }
};
Object.entries(STATIC).forEach(([s, fl]) => fl.forEach(f => addCss(`@fontsource/${s}`, f)));
Object.entries(VARIABLE).forEach(([s, fl]) => fl.forEach(f => addCss(`@fontsource-variable/${s}`, f)));
mk(out('vendor/fonts')); fs.writeFileSync(out('vendor/fonts/fonts.css'), [...faces].join('\n') + '\n');

/* ---- tabler icons ---- */
const tab = path.join(NM, '@tabler/icons-webfont/dist');
let tcss = fs.readFileSync(path.join(tab, 'tabler-icons.min.css'), 'utf8').replace(/,\s*url\([^)]*\.ttf[^)]*\)\s*format\("truetype"\)/g, '');
mk(out('vendor/tabler/fonts')); fs.writeFileSync(out('vendor/tabler/tabler-icons.min.css'), tcss);
for (const f of fs.readdirSync(path.join(tab, 'fonts'))) if (/\.(woff2?)$/.test(f)) cp(path.join(tab, 'fonts', f), out('vendor/tabler/fonts', f));

/* ---- document libraries ---- */
const pj = path.join(NM, 'pdfjs-dist');
cp(path.join(pj, 'build/pdf.min.mjs'), out('vendor/pdfjs/pdf.min.mjs'));
cp(path.join(pj, 'build/pdf.worker.min.mjs'), out('vendor/pdfjs/pdf.worker.min.mjs'));
cp(path.join(pj, 'cmaps'), out('vendor/pdfjs/cmaps'));
cp(path.join(pj, 'standard_fonts'), out('vendor/pdfjs/standard_fonts'));
cp(path.join(NM, 'mammoth/mammoth.browser.min.js'), out('vendor/mammoth/mammoth.browser.min.js'));
cp(path.join(NM, 'jszip/dist/jszip.min.js'), out('vendor/jszip/jszip.min.js'));

/* ---- tesseract: worker, every core variant, language data ---- */
cp(path.join(NM, 'tesseract.js/dist/tesseract.min.js'), out('vendor/tesseract/tesseract.min.js'));
cp(path.join(NM, 'tesseract.js/dist/worker.min.js'), out('vendor/tesseract/worker.min.js'));
const core = path.join(NM, 'tesseract.js-core');
for (const f of fs.readdirSync(core)) if (/^tesseract-core.*\.wasm(\.js)?$/.test(f)) cp(path.join(core, f), out('vendor/tesseract/core', f));
for (const l of ['eng', 'ara']) {
  const d = path.join(NM, '@tesseract.js-data', l);
  const gz = first(path.join(d, '4.0.0', `${l}.traineddata.gz`), path.join(d, `${l}.traineddata.gz`));
  if (!gz) throw new Error(`no ${l}.traineddata.gz in @tesseract.js-data/${l}`);
  cp(gz, out('vendor/tesseract/lang', `${l}.traineddata.gz`));
}

/* ---- kokoro-js bundle + onnxruntime-web wasm/mjs ---- */
cp(path.join(NM, 'kokoro-js/dist/kokoro.web.js'), out('vendor/kokoro/kokoro.web.js'));
const ort = first(path.join(NM, 'onnxruntime-web/dist'), path.join(NM, '@huggingface/transformers/node_modules/onnxruntime-web/dist'));
if (!ort) throw new Error('onnxruntime-web not found');
for (const f of fs.readdirSync(ort)) if (/^ort-wasm.*\.(wasm|mjs)$/.test(f)) cp(path.join(ort, f), out('vendor/kokoro/ort', f));

/* ---- the voice model, self-hosted so users never touch Hugging Face ---- */
async function getModelFile(rel, minBytes) {
  const dest = out('vendor/kokoro/model', rel);
  if (fs.existsSync(dest) && fs.statSync(dest).size >= minBytes) return;
  mk(path.dirname(dest));
  const part = dest + '.part';
  for (let a = 1; a <= 4; a++) {
    try {
      const r = await fetch(HF + rel, { redirect: 'follow' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(part));
      if (fs.statSync(part).size < minBytes) throw new Error('file is too small, probably an error page');
      fs.renameSync(part, dest);
      return;
    } catch (e) {
      fs.rmSync(part, { force: true });
      if (a === 4) throw new Error(`could not download ${rel}: ${e.message}`);
      await new Promise(r => setTimeout(r, 2000 * a));
    }
  }
}
if (!OPT.has('--no-model')) {
  for (const [rel, min] of MODEL_FILES) { process.stdout.write(`voice model: ${rel} ... `); await getModelFile(rel, min); console.log('ok'); }
  const big = fs.statSync(out('vendor/kokoro/model/onnx/model_quantized.onnx')).size;
  console.log(`voice model ready (${(big / 1048576).toFixed(1)} MB main file)`);
  if (big > 95 * 1048576) console.warn('WARNING: the model file is close to GitHub\'s 100 MB per-file limit.');
} else console.log('skipping voice model (--no-model)');

/* ---- icons from the inline logo ---- */
const sharp = createRequire(path.join(tmp, 'x.js'))('sharp');
const inner = '<defs><linearGradient id="bcm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b9bff"/><stop offset="1" stop-color="#2563eb"/></linearGradient></defs><rect width="64" height="64" fill="#f4f4f5"/><path d="M17 0H47V53L32 41.5 17 53Z" fill="url(#bcm)"/>';
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${inner}</svg>`;
const mask = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#0D0D0D"/><g transform="translate(20 20) scale(.9375)">${inner}</g></svg>`;
mk(out('icons'));
for (const [n, s, size] of [['icon-192', logo, 192], ['icon-512', logo, 512], ['icon-maskable-512', mask, 512], ['apple-touch-icon', mask, 180]])
  await sharp(Buffer.from(s), { density: 384 }).resize(size, size).png().toFile(out('icons', n + '.png'));

/* ---- optional: local copy of the music (use if incompetech.com blocks CORS) ---- */
if (OPT.has('--music')) {
  mk(out('music'));
  for (const t of TRACKS) {
    const f = out('music', t + '.mp3');
    if (fs.existsSync(f)) continue;
    const r = await fetch(MUSIC_BASE + encodeURIComponent(t) + '.mp3');
    if (!r.ok) { console.warn('music failed', t, r.status); continue; }
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
}

/* ---- offline-manifest.json ---- */
const walk = (d, base = d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name), base) : [path.relative(ROOT, path.join(d, e.name)).split(path.sep).join('/')]) : []);
const ent = f => ({ url: f.split('/').map(encodeURIComponent).join('/'), size: fs.statSync(out(f)).size });
const vend = walk(out('vendor'));
const only = (re, neg) => vend.filter(f => (neg ? !re.test(f) : re.test(f))).map(ent);
/* the voice pack lists only the engine files; the model itself is downloaded by the page with live progress */
const voiceEngine = vend.filter(f => /^vendor\/kokoro\//.test(f) && !/^vendor\/kokoro\/model\//.test(f)).map(ent);
const musicLocal = TRACKS.map(t => `music/${t}.mp3`).filter(f => fs.existsSync(out(f))).map(ent);
const man = {
  version: new Date().toISOString(),
  packs: {
    essentials: { label: 'App essentials', required: true, files: [...['index.html', 'manifest.webmanifest', 'offline-manifest.json'].filter(f => fs.existsSync(out(f))).map(ent), ...walk(out('icons')).map(ent), ...only(/^vendor\/(kokoro|tesseract\/lang)\//, true)] },
    'ocr-eng': { label: 'OCR: English', files: only(/^vendor\/tesseract\/lang\/eng\./) },
    'ocr-ara': { label: 'OCR: Arabic', files: only(/^vendor\/tesseract\/lang\/ara\./) },
    voice: { label: 'Narration voice', files: voiceEngine },
    music: { label: 'Calm music', files: [] }
  },
  music: { remote: TRACKS.map(t => MUSIC_BASE + encodeURIComponent(t) + '.mp3'), local: musicLocal.map(m => m.url), localSize: musicLocal.reduce((a, m) => a + m.size, 0) }
};
fs.writeFileSync(out('offline-manifest.json'), JSON.stringify(man, null, 1) + '\n');
const sum = id => man.packs[id].files.reduce((a, f) => a + f.size, 0);
console.log('vendor sizes (MB):', Object.fromEntries(Object.keys(man.packs).map(id => [id, +(sum(id) / 1048576).toFixed(1)])), 'music local:', +(man.music.localSize / 1048576).toFixed(1));
fs.rmSync(tmp, { recursive: true, force: true });
