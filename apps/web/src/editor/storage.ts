// Browser-local saved rulesets and killer pools (localStorage), plus JSON import/export.
// A room always gets a copy of the ruleset, so changing a saved one never affects existing rooms.
import { KillerPoolSchema, RulesetFileSchema, RulesetSchema, type KillerPool, type Ruleset, type RulesetFile } from '@pb/core';
import type { SeqMode, SimpleSettings } from './model';

const RULESETS_KEY = 'pb.savedRulesets';
const POOLS_KEY = 'pb.savedPools';

export interface SavedRuleset {
  id: string;
  name: string;
  savedAt: number;
  ruleset: Ruleset;
  /** How the editor showed it (Simple settings are restored when reopened). */
  editor?: { seq: SeqMode; simple: SimpleSettings };
}

export interface SavedPool {
  id: string;
  name: string;
  savedAt: number;
  pool: KillerPool;
}

type Parse<T> = (x: unknown) => T | null;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isInt = (x: unknown, min: number, max: number) => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;

function parseEditorHint(x: unknown): SavedRuleset['editor'] {
  if (!isObj(x) || (x.seq !== 'simple' && x.seq !== 'custom') || !isObj(x.simple)) return undefined;
  const s = x.simple;
  if (!isInt(s.bansPerTeam, 0, 100) || !isInt(s.setCount, 1, 50) || (s.order !== 'alternating' && s.order !== 'snake')) return undefined;
  return { seq: x.seq, simple: { bansPerTeam: s.bansPerTeam as number, setCount: s.setCount as number, order: s.order } };
}

const parseSavedRuleset: Parse<SavedRuleset> = (x) => {
  if (!isObj(x) || typeof x.id !== 'string' || typeof x.name !== 'string' || typeof x.savedAt !== 'number') return null;
  const r = RulesetSchema.safeParse(x.ruleset);
  if (!r.success) return null;
  const editor = parseEditorHint(x.editor);
  return { id: x.id, name: x.name, savedAt: x.savedAt, ruleset: r.data, ...(editor ? { editor } : {}) };
};

const parseSavedPool: Parse<SavedPool> = (x) => {
  if (!isObj(x) || typeof x.id !== 'string' || typeof x.name !== 'string' || typeof x.savedAt !== 'number') return null;
  const p = KillerPoolSchema.safeParse(x.pool);
  return p.success ? { id: x.id, name: x.name, savedAt: x.savedAt, pool: p.data } : null;
};

function readList<T>(key: string, parse: Parse<T>): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [];
    // Skip entries that no longer parse rather than losing the whole list.
    return arr.flatMap((x) => {
      const r = parse(x);
      return r ? [r] : [];
    });
  } catch {
    return [];
  }
}

function writeList<T>(key: string, list: T[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(list));
    window.dispatchEvent(new Event('pb-saved-change'));
    return true;
  } catch {
    return false;
  }
}

const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);
const byNewest = <T extends { savedAt: number }>(xs: T[]) => [...xs].sort((a, b) => b.savedAt - a.savedAt);

// ----------------------------------------------------------------------------- rulesets

export const listRulesets = (): SavedRuleset[] => byNewest(readList(RULESETS_KEY, parseSavedRuleset));
export const getRuleset = (id: string): SavedRuleset | undefined => listRulesets().find((x) => x.id === id);

/** Save under `name`, replacing a saved ruleset with the same name. Returns the entry, or null if storage failed. */
export function saveRuleset(name: string, ruleset: Ruleset, editor?: SavedRuleset['editor']): SavedRuleset | null {
  const list = listRulesets();
  const existing = list.find((x) => x.name === name);
  const entry: SavedRuleset = {
    id: existing?.id ?? newId(),
    name,
    savedAt: Date.now(),
    ruleset: structuredClone({ ...ruleset, name }),
    ...(editor ? { editor } : {}),
  };
  return writeList(RULESETS_KEY, [entry, ...list.filter((x) => x.id !== entry.id)]) ? entry : null;
}

export const rulesetNameExists = (name: string) => listRulesets().some((x) => x.name === name);

export function deleteRuleset(id: string): void {
  writeList(
    RULESETS_KEY,
    listRulesets().filter((x) => x.id !== id),
  );
}

// ----------------------------------------------------------------------------- pools

export const listPools = (): SavedPool[] => byNewest(readList(POOLS_KEY, parseSavedPool));

export function savePool(pool: KillerPool): SavedPool | null {
  const list = listPools();
  const existing = list.find((x) => x.name === pool.name);
  const entry: SavedPool = { id: existing?.id ?? newId(), name: pool.name, savedAt: Date.now(), pool: structuredClone(pool) };
  return writeList(POOLS_KEY, [entry, ...list.filter((x) => x.id !== entry.id)]) ? entry : null;
}

export const poolNameExists = (name: string) => listPools().some((x) => x.name === name);

export function deletePool(id: string): void {
  writeList(
    POOLS_KEY,
    listPools().filter((x) => x.id !== id),
  );
}

// ----------------------------------------------------------------------------- JSON files

export function rulesetFileJson(ruleset: Ruleset): string {
  const file: RulesetFile = { kind: 'ruleset', ruleset };
  return JSON.stringify(file, null, 2);
}

export function poolFileJson(pool: KillerPool): string {
  return JSON.stringify(pool, null, 2);
}

export type ImportResult =
  | { kind: 'ruleset'; ruleset: Ruleset }
  | { kind: 'pool'; pool: KillerPool }
  | { kind: 'error'; reason: 'json' | 'format' };

/** Parse an exported ruleset (envelope or bare) or killer pool file. */
export function parseImport(text: string): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { kind: 'error', reason: 'json' };
  }
  const file = RulesetFileSchema.safeParse(data);
  if (file.success) return { kind: 'ruleset', ruleset: file.data.ruleset };
  const pool = KillerPoolSchema.safeParse(data);
  if (pool.success) return { kind: 'pool', pool: pool.data };
  const bare = RulesetSchema.safeParse(data);
  if (bare.success) return { kind: 'ruleset', ruleset: bare.data };
  return { kind: 'error', reason: 'format' };
}

/** Subscribe to changes of saved items (this tab and other tabs). */
export function onSavedChange(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === RULESETS_KEY || e.key === POOLS_KEY) cb();
  };
  window.addEventListener('pb-saved-change', cb);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener('pb-saved-change', cb);
    window.removeEventListener('storage', onStorage);
  };
}
