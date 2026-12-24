// Killer / map vocabulary synced from shenapse/dbd-assets (scripts/sync-roster.mjs → roster.json).
// Image paths are content-hashed files under /roster/ (apps/web/public/roster), never deleted, so a
// room or result keeps its images after later syncs.
import type { Lang } from './protocol';
import { mapsOf, type Ruleset } from './ruleset';

export interface RosterKiller {
  id: string;
  name: string;
  ja?: string;
  /** Search aliases and abbreviations (e.g. "Sally", "Billy"). */
  aliases: string[];
  /** Absolute path of the portrait, e.g. /roster/k-the-nurse.3f2a9c1b.webp */
  portrait: string | null;
  /**
   * Absolute path of the square icon shown wherever the app displays a killer, e.g. /roster/ki-the-nurse.5c1d0e2a.webp.
   * Absent in room snapshots taken before icons were synced: fall back to the portrait.
   */
  icon?: string | null;
}

export interface RosterMap {
  id: string;
  name: string;
  ja?: string;
  realm: string;
  aliases: string[];
  image: string | null;
}

export interface RosterRealm {
  id: string;
  name: string;
  ja?: string;
}

export interface Roster {
  source: string;
  /** dbd-assets commit the data came from. */
  commit: string;
  killers: RosterKiller[];
  maps: RosterMap[];
  realms: RosterRealm[];
}

export const localName = (x: { name: string; ja?: string }, lang: Lang): string =>
  lang === 'ja' && x.ja ? x.ja : x.name;

export interface RosterIndex {
  killer: (id: string) => RosterKiller | undefined;
  map: (id: string) => RosterMap | undefined;
  realm: (id: string) => RosterRealm | undefined;
}

export function indexRoster(r: Roster): RosterIndex {
  const k = new Map(r.killers.map((x) => [x.id, x]));
  const m = new Map(r.maps.map((x) => [x.id, x]));
  const re = new Map(r.realms.map((x) => [x.id, x]));
  return { killer: (id) => k.get(id), map: (id) => m.get(id), realm: (id) => re.get(id) };
}

/** The part of the roster a room needs: its pool's killers, their maps and those maps' realms. */
export function snapshotRoster(r: Roster, ruleset: Ruleset): Roster {
  const pool = new Set(ruleset.pool);
  const maps = new Set(ruleset.pool.flatMap((k) => mapsOf(ruleset.killerMaps, k)));
  const killers = r.killers.filter((x) => pool.has(x.id));
  const mapList = r.maps.filter((x) => maps.has(x.id));
  const realms = new Set(mapList.map((x) => x.realm));
  return { source: r.source, commit: r.commit, killers, maps: mapList, realms: r.realms.filter((x) => realms.has(x.id)) };
}

/** Case-, width-, kana- and punctuation-insensitive form for search. */
export function normalizeSearch(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)) // katakana → hiragana
    .replace(/^the\s+/, '')
    .replace(/[\s\-_'.&"・ー･]/g, '');
}

/** True if the killer, map or realm matches the query by English name, Japanese name or alias. */
export function matchesSearch(x: { name: string; ja?: string; aliases?: string[] }, query: string): boolean {
  const q = normalizeSearch(query);
  if (!q) return true;
  return [x.name, x.ja ?? '', ...(x.aliases ?? [])].some((s) => s && normalizeSearch(s).includes(q));
}

/** Sort by localized display name ("The " ignored in English). */
export function sortByLocalName<T extends { name: string; ja?: string }>(xs: readonly T[], lang: Lang): T[] {
  const key = (x: T) => (lang === 'ja' && x.ja ? x.ja : x.name.replace(/^The\s+/, ''));
  const coll = new Intl.Collator(lang === 'ja' ? 'ja' : 'en', { sensitivity: 'base' });
  return [...xs].sort((a, b) => coll.compare(key(a), key(b)));
}
