// Saved room templates, rulesets and killer pools in this browser's list (localStorage), plus JSON
// import/export.
// An entry is either saved only here, or a server-saved item (reached through a secret link) whose
// link and last-known content are kept here. A room always gets a copy of the rules, so changing a
// saved item never affects existing rooms.
import {
  BUILT_IN_TEMPLATES,
  KillerPoolSchema,
  RoomTemplateSchema,
  RulesetFileSchema,
  RulesetSchema,
  type KillerPool,
  type RoomTemplate,
  type Ruleset,
  type RulesetFile,
  type SavedAccess,
  type SavedDoc,
} from '@pb/core';
import type { SeqMode, SimpleSettings } from './model';

const RULESETS_KEY = 'pb.savedRulesets';
const POOLS_KEY = 'pb.savedPools';
const TEMPLATES_KEY = 'pb.savedTemplates';

/** A server-saved item: its id, the secret this browser holds and what that secret allows. */
export interface ServerLink {
  id: string;
  token: string;
  access: SavedAccess;
  expiresAt: number;
}

export interface SavedRuleset {
  id: string;
  name: string;
  savedAt: number;
  ruleset: Ruleset;
  /** How the editor showed it (Simple settings are restored when reopened). */
  editor?: { seq: SeqMode; simple: SimpleSettings };
  /** Set for a server-saved ruleset; `ruleset` is then the last-known server content. */
  server?: ServerLink;
}

export interface SavedPool {
  id: string;
  name: string;
  savedAt: number;
  pool: KillerPool;
  server?: ServerLink;
}

export interface SavedTemplate {
  id: string;
  /** Always the same as `template.name`. */
  name: string;
  savedAt: number;
  template: RoomTemplate;
  editor?: SavedRuleset['editor'];
  server?: ServerLink;
}

export type SavedEntry = SavedRuleset | SavedPool | SavedTemplate;

export const serverLinkUrl = (l: ServerLink) => `${location.origin}/saved/${l.id}#t=${l.token}`;

type Parse<T> = (x: unknown) => T | null;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isInt = (x: unknown, min: number, max: number) => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;

function parseEditorHint(x: unknown): SavedRuleset['editor'] {
  if (!isObj(x) || (x.seq !== 'simple' && x.seq !== 'custom') || !isObj(x.simple)) return undefined;
  const s = x.simple;
  if (!isInt(s.bansPerTeam, 0, 100) || !isInt(s.setCount, 1, 50) || (s.order !== 'alternating' && s.order !== 'snake')) return undefined;
  return { seq: x.seq, simple: { bansPerTeam: s.bansPerTeam as number, setCount: s.setCount as number, order: s.order } };
}

function parseServerLink(x: unknown): ServerLink | undefined {
  if (!isObj(x) || typeof x.id !== 'string' || typeof x.token !== 'string' || typeof x.expiresAt !== 'number') return undefined;
  if (x.access !== 'manage' && x.access !== 'copy') return undefined;
  return { id: x.id, token: x.token, access: x.access, expiresAt: x.expiresAt };
}

const parseSavedRuleset: Parse<SavedRuleset> = (x) => {
  if (!isObj(x) || typeof x.id !== 'string' || typeof x.name !== 'string' || typeof x.savedAt !== 'number') return null;
  const r = RulesetSchema.safeParse(x.ruleset);
  if (!r.success) return null;
  const editor = parseEditorHint(x.editor);
  const server = parseServerLink(x.server);
  return { id: x.id, name: x.name, savedAt: x.savedAt, ruleset: r.data, ...(editor ? { editor } : {}), ...(server ? { server } : {}) };
};

const parseSavedPool: Parse<SavedPool> = (x) => {
  if (!isObj(x) || typeof x.id !== 'string' || typeof x.name !== 'string' || typeof x.savedAt !== 'number') return null;
  const p = KillerPoolSchema.safeParse(x.pool);
  const server = parseServerLink(x.server);
  return p.success ? { id: x.id, name: x.name, savedAt: x.savedAt, pool: p.data, ...(server ? { server } : {}) } : null;
};

const parseSavedTemplate: Parse<SavedTemplate> = (x) => {
  if (!isObj(x) || typeof x.id !== 'string' || typeof x.savedAt !== 'number') return null;
  const p = RoomTemplateSchema.safeParse(x.template);
  if (!p.success) return null;
  const editor = parseEditorHint(x.editor);
  const server = parseServerLink(x.server);
  return { id: x.id, name: p.data.name, savedAt: x.savedAt, template: p.data, ...(editor ? { editor } : {}), ...(server ? { server } : {}) };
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

/** Save under `name`, replacing a ruleset saved only here with the same name. Returns the entry, or null if storage failed. */
export function saveRuleset(name: string, ruleset: Ruleset, editor?: SavedRuleset['editor']): SavedRuleset | null {
  const list = listRulesets();
  const existing = list.find((x) => x.name === name && !x.server);
  const entry: SavedRuleset = {
    id: existing?.id ?? newId(),
    name,
    savedAt: Date.now(),
    ruleset: structuredClone({ ...ruleset, name }),
    ...(editor ? { editor } : {}),
  };
  return writeList(RULESETS_KEY, [entry, ...list.filter((x) => x.id !== entry.id)]) ? entry : null;
}

export const rulesetNameExists = (name: string) => listRulesets().some((x) => x.name === name && !x.server);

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
  const existing = list.find((x) => x.name === pool.name && !x.server);
  const entry: SavedPool = { id: existing?.id ?? newId(), name: pool.name, savedAt: Date.now(), pool: structuredClone(pool) };
  return writeList(POOLS_KEY, [entry, ...list.filter((x) => x.id !== entry.id)]) ? entry : null;
}

export const poolNameExists = (name: string) => listPools().some((x) => x.name === name && !x.server);
export const getPool = (id: string): SavedPool | undefined => listPools().find((x) => x.id === id);

export function deletePool(id: string): void {
  writeList(
    POOLS_KEY,
    listPools().filter((x) => x.id !== id),
  );
}

// ----------------------------------------------------------------------------- templates

export const listTemplates = (): SavedTemplate[] => byNewest(readList(TEMPLATES_KEY, parseSavedTemplate));
export const getTemplate = (id: string): SavedTemplate | undefined => listTemplates().find((x) => x.id === id);

/** The built-in templates in the shape of saved entries (never stored, so they have no date). */
export const BUILT_IN_ENTRIES: readonly SavedTemplate[] = BUILT_IN_TEMPLATES.map(({ id, template }) => ({ id, name: template.name, savedAt: 0, template }));

/** A built-in or saved template by id. */
export const findTemplate = (id: string): SavedTemplate | undefined => BUILT_IN_ENTRIES.find((x) => x.id === id) ?? getTemplate(id);

/**
 * Save under the template's name, replacing a template saved only here with the same name. `id`
 * updates that entry instead (it may have been renamed). Returns the entry, or null if storage failed.
 */
export function saveTemplate(template: RoomTemplate, editor?: SavedTemplate['editor'], id?: string): SavedTemplate | null {
  const list = listTemplates();
  const sameName = list.find((x) => x.name === template.name && !x.server);
  const updated = id ? list.find((x) => x.id === id && !x.server) : undefined;
  const entry: SavedTemplate = {
    id: updated?.id ?? sameName?.id ?? newId(),
    name: template.name,
    savedAt: Date.now(),
    template: structuredClone(template),
    ...(editor ? { editor } : {}),
  };
  return writeList(TEMPLATES_KEY, [entry, ...list.filter((x) => x.id !== entry.id && x.id !== sameName?.id)]) ? entry : null;
}

/** Whether another template saved only here has this name (`exceptId`: the one being updated). */
export const templateNameExists = (name: string, exceptId?: string) => listTemplates().some((x) => x.name === name && !x.server && x.id !== exceptId);

export function deleteTemplate(id: string): void {
  writeList(
    TEMPLATES_KEY,
    listTemplates().filter((x) => x.id !== id),
  );
}

// ----------------------------------------------------------------------------- server-saved items

const serverEntryId = (serverId: string) => `s-${serverId}`;

/**
 * Keep a server-saved item (just opened, created or updated) in this browser's list, with the
 * secret used. A management secret already held is never replaced by a copy secret.
 */
export function rememberServerDoc(doc: SavedDoc, token: string): SavedEntry | null {
  const id = serverEntryId(doc.id);
  const c = doc.content;
  const prev = findServerEntry(doc.id)?.server;
  const keep = prev && prev.access === 'manage' && doc.access === 'copy';
  const server: ServerLink = keep ? { ...prev, expiresAt: doc.expiresAt } : { id: doc.id, token, access: doc.access, expiresAt: doc.expiresAt };
  if (c.kind === 'ruleset') {
    const entry: SavedRuleset = { id, name: c.ruleset.name, savedAt: doc.updatedAt, ruleset: c.ruleset, ...(c.editor ? { editor: c.editor } : {}), server };
    const list = listRulesets();
    return writeList(RULESETS_KEY, [entry, ...list.filter((x) => x.id !== id)]) ? entry : null;
  }
  if (c.kind === 'template') {
    const entry: SavedTemplate = { id, name: c.template.name, savedAt: doc.updatedAt, template: c.template, ...(c.editor ? { editor: c.editor } : {}), server };
    const list = listTemplates();
    return writeList(TEMPLATES_KEY, [entry, ...list.filter((x) => x.id !== id)]) ? entry : null;
  }
  const entry: SavedPool = { id, name: c.pool.name, savedAt: doc.updatedAt, pool: c.pool, server };
  const list = listPools();
  return writeList(POOLS_KEY, [entry, ...list.filter((x) => x.id !== id)]) ? entry : null;
}

/** The entry of a server-saved item in this browser's list, if any. */
export function findServerEntry(serverId: string): SavedEntry | undefined {
  const id = serverEntryId(serverId);
  return getRuleset(id) ?? getPool(id) ?? getTemplate(id);
}

/** Forget a server-saved item in this browser (or after it was deleted on the server). */
export function forgetServerItem(serverId: string): void {
  const id = serverEntryId(serverId);
  if (getRuleset(id)) deleteRuleset(id);
  if (getPool(id)) deletePool(id);
  if (getTemplate(id)) deleteTemplate(id);
}

// ----------------------------------------------------------------------------- JSON files

export function rulesetFileJson(ruleset: Ruleset): string {
  const file: RulesetFile = { kind: 'ruleset', ruleset };
  return JSON.stringify(file, null, 2);
}

export function poolFileJson(pool: KillerPool): string {
  return JSON.stringify(pool, null, 2);
}

/** A template file is the template itself. */
export function templateFileJson(template: RoomTemplate): string {
  return JSON.stringify(template, null, 2);
}

export type ImportResult =
  | { kind: 'ruleset'; ruleset: Ruleset }
  | { kind: 'pool'; pool: KillerPool }
  | { kind: 'template'; template: RoomTemplate }
  | { kind: 'error'; reason: 'json' | 'format' };

/** Parse an exported ruleset (envelope or bare), killer pool or room template file. */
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
  const template = RoomTemplateSchema.safeParse(data);
  if (template.success) return { kind: 'template', template: template.data };
  const bare = RulesetSchema.safeParse(data);
  if (bare.success) return { kind: 'ruleset', ruleset: bare.data };
  return { kind: 'error', reason: 'format' };
}

/** Subscribe to changes of saved items (this tab and other tabs). */
export function onSavedChange(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === RULESETS_KEY || e.key === POOLS_KEY || e.key === TEMPLATES_KEY) cb();
  };
  window.addEventListener('pb-saved-change', cb);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener('pb-saved-change', cb);
    window.removeEventListener('storage', onStorage);
  };
}
