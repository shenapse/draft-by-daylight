// Draws a finished draft as a PNG to post on social media: the sets, the bans and the killer pool they
// came from, and optionally the draft log. Canvas 2D only, so it needs no library. Text comes from describe.ts, so the image says
// what the result page says, in the viewer's language. Participant names never appear, except as the sides' own names.
import { finalDraftEntries, sortByLocalName, type DraftHistoryEntry, type DraftSet, type RoomHistoryEntry, type RosterIndex, type TeamSlot } from '@pb/core';
import { describeDraftEntry, fmtDateTime, killerName, mapName, teamName, type DescribeCtx } from '../room/describe';

export type ResultImageMode = 'summary' | 'detailed';

export interface ResultImageInput {
  d: DescribeCtx;
  title: string;
  completedAt: number;
  sets: readonly DraftSet[];
  history: readonly RoomHistoryEntry[];
  /** The shared result's link, shown in the footer. */
  url: string | null;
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
  fg: '#e8eaee',
  muted: '#9aa1ad',
  faint: '#6b7280',
  team1: '#3b9eff',
  team2: '#ff8a3d',
  ban: '#e5484d',
  pick: '#30a46c',
  warn: '#f5d90a',
};
const FONT_FAMILY = `'Inter', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Noto Sans JP', 'Yu Gothic', 'Meiryo', ui-sans-serif, system-ui, sans-serif`;

const teamColor = (s: TeamSlot | null | undefined) => (s === 'team1' ? C.team1 : s === 'team2' ? C.team2 : C.muted);
const font = (px: number, weight = 400) => `${weight} ${px}px ${FONT_FAMILY}`;

// ----------------------------------------------------------------------------- entry point

/** Draw the image and return it as a PNG. */
export async function renderResultImage(input: ResultImageInput, mode: ResultImageMode): Promise<Blob> {
  const canvas = await drawResultImage(input, mode);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
}

export async function drawResultImage(input: ResultImageInput, mode: ResultImageMode): Promise<HTMLCanvasElement> {
  await document.fonts?.ready;
  const model = buildModel(input);
  const images = await loadImages(model, input.d.roster);
  // Lay out once on a scratch context to learn the height, then draw for real.
  const probe = document.createElement('canvas').getContext('2d')!;
  const height = Math.max(MIN_HEIGHT, paint(probe, model, images, mode, false));
  const canvas = document.createElement('canvas');
  canvas.width = IMAGE_WIDTH * SCALE;
  canvas.height = Math.ceil(height) * SCALE;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);
  paint(ctx, model, images, mode, true, height);
  return canvas;
}

// ----------------------------------------------------------------------------- data

interface BanItem {
  killer: string;
  name: string;
}

/** A killer of the pool the teams drafted from, and what became of it. */
interface PoolItem {
  killer: string;
  name: string;
  use: { kind: 'ban'; team: TeamSlot | null } | { kind: 'pick'; team: TeamSlot | null; set: number } | null;
}

interface LogItem {
  n: number;
  text: string;
  /** Marker color: the team the entry is about, or neutral. */
  team: TeamSlot | null;
  kind: 'ban' | 'pick' | 'toss' | 'other';
}

interface Model {
  d: DescribeCtx;
  title: string;
  date: string;
  sets: readonly DraftSet[];
  bans: Record<TeamSlot, BanItem[]>;
  randomBans: BanItem[];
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
      return e.team;
    case 'override':
      return e.killerFirst ?? null;
    default:
      return null;
  }
}

/** The whole pool in the order the room shows it, each killer marked as the draft ended. */
function buildPool(d: DescribeCtx, entries: readonly DraftHistoryEntry[], sets: readonly DraftSet[]): PoolItem[] {
  const use = new Map<string, PoolItem['use']>();
  for (const e of entries) if (e.type === 'ban') use.set(e.killer, { kind: 'ban', team: e.random ? null : e.team });
  // From the sets, not the log: staff may have replaced a set's killer.
  for (const s of sets) if (s.killer) use.set(s.killer, { kind: 'pick', team: s.pickedBy, set: s.index });
  const killers = d.ruleset.pool.map((id) => d.roster.killer(id) ?? { id, name: id });
  return sortByLocalName(killers, d.lang).map((k) => ({ killer: k.id, name: killerName(d, k.id), use: use.get(k.id) ?? null }));
}

function buildModel(input: ResultImageInput): Model {
  const { d } = input;
  const entries = finalDraftEntries(input.history);
  const ban = (killer: string): BanItem => ({ killer, name: killerName(d, killer) });
  const bans = entries.flatMap((e) => (e.type === 'ban' ? [e] : []));
  return {
    d,
    title: input.title,
    date: fmtDateTime(d.lang, input.completedAt),
    sets: input.sets,
    bans: {
      team1: bans.filter((b) => b.team === 'team1' && !b.random).map((b) => ban(b.killer)),
      team2: bans.filter((b) => b.team === 'team2' && !b.random).map((b) => ban(b.killer)),
    },
    randomBans: bans.filter((b) => b.random || !b.team).map((b) => ban(b.killer)),
    pool: buildPool(d, entries, input.sets),
    log: entries.map((e, i) => ({
      n: i + 1,
      text: describeDraftEntry(d, e),
      team: e.type === 'ban' && e.random ? null : logTeam(e),
      kind: e.type === 'ban' ? 'ban' : e.type === 'pick' || e.type === 'lastKiller' ? 'pick' : e.type === 'toss' ? 'toss' : 'other',
    })),
    url: input.url,
  };
}

// ----------------------------------------------------------------------------- images

interface Images {
  /** Killer art for set cards: the tall portrait, else the square icon. */
  portrait: Map<string, HTMLImageElement>;
  /** Square killer icons for bans and the pool. */
  icon: Map<string, HTMLImageElement>;
  map: Map<string, HTMLImageElement>;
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
  const out: Images = { portrait: new Map(), icon: new Map(), map: new Map() };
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
    if (s.map) add(out.map, s.map, roster.map(s.map)?.image);
  }
  for (const b of [...m.bans.team1, ...m.bans.team2, ...m.randomBans, ...m.pool]) {
    const k = roster.killer(b.killer);
    add(out.icon, b.killer, k?.icon || k?.portrait);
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
function paint(ctx: CanvasRenderingContext2D, m: Model, img: Images, mode: ResultImageMode, draw: boolean, height = 0): number {
  const { d } = m;
  const t = d.t;
  ctx.textBaseline = 'alphabetic';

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
  y = paintBans(ctx, m, img, y + 22, draw);
  y = paintPool(ctx, m, img, y + 22, draw);
  if (mode === 'detailed' && m.log.length) y = paintLog(ctx, m, y + 22, draw);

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

// ---- sets

const CARD_MAX_W = 236;
const CARD_GAP = 16;
const CARD_TEXT_H = 92;

function setColumns(n: number): number {
  if (n <= 5) return Math.max(1, n);
  const rows = Math.ceil(n / 5);
  return Math.ceil(n / rows);
}

function paintSets(ctx: CanvasRenderingContext2D, m: Model, img: Images, top: number, draw: boolean): number {
  const n = m.sets.length;
  if (!n) return top;
  const cols = setColumns(n);
  const cardW = Math.min(CARD_MAX_W, (CONTENT - CARD_GAP * (cols - 1)) / cols);
  const artH = Math.round(cardW * 0.78);
  const cardH = artH + CARD_TEXT_H;
  const rows = Math.ceil(n / cols);
  if (draw) {
    m.sets.forEach((s, i) => {
      const row = Math.floor(i / cols);
      const inRow = row === rows - 1 ? n - row * cols : cols;
      const rowW = inRow * cardW + (inRow - 1) * CARD_GAP;
      const x = PAD + (CONTENT - rowW) / 2 + (i - row * cols) * (cardW + CARD_GAP);
      paintSetCard(ctx, m, img, s, x, top + row * (cardH + CARD_GAP), cardW, artH);
    });
  }
  return top + rows * cardH + (rows - 1) * CARD_GAP;
}

function paintSetCard(ctx: CanvasRenderingContext2D, m: Model, img: Images, s: DraftSet, x: number, y: number, w: number, artH: number) {
  const { d } = m;
  const t = d.t;
  const h = artH + CARD_TEXT_H;
  ctx.save();
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = C.surface2;
  ctx.fill();
  ctx.clip();

  // Art: the map dimmed behind the killer, fading into the card.
  const mapImg = s.map ? img.map.get(s.map) : undefined;
  if (mapImg) {
    ctx.globalAlpha = 0.45;
    cover(ctx, mapImg, x, y, w, artH);
    ctx.globalAlpha = 1;
  } else {
    ctx.fillStyle = C.surface3;
    ctx.fillRect(x, y, w, artH);
  }
  const portrait = s.killer ? img.portrait.get(s.killer) : undefined;
  if (portrait) {
    // Portraits are tall, full-body cutouts: keep the head and shoulders.
    cover(ctx, portrait, x + w * 0.04, y + 6, w * 0.92, artH - 6, portrait.naturalHeight > portrait.naturalWidth * 1.2 ? 0.04 : 0.5);
  } else {
    ctx.fillStyle = C.muted;
    ctx.font = font(Math.round(w / 5), 700);
    ctx.textAlign = 'center';
    ctx.fillText(s.killer ? initials(d.roster.killer(s.killer)?.name ?? s.killer) : '—', x + w / 2, y + artH / 2 + w / 14);
    ctx.textAlign = 'left';
  }
  const fade = ctx.createLinearGradient(0, y + artH * 0.55, 0, y + artH);
  fade.addColorStop(0, 'rgba(31,35,44,0)');
  fade.addColorStop(1, C.surface2);
  ctx.fillStyle = fade;
  ctx.fillRect(x, y, w, artH);

  // Top stripe in the picking team's color.
  ctx.fillStyle = teamColor(s.pickedBy);
  ctx.fillRect(x, y, w, 5);

  // "Set 1" tag; the picking team's name on the right.
  ctx.font = font(13, 700);
  const tag = t('room.setN', { n: s.index + 1 });
  const tagW = ctx.measureText(tag).width + 16;
  roundRect(ctx, x + 10, y + 14, tagW, 24, 6);
  ctx.fillStyle = 'rgba(15,17,21,0.82)';
  ctx.fill();
  ctx.fillStyle = C.fg;
  ctx.fillText(tag, x + 18, y + 31);
  if (s.pickedBy) {
    ctx.font = font(12, 700);
    const name = fit(ctx, `${teamName(d, s.pickedBy)} ${t('room.set.picked')}`, w - tagW - 40);
    const nw = ctx.measureText(name).width + 14;
    roundRect(ctx, x + w - 10 - nw, y + 15, nw, 22, 6);
    ctx.fillStyle = teamColor(s.pickedBy);
    ctx.fill();
    ctx.fillStyle = C.bg;
    ctx.fillText(name, x + w - 10 - nw + 7, y + 30);
  }

  // Killer, map, who starts on killer.
  const tx = x + 14;
  const tw = w - 28;
  let ty = y + artH + 8;
  ctx.font = font(20, 700);
  ctx.fillStyle = C.fg;
  ctx.fillText(fit(ctx, s.killer ? killerName(d, s.killer) : '—', tw), tx, ty + 12);
  ty += 32;
  const map = mapName(d, s.map);
  ctx.font = font(14, 400);
  ctx.fillStyle = C.muted;
  if (map) ctx.fillText(fit(ctx, map, tw), tx, ty);
  ty += 24;
  if (s.killerFirst) {
    ctx.font = font(13, 500);
    ctx.fillStyle = C.faint;
    const label = t('room.set.killerFirstLabel');
    ctx.fillText(label, tx, ty);
    const lw = ctx.measureText(label).width + 6;
    ctx.font = font(14, 700);
    ctx.fillStyle = teamColor(s.killerFirst);
    ctx.fillText(fit(ctx, teamName(d, s.killerFirst), tw - lw), tx + lw, ty);
  }
  if (s.overridden) {
    ctx.font = font(12, 600);
    ctx.fillStyle = C.warn;
    ctx.fillText(fit(ctx, `* ${t('room.set.overridden')}`, tw), tx, ty + 18);
  }
  ctx.restore();

  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1;
  roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 12);
  ctx.stroke();
}

// ---- bans

const BAN_ICON = 32;
const BAN_ROW = BAN_ICON + 8;

/** Lay out ban chips (icon and name) left to right, wrapping inside `width`. Returns the rows' height. */
function paintBanChips(ctx: CanvasRenderingContext2D, img: Images, list: BanItem[], x: number, y: number, width: number, draw: boolean): number {
  if (!list.length) {
    if (draw) {
      ctx.font = font(15, 400);
      ctx.fillStyle = C.faint;
      ctx.fillText('—', x, y + 22);
    }
    return BAN_ROW;
  }
  ctx.font = font(14, 600);
  let cx = x;
  let cy = y;
  for (const b of list) {
    const name = fit(ctx, b.name, width - BAN_ICON - 10);
    const chipW = BAN_ICON + 8 + ctx.measureText(name).width + 16;
    if (cx > x && cx + chipW > x + width) {
      cx = x;
      cy += BAN_ROW;
    }
    if (draw) paintBanChip(ctx, img, b, name, cx, cy);
    cx += chipW;
  }
  return cy - y + BAN_ROW;
}

function paintBanChip(ctx: CanvasRenderingContext2D, img: Images, b: BanItem, name: string, x: number, y: number) {
  const icon = img.icon.get(b.killer);
  ctx.save();
  roundRect(ctx, x, y, BAN_ICON, BAN_ICON, 6);
  ctx.fillStyle = C.surface3;
  ctx.fill();
  ctx.clip();
  if (icon) {
    ctx.globalAlpha = 0.55;
    ctx.filter = 'grayscale(1)';
    cover(ctx, icon, x, y, BAN_ICON, BAN_ICON);
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  // A red slash marks the ban without relying on gray alone.
  ctx.strokeStyle = C.ban;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 7, y + BAN_ICON - 7);
  ctx.lineTo(x + BAN_ICON - 7, y + 7);
  ctx.stroke();
  ctx.font = font(14, 600);
  ctx.fillStyle = C.fg;
  ctx.fillText(name, x + BAN_ICON + 8, y + BAN_ICON / 2 + 5);
}

function sectionTitle(ctx: CanvasRenderingContext2D, text: string, y: number, draw: boolean): number {
  if (draw) {
    ctx.font = font(14, 700);
    ctx.fillStyle = C.muted;
    ctx.fillText(text.toUpperCase(), PAD, y + 14);
    ctx.fillStyle = C.border;
    ctx.fillRect(PAD + ctx.measureText(text.toUpperCase()).width + 12, y + 9, CONTENT - ctx.measureText(text.toUpperCase()).width - 12, 1);
  }
  return y + 24;
}

function paintBans(ctx: CanvasRenderingContext2D, m: Model, img: Images, top: number, draw: boolean): number {
  const { d } = m;
  const t = d.t;
  if (!m.bans.team1.length && !m.bans.team2.length && !m.randomBans.length) return top - 28;
  let y = sectionTitle(ctx, t('result.bans'), top, draw);
  const colW = (CONTENT - 32) / 2;
  let colH = 0;
  (['team1', 'team2'] as const).forEach((slot, i) => {
    const x = PAD + i * (colW + 32);
    if (draw) {
      ctx.font = font(16, 700);
      ctx.fillStyle = teamColor(slot);
      ctx.fillText(fit(ctx, teamName(d, slot), colW), x, y + 15);
    }
    colH = Math.max(colH, 24 + paintBanChips(ctx, img, m.bans[slot], x, y + 24, colW, draw));
  });
  y += colH;
  if (m.randomBans.length) {
    y += 12;
    if (draw) {
      ctx.font = font(16, 700);
      ctx.fillStyle = C.muted;
      ctx.fillText(t('result.randomBans'), PAD, y + 16);
    }
    y += 24 + paintBanChips(ctx, img, m.randomBans, PAD, y + 24, CONTENT, draw);
  }
  return y;
}

// ---- pool

const POOL_COLS = 12;
const POOL_GAP = 8;
const POOL_ICON = 60;
const POOL_LINE = 14;
/** Icon, then up to two lines of name. */
const POOL_TILE_H = POOL_ICON + 14 + POOL_LINE * 2;

function paintPool(ctx: CanvasRenderingContext2D, m: Model, img: Images, top: number, draw: boolean): number {
  if (!m.pool.length) return top - 22;
  const y = sectionTitle(ctx, `${m.d.t('room.pool.label')} (${m.pool.length})`, top, draw) + 4;
  const tileW = (CONTENT - POOL_GAP * (POOL_COLS - 1)) / POOL_COLS;
  if (draw) {
    m.pool.forEach((p, i) => {
      const row = Math.floor(i / POOL_COLS);
      paintPoolTile(ctx, m, img, p, PAD + (i % POOL_COLS) * (tileW + POOL_GAP), y + row * (POOL_TILE_H + POOL_GAP), tileW);
    });
  }
  const rows = Math.ceil(m.pool.length / POOL_COLS);
  return y + rows * POOL_TILE_H + (rows - 1) * POOL_GAP;
}

/** One killer of the pool: banned ones grayed and struck through, picked ones framed, with a tag for either. */
function paintPoolTile(ctx: CanvasRenderingContext2D, m: Model, img: Images, p: PoolItem, x: number, y: number, w: number) {
  const { t } = m.d;
  const banned = p.use?.kind === 'ban';
  const ix = x + (w - POOL_ICON) / 2;
  const icon = img.icon.get(p.killer);
  ctx.save();
  roundRect(ctx, ix, y, POOL_ICON, POOL_ICON, 8);
  ctx.fillStyle = C.surface3;
  ctx.fill();
  ctx.clip();
  if (banned) {
    ctx.globalAlpha = 0.4;
    ctx.filter = 'grayscale(1)';
  }
  if (icon) {
    cover(ctx, icon, ix, y, POOL_ICON, POOL_ICON);
  } else {
    ctx.fillStyle = C.muted;
    ctx.font = font(18, 700);
    ctx.textAlign = 'center';
    ctx.fillText(initials(m.d.roster.killer(p.killer)?.name ?? p.killer), x + w / 2, y + POOL_ICON / 2 + 6);
  }
  ctx.restore();

  if (banned) {
    ctx.strokeStyle = C.ban;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ix + 12, y + POOL_ICON - 12);
    ctx.lineTo(ix + POOL_ICON - 12, y + 12);
    ctx.stroke();
  }
  if (p.use) {
    const color = teamColor(p.use.team);
    ctx.strokeStyle = color;
    ctx.lineWidth = banned ? 1.5 : 3;
    roundRect(ctx, ix, y, POOL_ICON, POOL_ICON, 8);
    ctx.stroke();
    // Tag over the bottom edge, in the team's color (gray for a random ban).
    const tag = p.use.kind === 'ban' ? t('room.pool.banned') : t('room.setN', { n: p.use.set + 1 });
    ctx.font = font(11, 700);
    const label = fit(ctx, tag, w - 12);
    const tw = ctx.measureText(label).width + 12;
    roundRect(ctx, x + (w - tw) / 2, y + POOL_ICON - 10, tw, 17, 5);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = C.bg;
    ctx.fillText(label, x + (w - tw) / 2 + 6, y + POOL_ICON + 2.5);
  }

  ctx.font = font(12, p.use?.kind === 'pick' ? 700 : 500);
  ctx.fillStyle = banned ? C.faint : C.fg;
  ctx.textAlign = 'center';
  const lines = wrap(ctx, p.name, w);
  const shown = lines.length > 2 ? [lines[0]!, fit(ctx, lines.slice(1).join(' '), w)] : lines;
  shown.forEach((l, i) => ctx.fillText(l, x + w / 2, y + POOL_ICON + 21 + i * POOL_LINE));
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
