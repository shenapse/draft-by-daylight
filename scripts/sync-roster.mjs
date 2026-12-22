// Builds the roster (killers, maps, realms) from https://github.com/shenapse/dbd-assets:
//   packages/core/src/roster.json        names, aliases, realms, image paths
//   apps/web/public/roster/*.webp        resized images, content-hashed names, never deleted
//                                        (k-* portraits, ki-* square icons, m-* maps)
//
//   npm run sync:roster                  latest main from GitHub
//   npm run sync:roster -- <ref>         a branch, tag or commit
//   npm run sync:roster -- --local <dir> a local dbd-assets checkout (commit = its HEAD)
//
// The output is committed, so the app never depends on GitHub at run time.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

const REPO = 'shenapse/dbd-assets';
const OUT = new URL('../packages/core/src/roster.json', import.meta.url);
const IMG_DIR = new URL('../apps/web/public/roster/', import.meta.url);
const PORTRAIT_HEIGHT = 480; // masters are 512x976; a 96-160 px wide card at 2x DPR
const ICON_SIZE = 352; // masters are 512x512; the largest killer icon is a ~166 px pool tile, at 2x DPR
const MAP_WIDTH = 480; // masters are 3840x2160
const QUALITY = 80;

const args = process.argv.slice(2);
const li = args.indexOf('--local');
const local = li >= 0 ? resolve(args[li + 1] ?? '') : null;
if (li >= 0 && !args[li + 1]) throw new Error('--local needs a path');
const ref = args.filter((_, i) => i !== li && i !== li + 1)[0] ?? 'main';

let sha;
let readJson;
let readImage;
if (local) {
  sha = execFileSync('git', ['-C', local, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  console.log(`using local checkout ${local} @ ${sha}`);
  readJson = async (p) => JSON.parse(await readFile(join(local, 'data', `${p}.json`), 'utf8'));
  readImage = async (p) => readFile(join(local, 'images', p)).catch(() => null);
} else {
  const get = async (url, type = 'json') => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status} ${r.statusText}: ${url}`);
    return type === 'json' ? r.json() : Buffer.from(await r.arrayBuffer());
  };
  ({ sha } = await get(`https://api.github.com/repos/${REPO}/commits/${encodeURIComponent(ref)}`));
  const raw = (p) => `https://raw.githubusercontent.com/${REPO}/${sha}/${p}`;
  readJson = (p) => get(raw(`data/${p}.json`));
  readImage = async (p) => {
    const r = await fetch(raw(`images/${p}`));
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`${r.status} ${r.statusText}: images/${p}`);
    return Buffer.from(await r.arrayBuffer());
  };
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

async function load(type) {
  const [entities, ja, aliases] = await Promise.all([
    readJson(`entities/${type}`),
    readJson(`i18n/ja/${type}`).catch(() => ({})),
    type === 'realms' ? {} : readJson(`aliases/${type}`).catch(() => ({})),
  ]);
  const ids = Object.keys(entities).sort();
  if (!ids.length) throw new Error(`no ${type} found`);
  return ids.map((id) => {
    const { name, realm } = entities[id];
    if (!SLUG.test(id) || id.length > 64 || !name) throw new Error(`bad ${type} record: ${id}`);
    if (!ja[id]) console.warn(`warning: no Japanese name for ${type}/${id}`);
    const a = aliases[id] ?? {};
    return { id, name, ja: ja[id], realm, aliases: [...(a.aliases ?? []), ...(a.abbreviations ?? [])] };
  });
}

const [rawKillers, rawMaps, rawRealms] = await Promise.all([load('killers'), load('maps'), load('realms')]);
const realmIds = new Set(rawRealms.map((r) => r.id));
for (const m of rawMaps) if (!realmIds.has(m.realm)) throw new Error(`map ${m.id}: unknown realm ${m.realm}`);

await mkdir(IMG_DIR, { recursive: true });
const existing = new Set(await readdir(IMG_DIR));
let written = 0;
let reused = 0;

async function image(prefix, srcPath, slug, resize) {
  const src = await readImage(srcPath);
  if (!src) {
    console.warn(`warning: missing image ${srcPath}`);
    return null;
  }
  const buf = await sharp(src).resize(resize).webp({ quality: QUALITY }).toBuffer();
  const hash = createHash('sha1').update(buf).digest('hex').slice(0, 8);
  const file = `${prefix}-${slug}.${hash}.webp`;
  if (existing.has(file)) reused++;
  else {
    await writeFile(new URL(file, IMG_DIR), buf);
    existing.add(file);
    written++;
  }
  return `/roster/${file}`;
}

const killers = [];
for (const k of rawKillers) {
  const portrait = await image('k', `killers/portrait/${k.id}.webp`, k.id, { height: PORTRAIT_HEIGHT, withoutEnlargement: true });
  const icon = await image('ki', `killers/icon/${k.id}.webp`, k.id, { width: ICON_SIZE, height: ICON_SIZE, withoutEnlargement: true });
  killers.push({ id: k.id, name: k.name, ...(k.ja ? { ja: k.ja } : {}), aliases: k.aliases, portrait, icon });
}
const maps = [];
for (const m of rawMaps) {
  const img = await image('m', `maps/${m.id}.webp`, m.id, { width: MAP_WIDTH, withoutEnlargement: true });
  maps.push({ id: m.id, name: m.name, ...(m.ja ? { ja: m.ja } : {}), realm: m.realm, aliases: m.aliases, image: img });
}
const realms = rawRealms.map((r) => ({ id: r.id, name: r.name, ...(r.ja ? { ja: r.ja } : {}) }));

const old = await readFile(OUT, 'utf8').then(JSON.parse, () => ({}));
for (const [type, now] of Object.entries({ killers, maps, realms })) {
  const before = new Set((old[type] ?? []).map((x) => x.id));
  const after = new Set(now.map((x) => x.id));
  const added = [...after].filter((x) => !before.has(x));
  const removed = [...before].filter((x) => !after.has(x));
  console.log(`${type}: ${now.length} (+${added.length} −${removed.length})`, ...(before.size ? [...added.map((x) => `+${x}`), ...removed.map((x) => `−${x}`)] : []));
}
console.log(`images: ${written} written, ${reused} reused (older files are never deleted)`);

await writeFile(OUT, `${JSON.stringify({ source: `https://github.com/${REPO}`, commit: sha, killers, maps, realms }, null, 2)}\n`);
