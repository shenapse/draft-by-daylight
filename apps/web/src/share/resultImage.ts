// Draws a finished draft as a PNG to post on social media: the sets, a 2-lane draft timeline,
// the killer pool they came from and the text draft log, each as the viewer chooses. Canvas 2D
// only, so it needs no library. Text comes from describe.ts, so the image says what the result page says, in the
// viewer's language. Participant names never appear, except as the sides' own names.
import { finalDraftEntries, mapsOf, type DraftHistoryEntry, type DraftSet, type RoomHistoryEntry, type RosterIndex, type TeamSlot } from '@pb/core';
import {
  buildResultPool,
  buildResultTimeline,
  isKillerStep,
  isPickLike,
  isTeamMapStep,
  packTimelineRows,
  type ResultPoolItem,
  type ResultTimelineItem,
} from '../result/model';
import { describeDraftEntry, fmtDateTime, mapName, teamName, type DescribeCtx } from '../room/describe';

/** What the viewer can show or leave out. The room and side names and each set's killer always show. */
export const RESULT_IMAGE_ITEMS = ['timeline', 'pool', 'log', 'date', 'map', 'side', 'link'] as const;
export type ResultImageItem = (typeof RESULT_IMAGE_ITEMS)[number];
export type ResultImageItems = Readonly<Record<ResultImageItem, boolean>>;

export interface ResultImageInput {
  d: DescribeCtx;
  title: string;
  completedAt: number;
  sets: readonly DraftSet[];
  history: readonly RoomHistoryEntry[];
  /** The shared result's link, shown in the footer. */
  url: string | null;
}

/** The items this result has something to show for. */
export function availableImageItems(input: ResultImageInput): ResultImageItem[] {
  const entries = finalDraftEntries(input.history);
  const has: ResultImageItems = {
    timeline: entries.length > 0,
    pool: input.d.ruleset.pool.length > 0,
    log: entries.length > 0,
    date: true,
    map: input.sets.some((s) => s.map) || input.d.ruleset.pool.some((k) => mapsOf(input.d.ruleset.killerMaps, k).length > 0),
    side: input.sets.some((s) => s.killerFirst),
    link: !!input.url,
  };
  return RESULT_IMAGE_ITEMS.filter((i) => has[i]);
}

// ----------------------------------------------------------------------------- look

/** Logical width; the PNG is drawn at SCALE times this. 16:9 at the minimum height. */
export const IMAGE_WIDTH = 1200;
const MIN_HEIGHT = 675;
const SCALE = 2;
const PAD = 48;
const CONTENT = IMAGE_WIDTH - PAD * 2;

// Same values as the theme in styles.css.
const C = {
  bg: '#0f1115',
  surface: '#171a21',
  surface2: '#1f232c',
  surface3: '#282d38',
  border: 'rgba(255,255,255,0.12)',
  borderStrong: 'rgba(255,255,255,0.24)',
  fg: '#e8eaee',
  fgSoft: '#c4c9d4',
  muted: '#9aa1ad',
  faint: '#6b7280',
  team1: '#3b9eff',
  team2: '#ff8a3d',
  ban: '#e5484d',
  banStrong: '#c9353b',
  banBorder: 'rgba(229,72,77,0.52)',
  pick: '#30a46c',
  pickText: '#6fdca6',
  warn: '#f5d90a',
};
// The pages' fonts (styles.css), then the same fallbacks.
const FONT_FAMILY = `'Plus Jakarta Sans Variable', 'Zen Kaku Gothic New', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Noto Sans JP', 'Yu Gothic', 'Meiryo', ui-sans-serif, system-ui, sans-serif`;

const teamColor = (s: TeamSlot | null | undefined) => (s === 'team1' ? C.team1 : s === 'team2' ? C.team2 : C.muted);
/** What 600 is drawn at. Japanese uses medium, as the pages do (styles.css): where a font has no
 *  semibold the browser draws bold. Set before each paint. */
let semibold = 600;
const font = (px: number, weight = 400) => `${weight === 600 ? semibold : weight} ${px}px ${FONT_FAMILY}`;

// ----------------------------------------------------------------------------- entry point

/** Draw the image and return it as a PNG. */
export async function renderResultImage(input: ResultImageInput, items: ResultImageItems): Promise<Blob> {
  const canvas = await drawResultImage(input, items);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
}

export async function drawResultImage(input: ResultImageInput, items: ResultImageItems): Promise<HTMLCanvasElement> {
  await document.fonts?.ready;
  const model = buildModel(input, items);
  const images = await loadImages(model, input.d.roster);
  await loadFonts(input.d.lang, (ctx) => paint(ctx, model, images, true, MIN_HEIGHT));
  // Lay out once on a scratch context to learn the height, then draw for real.
  // Both paints run without a pause in between, so another render cannot change this under them.
  semibold = input.d.lang === 'ja' ? 500 : 600;
  const probe = document.createElement('canvas').getContext('2d')!;
  const height = Math.max(MIN_HEIGHT, paint(probe, model, images, false));
  const canvas = document.createElement('canvas');
  canvas.width = IMAGE_WIDTH * SCALE;
  canvas.height = Math.ceil(height) * SCALE;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);
  paint(ctx, model, images, true, height);
  return canvas;
}

/**
 * A canvas draws text with what is loaded at that moment, and the pages' fonts come in pieces
 * that the browser fetches only for characters a page has shown. So `run` paints once on a
 * scratch context to collect the image's text by weight, and the pieces for it are loaded before
 * the real passes. A piece that fails to load leaves that text in a fallback font.
 */
async function loadFonts(lang: DescribeCtx['lang'], run: (ctx: CanvasRenderingContext2D) => void): Promise<void> {
  if (!document.fonts?.load) return;
  // The Japanese font's rules are loaded apart from the page's first paint (main.tsx).
  await import('../fonts-ja.css').catch(() => {});
  const ctx = document.createElement('canvas').getContext('2d')!;
  const chars = new Map<string, Set<string>>();
  const note = (text: string) => {
    // The context gives the font back as "600 15px …", "bold 24px …" or, for regular, "15px …".
    const w = /^(\d+|bold)\s/.exec(ctx.font)?.[1] ?? '400';
    const weight = w === 'bold' ? '700' : w;
    let set = chars.get(weight);
    if (!set) chars.set(weight, (set = new Set()));
    for (const ch of text) set.add(ch);
  };
  const fill = ctx.fillText.bind(ctx);
  const measure = ctx.measureText.bind(ctx);
  ctx.fillText = (text: string, x: number, y: number, max?: number) => {
    note(text);
    fill(text, x, y, max);
  };
  ctx.measureText = (text: string) => {
    note(text);
    return measure(text);
  };
  semibold = lang === 'ja' ? 500 : 600;
  run(ctx);
  await Promise.all([...chars].map(([weight, set]) => document.fonts.load(`${weight} 16px ${FONT_FAMILY}`, [...set].join('')).catch(() => {})));
}

// ----------------------------------------------------------------------------- data

type TimelineItem = ResultTimelineItem;
type PoolItem = ResultPoolItem;

interface LogItem {
  n: number;
  text: string;
  /** Marker color: the team the entry is about, or neutral. */
  team: TeamSlot | null;
  kind: 'ban' | 'pick' | 'toss' | 'other';
}

/** Only what the image shows: an item left out is empty here. */
interface Model {
  d: DescribeCtx;
  title: string;
  date: string;
  sets: readonly DraftSet[];
  timeline: TimelineItem[];
  pool: PoolItem[];
  log: LogItem[];
  url: string | null;
}

function logTeam(e: DraftHistoryEntry): TeamSlot | null {
  switch (e.type) {
    case 'toss':
      return e.winner;
    case 'first':
      return e.team;
    case 'side':
      return e.killerFirst;
    case 'ban':
    case 'pick':
    case 'lastKiller':
    case 'mapBan':
    case 'mapPick':
      return e.team;
    case 'override':
      return e.killerFirst ?? null;
    default:
      return null;
  }
}

/** The entries without anything about starting sides. */
function withoutSides(entries: readonly DraftHistoryEntry[]): DraftHistoryEntry[] {
  return entries.flatMap((e) => {
    if (e.type === 'side' || (e.type === 'toss' && e.purpose === 'side')) return [];
    if (e.type === 'override' && e.killerFirst) return e.killer ? [{ ...e, killerFirst: undefined }] : [];
    return [e];
  });
}

/** The entries without anything about maps. */
const withoutMaps = (entries: readonly DraftHistoryEntry[]): DraftHistoryEntry[] =>
  entries.filter((e) => e.type !== 'mapBan' && e.type !== 'mapPick' && e.type !== 'mapAuto');

function buildModel(input: ResultImageInput, items: ResultImageItems): Model {
  const { d } = input;
  const all = finalDraftEntries(input.history);
  const sided = items.side ? all : withoutSides(all);
  const entries = items.map ? sided : withoutMaps(sided);
  const timeline = buildResultTimeline(d, entries);
  return {
    d,
    title: input.title,
    date: items.date ? fmtDateTime(d.lang, input.completedAt) : '',
    sets: input.sets.map((s) => ({ ...s, map: items.map ? s.map : null, killerFirst: items.side ? s.killerFirst : null })),
    timeline: items.timeline ? timeline : [],
    pool: items.pool ? buildResultPool(d, entries, input.sets, timeline).map((p) => (items.map ? p : { ...p, maps: [] })) : [],
    log: (items.log ? entries : []).map((e, i) => ({
      n: i + 1,
      text: describeDraftEntry(d, e),
      team: e.type === 'ban' && e.random ? null : logTeam(e),
      kind: e.type === 'ban' || e.type === 'mapBan' ? 'ban' : e.type === 'pick' || e.type === 'lastKiller' || e.type === 'mapPick' ? 'pick' : e.type === 'toss' ? 'toss' : 'other',
    })),
    url: items.link ? input.url : null,
  };
}

// ----------------------------------------------------------------------------- images

interface Images {
  /** Killer art for set cards: the tall portrait, else the square icon. */
  portrait: Map<string, HTMLImageElement>;
  /** Square killer icons for the timeline and the pool. */
  icon: Map<string, HTMLImageElement>;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Load every image the drawing needs. A missing image falls back to a placeholder. */
async function loadImages(m: Model, roster: RosterIndex): Promise<Images> {
  const out: Images = { portrait: new Map(), icon: new Map() };
  const jobs: Promise<void>[] = [];
  const add = (target: Map<string, HTMLImageElement>, key: string, src: string | null | undefined) => {
    if (!src || target.has(key)) return;
    jobs.push(loadImage(src).then((img) => void (img && target.set(key, img))));
  };
  for (const s of m.sets) {
    if (s.killer) {
      const k = roster.killer(s.killer);
      add(out.portrait, s.killer, k?.portrait || k?.icon);
    }
  }
  for (const item of m.timeline) {
    if (item.killer) {
      const k = roster.killer(item.killer);
      add(out.icon, item.killer, k?.icon || k?.portrait);
    }
  }
  for (const p of m.pool) {
    const k = roster.killer(p.killer);
    add(out.icon, p.killer, k?.icon || k?.portrait);
  }
  await Promise.all(jobs);
  return out;
}

// ----------------------------------------------------------------------------- text helpers

/** `s` cut with an ellipsis to fit `max` in the current font. */
function fit(ctx: CanvasRenderingContext2D, s: string, max: number): string {
  if (ctx.measureText(s).width <= max) return s;
  const chars = [...s];
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(chars.slice(0, mid).join('') + '…').width <= max) lo = mid;
    else hi = mid - 1;
  }
  return chars.slice(0, lo).join('').trimEnd() + '…';
}

/** Characters that must not start a line in Japanese. */
const NO_LINE_START = new Set([...'、。，．）」』】〉》・ーぁぃぅぇぉっゃゅょァィゥェォッャュョ!?！？),.:;']);

/** Characters that must not end a line. */
const NO_LINE_END = new Set([...'（「『【〈《([“‘']);

/** Japanese and other full-width characters: a line may break before or after any of them. */
const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;

/** Whether a line may break between `prev` and `ch`. */
function canBreak(prev: string, ch: string): boolean {
  if (NO_LINE_START.has(ch) || NO_LINE_END.has(prev) || ch === ' ') return false;
  return prev === ' ' || CJK.test(prev) || CJK.test(ch);
}

/** Index in `line` where the last allowed break falls (the next line starts there), or 0 for none. */
function lastBreak(line: readonly string[]): number {
  for (let i = line.length - 1; i > 0; i--) if (canBreak(line[i - 1]!, line[i]!)) return i;
  return 0;
}

/**
 * Break `s` into lines no wider than `max`, at the last place that fits: after a space, or next to
 * a Japanese character. A run with no such place (a long URL) breaks between any two characters.
 */
export function wrap(ctx: CanvasRenderingContext2D, s: string, max: number): string[] {
  const lines: string[] = [];
  let line: string[] = [];
  for (const ch of s) {
    line.push(ch);
    if (line.length < 2 || ctx.measureText(line.join('')).width <= max) continue;
    const at = lastBreak(line);
    const rest = at > 0 ? line.slice(at) : [line.pop()!];
    if (at > 0) line = line.slice(0, at);
    lines.push(line.join('').trimEnd());
    line = rest;
  }
  if (line.length) lines.push(line.join('').trimEnd());
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Draw `img` to cover the box, keeping its aspect ratio. `ay` places the crop: 0 top, 0.5 middle. */
function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, ay = 0.5) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / s;
  const sh = h / s;
  const sx = (img.naturalWidth - sw) / 2;
  const sy = (img.naturalHeight - sh) * ay;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

/** Two letters for a killer without an image ("The Nurse" → "NU"). */
function initials(name: string): string {
  return name.replace(/^The\s+/i, '').slice(0, 2).toUpperCase();
}

// ----------------------------------------------------------------------------- painting

/**
 * Lays out and (when `draw`) paints the whole image. Returns the height used, so a first pass
 * without drawing sizes the canvas.
 */
function paint(ctx: CanvasRenderingContext2D, m: Model, img: Images, draw: boolean, height = 0): number {
  const { d } = m;
  const t = d.t;
  ctx.textBaseline = 'alphabetic';
  // As on the pages (styles.css): the font's own spaces are narrow. Browsers without it keep them.
  ctx.wordSpacing = '0.08em';

  if (draw) {
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, IMAGE_WIDTH, height);
    // Team colors glowing in from the two top corners, and a band along the top edge.
    for (const [x, color] of [
      [0, 'rgba(59,158,255,0.16)'],
      [IMAGE_WIDTH, 'rgba(255,138,61,0.16)'],
    ] as const) {
      const g = ctx.createRadialGradient(x, 0, 0, x, 0, 520);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, IMAGE_WIDTH, 520);
    }
    const band = ctx.createLinearGradient(0, 0, IMAGE_WIDTH, 0);
    band.addColorStop(0, C.team1);
    band.addColorStop(1, C.team2);
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, IMAGE_WIDTH, 6);
  }

  // Header: app and page name, date, room title, teams.
  let y = PAD - 4;
  ctx.font = font(15, 600);
  const dateW = ctx.measureText(m.date).width;
  if (draw) {
    ctx.fillStyle = C.muted;
    ctx.textAlign = 'left';
    ctx.fillText(fit(ctx, `${t('app.name')} · ${t('result.title')}`, CONTENT - dateW - 24), PAD, y);
    ctx.textAlign = 'right';
    ctx.fillText(m.date, PAD + CONTENT, y);
    ctx.textAlign = 'left';
  }
  y += 44;
  ctx.font = font(34, 700);
  if (draw) {
    ctx.fillStyle = C.fg;
    ctx.fillText(fit(ctx, m.title, CONTENT), PAD, y);
  }
  y += 40;
  paintTeams(ctx, d, PAD, y, draw);
  y += 28;

  y = paintSets(ctx, m, img, y, draw);
  y = paintTimeline(ctx, m, img, y + 22, draw);
  y = paintPool(ctx, m, img, y + 22, draw);
  if (m.log.length) y = paintLog(ctx, m, y + 22, draw);

  // Footer: the result's link, pinned to the bottom when the image is taller than its content.
  const baseline = Math.max(y + 30, height - 24);
  if (draw && m.url) {
    ctx.font = font(15, 500);
    ctx.fillStyle = C.faint;
    ctx.textAlign = 'right';
    ctx.fillText(fit(ctx, m.url, CONTENT), PAD + CONTENT, baseline);
    ctx.textAlign = 'left';
  }
  return baseline + 24;
}

/** "■ Team A  vs  Team B ■" in team colors, each name cut to fit half the width. */
function paintTeams(ctx: CanvasRenderingContext2D, d: DescribeCtx, x: number, y: number, draw: boolean) {
  if (!draw) return;
  const vs = '  vs  ';
  ctx.font = font(20, 500);
  const vsW = ctx.measureText(vs).width;
  ctx.font = font(24, 700);
  const half = (CONTENT - vsW) / 2 - 24;
  const a = fit(ctx, teamName(d, 'team1'), half);
  const b = fit(ctx, teamName(d, 'team2'), half);
  let cx = x;
  for (const [slot, name] of [
    ['team1', a],
    ['team2', b],
  ] as const) {
    ctx.fillStyle = teamColor(slot);
    ctx.beginPath();
    ctx.roundRect(cx, y - 18, 14, 18, 3);
    ctx.fill();
    cx += 22;
    ctx.fillText(name, cx, y);
    cx += ctx.measureText(name).width;
    if (slot === 'team1') {
      ctx.fillStyle = C.muted;
      ctx.font = font(20, 500);
      ctx.fillText(vs, cx, y);
      cx += vsW;
      ctx.font = font(24, 700);
    }
  }
}

// ---- section header

function sectionTitle(ctx: CanvasRenderingContext2D, text: string, y: number, draw: boolean, rightReserve = 0): number {
  if (draw) {
    const label = text.toUpperCase();
    ctx.font = font(14, 700);
    ctx.fillStyle = C.muted;
    ctx.fillText(label, PAD, y + 14);
    const labelW = ctx.measureText(label).width;
    const lineX = PAD + labelW + 12;
    const lineEnd = PAD + CONTENT - (rightReserve > 0 ? rightReserve + 14 : 0);
    if (lineEnd > lineX + 12) {
      ctx.fillStyle = C.border;
      ctx.fillRect(lineX, y + 9, lineEnd - lineX, 1);
    }
  }
  return y + 24;
}

// ---- sets

const CARD_MAX_W = 188;
/** With no section below them, the sets fill the image. */
const CARD_MAX_W_ALONE = 312;
const CARD_GAP = 14;
/** Art height / card width: above 1 keeps the killer art portrait-shaped. */
const SET_ART_RATIO = 1.2;

function setColumns(n: number): number {
  if (n <= 5) return Math.max(1, n);
  const rows = Math.ceil(n / 5);
  return Math.ceil(n / rows);
}

/** Space left and right of a card's text. */
const CARD_TEXT_PAD = 12;
/** Height of one text row, and of each further line of a map name. */
const CARD_ROW_H = 20;
const CARD_WRAP_H = 17;

/** The set's map name in full, in as many lines as the card needs. Leaves the font set for drawing them. */
function setMapLines(ctx: CanvasRenderingContext2D, d: DescribeCtx, s: DraftSet, cardW: number): string[] {
  const map = mapName(d, s.map);
  ctx.font = font(13, 600);
  return map ? wrap(ctx, map, cardW - CARD_TEXT_PAD * 2) : [];
}

/** Text height of every card: that of the set with the most to say, so the cards line up. */
function setCardTextHeight(ctx: CanvasRenderingContext2D, m: Model, cardW: number): number {
  const heights = m.sets.map((s) => {
    const mapLines = setMapLines(ctx, m.d, s, cardW).length;
    const rows = (mapLines ? 1 : 0) + (s.killerFirst ? 1 : 0) + (s.overridden ? 1 : 0);
    return rows * CARD_ROW_H + Math.max(0, mapLines - 1) * CARD_WRAP_H;
  });
  const max = Math.max(0, ...heights);
  return max === 0 ? 0 : 12 + max;
}

function paintSets(ctx: CanvasRenderingContext2D, m: Model, img: Images, top: number, draw: boolean): number {
  const n = m.sets.length;
  if (!n) return top;
  const cols = setColumns(n);
  const alone = !m.timeline.length && !m.pool.length && !m.log.length;
  const cardW = Math.min(alone ? CARD_MAX_W_ALONE : CARD_MAX_W, (CONTENT - CARD_GAP * (cols - 1)) / cols);
  // Square-to-tall art box so the killer portrait is never squashed into a wide strip.
  const artH = Math.round(cardW * SET_ART_RATIO);
  const textH = setCardTextHeight(ctx, m, cardW);
  const cardH = artH + textH;
  const rows = Math.ceil(n / cols);
  if (draw) {
    m.sets.forEach((s, i) => {
      const row = Math.floor(i / cols);
      const inRow = row === rows - 1 ? n - row * cols : cols;
      const rowW = inRow * cardW + (inRow - 1) * CARD_GAP;
      const x = PAD + (CONTENT - rowW) / 2 + (i - row * cols) * (cardW + CARD_GAP);
      paintSetCard(ctx, m, img, s, x, top + row * (cardH + CARD_GAP), cardW, artH, textH);
    });
  }
  return top + rows * cardH + (rows - 1) * CARD_GAP;
}

function paintSetCard(ctx: CanvasRenderingContext2D, m: Model, img: Images, s: DraftSet, x: number, y: number, w: number, artH: number, textH: number) {
  const { d } = m;
  const t = d.t;
  const h = artH + textH;
  ctx.save();
  roundRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = C.surface2;
  ctx.fill();
  ctx.clip();

  // Art: the killer on a plain ground, fading into the card.
  ctx.fillStyle = C.surface3;
  ctx.fillRect(x, y, w, artH);
  const portrait = s.killer ? img.portrait.get(s.killer) : undefined;
  if (portrait) {
    // Portraits are tall, full-body cutouts: keep the head and shoulders.
    cover(ctx, portrait, x + w * 0.06, y + 5, w * 0.88, artH - 5, portrait.naturalHeight > portrait.naturalWidth * 1.2 ? 0.04 : 0.35);
  } else {
    ctx.fillStyle = C.muted;
    ctx.font = font(Math.round(w / 5), 700);
    ctx.textAlign = 'center';
    ctx.fillText(s.killer ? initials(d.roster.killer(s.killer)?.name ?? s.killer) : '—', x + w / 2, y + artH / 2 + w / 14);
    ctx.textAlign = 'left';
  }
  if (textH > 0) {
    const fade = ctx.createLinearGradient(0, y + artH * 0.7, 0, y + artH);
    fade.addColorStop(0, 'rgba(31,35,44,0)');
    fade.addColorStop(1, C.surface2);
    ctx.fillStyle = fade;
    ctx.fillRect(x, y, w, artH);
  }

  // Top stripe in the picking team's color (identifies the picking team without a text label).
  ctx.fillStyle = teamColor(s.pickedBy);
  ctx.fillRect(x, y, w, 5);

  // "Set 1" tag.
  ctx.font = font(11.5, 700);
  const tag = t('room.setN', { n: s.index + 1 });
  const tagW = ctx.measureText(tag).width + 12;
  roundRect(ctx, x + 8, y + 12, tagW, 20, 5);
  ctx.fillStyle = 'rgba(15,17,21,0.84)';
  ctx.fill();
  ctx.fillStyle = C.fg;
  ctx.fillText(tag, x + 14, y + 26);

  // Map and starting side (killer name omitted for a compact card).
  if (textH > 0) {
    const tx = x + CARD_TEXT_PAD;
    const tw = w - CARD_TEXT_PAD * 2;
    let ty = y + artH + 17;
    const mapLines = setMapLines(ctx, d, s, w);
    if (mapLines.length) {
      ctx.fillStyle = C.fgSoft;
      mapLines.forEach((line, i) => ctx.fillText(line, tx, ty + i * CARD_WRAP_H));
      ty += CARD_ROW_H + (mapLines.length - 1) * CARD_WRAP_H;
    }
    if (s.killerFirst) {
      ctx.font = font(11.5, 500);
      ctx.fillStyle = C.faint;
      const label = t('room.set.killerFirstLabel');
      ctx.fillText(label, tx, ty);
      const lw = ctx.measureText(label).width + 5;
      ctx.font = font(12.5, 700);
      ctx.fillStyle = teamColor(s.killerFirst);
      ctx.fillText(fit(ctx, teamName(d, s.killerFirst), tw - lw), tx + lw, ty);
      ty += CARD_ROW_H;
    }
    if (s.overridden) {
      ctx.font = font(11, 600);
      ctx.fillStyle = C.warn;
      ctx.fillText(fit(ctx, `* ${t('room.set.overridden')}`, tw), tx, ty);
    }
  }
  ctx.restore();

  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1;
  roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 10);
  ctx.stroke();
}

// ---- draft timeline (2-lane Dota-style strip matching Sequence.tsx)

const TL_LEGEND_W = 156;
const TL_PAD_X = 14;
const TL_PAD_Y = 12;
const TL_LANE_H = 62;
const TL_AXIS_H = 30;
const TL_ROW_H = TL_PAD_Y * 2 + TL_LANE_H * 2 + TL_AXIS_H;
const TL_ROW_GAP = 12;
const TL_BAN_SIZE = 48;
const TL_PICK_W = 64;
const TL_PICK_H = 56;
const TL_NODE_GAP = 7;
const TL_PHASE_GAP = 16;

/** Map cards: up to three lines of name behind a ✕ or ✓. */
const TL_MAP_LINE = 15;
const TL_MAP_PAD = 8;
const TL_MAP_MARK_W = 15;
const TL_MAP_TEXT_W = 92;
const TL_MAP_MAX_LINES = 3;

interface MeasuredNode {
  item: TimelineItem;
  w: number;
  phaseBreak: boolean;
  /** Lines of a map card's name. */
  mapLines?: string[];
}

/** The whole name in at most three lines, widening the card for a name that needs it. Leaves the font set. */
function mapCardLines(ctx: CanvasRenderingContext2D, name: string): string[] {
  ctx.font = font(12, 600);
  const words = name.split(/\s+/).filter((s) => !CJK.test(s));
  let max = Math.max(TL_MAP_TEXT_W, ...words.map((s) => ctx.measureText(s).width + 1));
  let lines = wrap(ctx, name, max);
  while (lines.length > TL_MAP_MAX_LINES) lines = wrap(ctx, name, (max += 8));
  return lines;
}

function measureTimelineNode(ctx: CanvasRenderingContext2D, item: TimelineItem): MeasuredNode {
  if (isKillerStep(item.kind)) {
    return { item, w: isPickLike(item.kind) ? TL_PICK_W + 4 : TL_BAN_SIZE + 4, phaseBreak: item.phaseBreak };
  }
  const mapStep = isTeamMapStep(item.kind);
  ctx.font = font(11, 700);
  const dotW = item.team && !mapStep ? 12 : 0;
  const nameW = item.kind === 'mapAuto' ? 6 + ctx.measureText(item.mapName ?? '').width : 0;
  const w = Math.max(48, Math.ceil(ctx.measureText(item.label).width + nameW) + 18 + dotW);
  if (mapStep) {
    const mapLines = mapCardLines(ctx, item.mapName ?? '');
    const textW = Math.max(...mapLines.map((l) => ctx.measureText(l).width));
    return { item, w: Math.max(w, Math.ceil(textW) + TL_MAP_MARK_W + TL_MAP_PAD * 2), phaseBreak: item.phaseBreak, mapLines };
  }
  return { item, w, phaseBreak: item.phaseBreak };
}

function paintTimeline(ctx: CanvasRenderingContext2D, m: Model, img: Images, top: number, draw: boolean): number {
  if (!m.timeline.length) return top - 22;
  const y0 = sectionTitle(ctx, m.d.t('result.image.timeline'), top, draw) + 4;
  const measured = m.timeline.map((item) => measureTimelineNode(ctx, item));
  const trackW = CONTENT - TL_LEGEND_W - TL_PAD_X * 2;
  const rows = packTimelineRows(measured, trackW, TL_NODE_GAP, TL_PHASE_GAP);

  if (draw) {
    rows.forEach((row, ri) => {
      paintTimelineRow(ctx, m, img, row, PAD, y0 + ri * (TL_ROW_H + TL_ROW_GAP));
    });
  }
  return y0 + rows.length * TL_ROW_H + (rows.length - 1) * TL_ROW_GAP;
}

function paintTimelineRow(ctx: CanvasRenderingContext2D, m: Model, img: Images, row: readonly MeasuredNode[], x: number, y: number) {
  const { d } = m;
  const { t } = d;
  const topLaneY = y + TL_PAD_Y;
  const axisY = topLaneY + TL_LANE_H;
  const axisMidY = axisY + TL_AXIS_H / 2;
  const botLaneY = axisY + TL_AXIS_H;

  // Row surface container
  roundRect(ctx, x, y, CONTENT, TL_ROW_H, 10);
  ctx.fillStyle = C.surface;
  ctx.fill();
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Left team legend
  const legendRight = x + TL_LEGEND_W;
  ctx.fillStyle = C.border;
  ctx.fillRect(legendRight, y + 1, 1, TL_ROW_H - 2);

  const legendPad = 14;
  const legendTextW = TL_LEGEND_W - legendPad * 2 - 20;
  // Team 1 (top lane)
  ctx.fillStyle = C.team1;
  roundRect(ctx, x + legendPad, topLaneY + TL_LANE_H / 2 - 6.5, 13, 13, 3);
  ctx.fill();
  ctx.font = font(14, 700);
  ctx.fillText(fit(ctx, teamName(d, 'team1'), legendTextW), x + legendPad + 19, topLaneY + TL_LANE_H / 2 + 5);

  // Center axis label ("ORDER")
  ctx.font = font(10.5, 600);
  ctx.fillStyle = C.faint;
  ctx.fillText(t('room.seq.order').toUpperCase(), x + legendPad, axisMidY + 4);

  // Team 2 (bottom lane)
  ctx.fillStyle = C.team2;
  roundRect(ctx, x + legendPad, botLaneY + TL_LANE_H / 2 - 6.5, 13, 13, 3);
  ctx.fill();
  ctx.font = font(14, 700);
  ctx.fillText(fit(ctx, teamName(d, 'team2'), legendTextW), x + legendPad + 19, botLaneY + TL_LANE_H / 2 + 5);

  // Track center axis line
  const trackX = legendRight + TL_PAD_X;
  const trackEnd = x + CONTENT - TL_PAD_X;
  ctx.fillStyle = C.border;
  ctx.fillRect(trackX, Math.round(axisMidY), trackEnd - trackX, 1);

  // Nodes
  let cx = trackX;
  for (let i = 0; i < row.length; i++) {
    const node = row[i]!;
    if (i > 0) {
      cx += TL_NODE_GAP;
      if (node.phaseBreak) {
        const divX = cx + Math.floor(TL_PHASE_GAP / 2);
        ctx.fillStyle = C.borderStrong;
        ctx.fillRect(divX, y + 10, 1, TL_ROW_H - 20);
        cx += TL_PHASE_GAP;
      }
    }
    paintTimelineNode(ctx, m, img, node, cx, topLaneY, axisMidY, botLaneY);
    cx += node.w;
  }
}

function paintTimelineNode(
  ctx: CanvasRenderingContext2D,
  m: Model,
  img: Images,
  { item, w, mapLines }: MeasuredNode,
  x: number,
  topLaneY: number,
  axisMidY: number,
  botLaneY: number,
) {
  const midX = x + w / 2;
  const killerStep = isKillerStep(item.kind);
  const laneSlot = killerStep && item.team !== null ? item.team : null;

  if (laneSlot) {
    const laneY = laneSlot === 'team1' ? topLaneY : botLaneY;
    const isPick = isPickLike(item.kind);
    const slotW = isPick ? TL_PICK_W : TL_BAN_SIZE;
    const slotH = isPick ? TL_PICK_H : TL_BAN_SIZE;
    const sx = midX - slotW / 2;
    const sy = laneY + (TL_LANE_H - slotH) / 2;

    // Connector tick from slot to center axis
    ctx.fillStyle = isPick ? C.pick : C.borderStrong;
    if (laneSlot === 'team1') {
      ctx.fillRect(midX - 0.75, sy + slotH, 1.5, axisMidY - (sy + slotH) - 7);
    } else {
      ctx.fillRect(midX - 0.75, axisMidY + 7, 1.5, sy - (axisMidY + 7));
    }

    // Slot icon
    if (isPick) {
      paintTimelinePickSlot(ctx, m, img, item.killer, sx, sy, slotW, slotH);
    } else {
      paintTimelineBanSlot(ctx, m, img, item.killer, sx, sy, slotW, slotH, false);
    }

    // Step number on center axis
    if (item.orderNum !== undefined) {
      const numStr = String(item.orderNum);
      ctx.font = font(11, 700);
      const nw = ctx.measureText(numStr).width + 10;
      ctx.fillStyle = C.surface;
      ctx.fillRect(midX - nw / 2, axisMidY - 8, nw, 16);
      ctx.fillStyle = C.faint;
      ctx.textAlign = 'center';
      ctx.fillText(numStr, midX, axisMidY + 4);
      ctx.textAlign = 'left';
    }
    return;
  }

  // Center-axis killer step (random ban or unassigned last killer)
  if (killerStep) {
    if (isPickLike(item.kind)) {
      const sw = 58;
      const sh = 48;
      paintTimelinePickSlot(ctx, m, img, item.killer, midX - sw / 2, axisMidY - sh / 2, sw, sh);
    } else {
      const sz = 44;
      paintTimelineBanSlot(ctx, m, img, item.killer, midX - sz / 2, axisMidY - sz / 2, sz, sz, true);
    }
    return;
  }

  // A team's map ban or pick: the map's name in its lane, what was done on the axis below.
  if (mapLines && item.team) {
    const top = item.team === 'team1';
    const picked = item.kind === 'mapPick';
    const cardH = mapLines.length * TL_MAP_LINE + 10;
    const sy = (top ? topLaneY : botLaneY) + (TL_LANE_H - cardH) / 2;
    ctx.fillStyle = picked ? C.pick : C.borderStrong;
    if (top) ctx.fillRect(midX - 0.75, sy + cardH, 1.5, axisMidY - (sy + cardH));
    else ctx.fillRect(midX - 0.75, axisMidY, 1.5, sy - axisMidY);
    roundRect(ctx, x + 0.5, sy, w - 1, cardH, 7);
    ctx.fillStyle = C.surface2;
    ctx.fill();
    ctx.strokeStyle = picked ? C.pick : C.banBorder;
    ctx.lineWidth = picked ? 2.5 : 1.25;
    ctx.stroke();
    ctx.font = font(12, 900);
    ctx.fillStyle = picked ? C.pickText : C.ban;
    ctx.fillText(picked ? '✓' : '✕', x + TL_MAP_PAD, sy + cardH / 2 + 4.5);
    ctx.font = font(12, 600);
    ctx.fillStyle = picked ? C.fg : C.fgSoft;
    mapLines.forEach((l, i) => ctx.fillText(l, x + TL_MAP_PAD + TL_MAP_MARK_W, sy + 16 + i * TL_MAP_LINE));
  }

  // Non-killer event pill (toss, rights, first, side, map, override)
  const pillH = 24;
  const py = axisMidY - pillH / 2;
  roundRect(ctx, x, py, w, pillH, 12);
  ctx.fillStyle = C.surface3;
  ctx.fill();
  ctx.strokeStyle = item.kind === 'mapAuto' ? C.pick : C.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  let tx = x + 9;
  if (item.team && !mapLines) {
    ctx.fillStyle = teamColor(item.team);
    ctx.beginPath();
    ctx.arc(tx + 4, axisMidY, 4, 0, Math.PI * 2);
    ctx.fill();
    tx += 12;
  }
  ctx.font = font(11, 700);
  ctx.fillStyle = C.muted;
  if (mapLines) tx = midX - ctx.measureText(item.label).width / 2;
  ctx.fillText(item.label, tx, axisMidY + 4);
  if (item.kind === 'mapAuto') {
    tx += ctx.measureText(item.label).width + 6;
    ctx.fillStyle = C.fg;
    ctx.fillText(item.mapName ?? '', tx, axisMidY + 4);
  }
}

function paintTimelinePickSlot(
  ctx: CanvasRenderingContext2D,
  m: Model,
  img: Images,
  killer: string | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const icon = killer ? img.icon.get(killer) : undefined;
  ctx.save();
  roundRect(ctx, x, y, w, h, 8);
  ctx.fillStyle = C.surface2;
  ctx.fill();
  ctx.clip();
  if (icon) {
    cover(ctx, icon, x, y, w, h);
  } else if (killer) {
    ctx.fillStyle = C.muted;
    ctx.font = font(16, 700);
    ctx.textAlign = 'center';
    ctx.fillText(initials(m.d.roster.killer(killer)?.name ?? killer), x + w / 2, y + h / 2 + 6);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  ctx.strokeStyle = C.pick;
  ctx.lineWidth = 2.5;
  roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 8);
  ctx.stroke();
}

/** Draw a crisp glyph with a dark outline so it stays readable over any portrait without a box. */
function drawOutlinedGlyph(ctx: CanvasRenderingContext2D, glyph: string, x: number, y: number, size: number, color: string) {
  ctx.save();
  ctx.font = font(size, 900);
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(15,17,21,0.92)';
  ctx.strokeText(glyph, x, y);
  ctx.fillStyle = color;
  ctx.fillText(glyph, x, y);
  ctx.restore();
}

/** Ban slot in the timeline: desaturated with face visible, crisp red ✕ in the corner (no box, no slash). */
function paintTimelineBanSlot(
  ctx: CanvasRenderingContext2D,
  m: Model,
  img: Images,
  killer: string | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  random: boolean,
) {
  const icon = killer ? img.icon.get(killer) : undefined;
  ctx.save();
  roundRect(ctx, x, y, w, h, 7);
  ctx.fillStyle = C.surface2;
  ctx.fill();
  ctx.clip();
  if (icon) {
    ctx.globalAlpha = 0.7;
    ctx.filter = 'grayscale(1)';
    cover(ctx, icon, x, y, w, h);
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
  } else if (killer) {
    ctx.fillStyle = C.faint;
    ctx.font = font(14, 700);
    ctx.textAlign = 'center';
    ctx.fillText(initials(m.d.roster.killer(killer)?.name ?? killer), x + w / 2, y + h / 2 + 5);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  ctx.strokeStyle = random ? C.borderStrong : C.banBorder;
  ctx.lineWidth = 1.25;
  roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 7);
  ctx.stroke();

  // Crisp red ✕ (or ⚄ for random ban) in the bottom-right corner without a background box.
  drawOutlinedGlyph(ctx, random ? '⚄' : '✕', x + w - 7, y + h - 3, random ? 13 : 14, random ? C.fg : C.ban);
}

// ---- pool

const POOL_COLS = 12;
/** Wider tiles where killers have maps, so their names fit. */
const POOL_COLS_MAPS = 8;
const POOL_GAP = 8;
const POOL_ICON = 60;
const POOL_LINE = 14;
/** Icon, then up to two lines of name. */
const POOL_TILE_H = POOL_ICON + 12 + POOL_LINE * 2;
/** Space around and between the maps' boxes below the name. */
const POOL_MAP_PAD_X = 6;
const POOL_MAP_PAD_Y = 3;
const POOL_MAP_GAP = 4;

/** Each map of a killer in full, as lines. Leaves the font set for drawing them. */
function poolMapLines(ctx: CanvasRenderingContext2D, p: PoolItem, w: number): string[][] {
  ctx.font = font(11.5, 500);
  return p.maps.map((name) => wrap(ctx, name, w - POOL_MAP_PAD_X * 2));
}

const poolMapBoxH = (lines: readonly string[]) => lines.length * POOL_LINE + POOL_MAP_PAD_Y * 2;

function paintPoolLegend(ctx: CanvasRenderingContext2D, m: Model, y: number, draw: boolean): number {
  const { t } = m.d;
  const pickLabel = t('room.pool.picked');
  const banLabel = t('room.pool.banned');

  const pickSwatchW = 14;
  const banMarkW = 12;
  ctx.font = font(12, 600);
  const pickTextW = ctx.measureText(pickLabel).width;
  const banTextW = ctx.measureText(banLabel).width;
  const totalW = pickSwatchW + 6 + pickTextW + 16 + banMarkW + 5 + banTextW;

  if (draw) {
    let cx = PAD + CONTENT - totalW;
    // Picked legend: green solid frame swatch + label
    roundRect(ctx, cx + 1, y + 2, pickSwatchW - 2, 12, 3);
    ctx.strokeStyle = C.pick;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    cx += pickSwatchW + 6;
    ctx.font = font(12, 600);
    ctx.fillStyle = C.muted;
    ctx.fillText(pickLabel, cx, y + 13);
    cx += pickTextW + 16;

    // Banned legend: red ✕ (no box) + label
    ctx.font = font(13, 900);
    ctx.fillStyle = C.ban;
    ctx.textAlign = 'center';
    ctx.fillText('✕', cx + banMarkW / 2, y + 13.5);
    ctx.textAlign = 'left';
    cx += banMarkW + 5;
    ctx.font = font(12, 600);
    ctx.fillStyle = C.muted;
    ctx.fillText(banLabel, cx, y + 13);
  }
  return totalW;
}

function paintPool(ctx: CanvasRenderingContext2D, m: Model, img: Images, top: number, draw: boolean): number {
  if (!m.pool.length) return top - 22;
  const legendW = paintPoolLegend(ctx, m, top, draw);
  const y = sectionTitle(ctx, `${m.d.t('room.pool.label')} (${m.pool.length})`, top, draw, legendW) + 6;
  const cols = m.pool.some((p) => p.maps.length) ? POOL_COLS_MAPS : POOL_COLS;
  const tileW = (CONTENT - POOL_GAP * (cols - 1)) / cols;
  let rowY = y;
  for (let i = 0; i < m.pool.length; i += cols) {
    const row = m.pool.slice(i, i + cols);
    if (draw) row.forEach((p, c) => paintPoolTile(ctx, m, img, p, PAD + c * (tileW + POOL_GAP), rowY, tileW));
    // As tall as the killer with the most to list.
    const mapsH = Math.max(...row.map((p) => poolMapLines(ctx, p, tileW).reduce((h, lines) => h + poolMapBoxH(lines) + POOL_MAP_GAP, 0)));
    rowY += POOL_TILE_H + mapsH + POOL_GAP;
  }
  return rowY - POOL_GAP;
}

/**
 * One killer of the pool:
 * - Picked: full color, thick solid green frame (no set badge), bold white name.
 * - Banned: desaturated (face still visible, no red slash), dashed team-color frame, crisp red ✕ in the corner, faint name.
 * - Unused: full color at slightly softer opacity, subtle neutral frame, no badge.
 * Below the name, whatever became of the killer, every map it could be played on.
 */
function paintPoolTile(ctx: CanvasRenderingContext2D, m: Model, img: Images, p: PoolItem, x: number, y: number, w: number) {
  const banned = p.use?.kind === 'ban';
  const picked = p.use?.kind === 'pick';
  const ix = x + (w - POOL_ICON) / 2;
  const icon = img.icon.get(p.killer);

  ctx.save();
  roundRect(ctx, ix, y, POOL_ICON, POOL_ICON, 8);
  ctx.fillStyle = C.surface3;
  ctx.fill();
  ctx.clip();
  if (banned) {
    ctx.globalAlpha = 0.62;
    ctx.filter = 'grayscale(1)';
  } else if (!picked) {
    ctx.globalAlpha = 0.78;
  }
  if (icon) {
    cover(ctx, icon, ix, y, POOL_ICON, POOL_ICON);
  } else {
    ctx.fillStyle = banned ? C.faint : C.muted;
    ctx.font = font(18, 700);
    ctx.textAlign = 'center';
    ctx.fillText(initials(m.d.roster.killer(p.killer)?.name ?? p.killer), x + w / 2, y + POOL_ICON / 2 + 6);
  }
  ctx.restore();

  if (picked) {
    // Thick solid green frame (green alone distinguishes picks cleanly from bans).
    ctx.strokeStyle = C.pick;
    ctx.lineWidth = 3;
    roundRect(ctx, ix, y, POOL_ICON, POOL_ICON, 8);
    ctx.stroke();
  } else if (banned && p.use?.kind === 'ban') {
    // Dashed team-color frame (gray for random bans) so the banning team reads across the whole tile.
    ctx.save();
    ctx.strokeStyle = p.use.team ? teamColor(p.use.team) : C.muted;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    roundRect(ctx, ix + 0.5, y + 0.5, POOL_ICON - 1, POOL_ICON - 1, 8);
    ctx.stroke();
    ctx.restore();

    // Crisp red ✕ (or ⚄ for random ban) alone in the bottom-right corner.
    drawOutlinedGlyph(ctx, p.use.team ? '✕' : '⚄', ix + POOL_ICON - 9, y + POOL_ICON - 4, p.use.team ? 16 : 14, p.use.team ? C.ban : C.fg);
  } else {
    // Unused killer: quiet neutral border.
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    roundRect(ctx, ix + 0.5, y + 0.5, POOL_ICON - 1, POOL_ICON - 1, 8);
    ctx.stroke();
  }

  ctx.font = font(12, picked ? 700 : 500);
  ctx.fillStyle = banned ? C.faint : picked ? C.fg : C.fgSoft;
  ctx.textAlign = 'center';
  const lines = wrap(ctx, p.name, w);
  const shown = lines.length > 2 ? [lines[0]!, fit(ctx, lines.slice(1).join(' '), w)] : lines;
  shown.forEach((l, i) => ctx.fillText(l, x + w / 2, y + POOL_ICON + 16 + i * POOL_LINE));
  let my = y + POOL_ICON + 12 + shown.length * POOL_LINE;
  for (const mapLines of poolMapLines(ctx, p, w)) {
    const h = poolMapBoxH(mapLines);
    roundRect(ctx, x, my, w, h, 4);
    ctx.fillStyle = C.surface2;
    ctx.fill();
    ctx.fillStyle = C.fgSoft;
    mapLines.forEach((l, i) => ctx.fillText(l, x + w / 2, my + POOL_MAP_PAD_Y + 11 + i * POOL_LINE));
    my += h + POOL_MAP_GAP;
  }
  ctx.textAlign = 'left';
}

// ---- log

const LOG_FONT = 15;
const LOG_LINE = 22;
const LOG_GAP = 8;
const LOG_NUM_W = 34;

/** Picks stand out in bold; wrapping must measure in the same font. */
const logFont = (e: LogItem) => font(LOG_FONT, e.kind === 'pick' ? 600 : 400);

function paintLog(ctx: CanvasRenderingContext2D, m: Model, top: number, draw: boolean): number {
  const t = m.d.t;
  const y0 = sectionTitle(ctx, t('result.image.log'), top, draw) + 6;
  const twoCols = m.log.length > 10;
  const colW = twoCols ? (CONTENT - 32) / 2 : CONTENT;
  const textW = colW - LOG_NUM_W - 14;
  const items = m.log.map((e) => {
    ctx.font = logFont(e);
    return { e, lines: wrap(ctx, e.text, textW) };
  });
  const heights = items.map((x) => x.lines.length * LOG_LINE + LOG_GAP);
  // Split into two columns of about equal height, keeping the order down the left column first.
  let split = items.length;
  if (twoCols) {
    const total = heights.reduce((a, b) => a + b, 0);
    let acc = 0;
    split = 0;
    while (split < items.length && acc + heights[split]! / 2 < total / 2) acc += heights[split++]!;
  }
  let maxY = y0;
  [items.slice(0, split), items.slice(split)].forEach((col, ci) => {
    const x = PAD + ci * (colW + 32);
    let y = y0;
    for (const { e, lines } of col) {
      if (draw) paintLogItem(ctx, e, lines, x, y);
      y += lines.length * LOG_LINE + LOG_GAP;
    }
    maxY = Math.max(maxY, y);
  });
  return maxY - LOG_GAP;
}

function paintLogItem(ctx: CanvasRenderingContext2D, e: LogItem, lines: string[], x: number, y: number) {
  ctx.font = font(13, 600);
  ctx.fillStyle = C.faint;
  ctx.textAlign = 'right';
  ctx.fillText(String(e.n), x + LOG_NUM_W - 10, y + 16);
  ctx.textAlign = 'left';
  // Marker: team color; a ban shows as a hollow bar, so color is not the only cue.
  const mx = x + LOG_NUM_W;
  const mh = lines.length * LOG_LINE - 6;
  const color = e.team ? teamColor(e.team) : e.kind === 'ban' ? C.ban : C.faint;
  if (e.kind === 'ban') {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    roundRect(ctx, mx + 1, y + 2, 4, mh - 2, 2);
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    roundRect(ctx, mx, y + 1, 6, mh, 2);
    ctx.fill();
  }
  ctx.font = logFont(e);
  ctx.fillStyle = e.kind === 'other' || e.kind === 'toss' ? C.muted : C.fg;
  lines.forEach((l, i) => ctx.fillText(l, mx + 14, y + 16 + i * LOG_LINE));
}
