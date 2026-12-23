// Editor state and pure helpers. The editor keeps a full Custom ruleset at all times; in Simple mode
// the sequence (blocks, set count) comes from buildSimpleRuleset and the rest (pool, maps, sides,
// timer, name) from the stored ruleset, so switching modes never loses Custom work.
import {
  RoomConfigFieldsSchema,
  buildSimpleRuleset,
  emptyRuleset,
  previewRuleset,
  RULESET_SCHEMA_VERSION,
  ROOM_LIMITS,
  ROOM_TEMPLATE_SCHEMA_VERSION,
  RulesetSchema,
  LIMITS,
  mapRulesByCount,
  needsMapDraft,
  sideNamesOf,
  stepCount,
  validateRuleset,
  type Block,
  type PhaseBlock,
  type EditorHint,
  type MapRule,
  type RoomConfig,
  type RoomTemplate,
  type Ruleset,
  type RulesetIssue,
  type RulesetPreview,
  type SideRule,
  type SimpleOptions,
} from '@pb/core';
import { roster } from '../lib/roster';

export type SeqMode = 'simple' | 'custom';
export type SimpleSettings = Pick<SimpleOptions, 'bansPerTeam' | 'setCount' | 'order'>;

export interface EditorState {
  v: 1;
  config: RoomConfig;
  seq: SeqMode;
  simple: SimpleSettings;
  ruleset: Ruleset;
  /** The saved entry (this browser's list) this was opened from, a ruleset or (in the template editor) a template: saving can update it. */
  source?: string;
  /** Template editor only: the template's name ('' until saved) and whether new rooms' titles get the date. `config.title` holds the title text. */
  template?: { name: string; appendDate: boolean };
}

// ----------------------------------------------------------------------------- engine access

export type EngineResult<T> = { ok: true; value: T } | { ok: false; error: unknown };

/** Engine calls may throw (unfinished engine, unexpected input): never let that break the editor. */
export function tryEngine<T>(f: () => T): EngineResult<T> {
  try {
    return { ok: true, value: f() };
  } catch (error) {
    return { ok: false, error };
  }
}

export const safeValidate = (r: unknown) => tryEngine<RulesetIssue[]>(() => validateRuleset(r, roster));
export const safePreview = (r: Ruleset) => tryEngine<RulesetPreview>(() => previewRuleset(r));

// ----------------------------------------------------------------------------- defaults

export const DEFAULT_SIMPLE: SimpleSettings = { bansPerTeam: 3, setCount: 2, order: 'alternating' };

export function defaultConfig(): RoomConfig {
  return {
    title: '',
    teamNames: ['', ''],
    mode: 'staffed',
    startMode: 'auto',
    joinMode: 'perTeam',
    captainGraceSec: ROOM_LIMITS.captainGraceDefaultSec,
  };
}

/** Blank Custom ruleset (engine's if available; the same shape otherwise). */
export function blankRuleset(): Ruleset {
  const r = tryEngine(emptyRuleset);
  if (r.ok) return r.value;
  return {
    schemaVersion: RULESET_SCHEMA_VERSION,
    name: '',
    pool: [],
    killerMaps: {},
    setCount: 1,
    sides: [{ type: 'picker' }],
    timer: { defaultSec: null },
    blocks: [{ type: 'phase', id: 'p1', first: { type: 'toss' }, steps: [] }],
  };
}

export function defaultState(): EditorState {
  const base = blankRuleset();
  return {
    v: 1,
    config: defaultConfig(),
    seq: 'simple',
    simple: { ...DEFAULT_SIMPLE },
    ruleset: {
      ...base,
      pool: roster.killers.map((k) => k.id),
      setCount: DEFAULT_SIMPLE.setCount,
      // Starting sides are left out of the draft until the creator turns them on.
      sides: Array.from({ length: DEFAULT_SIMPLE.setCount }, () => ({ ...NO_SIDE })),
    },
  };
}

/** Editor state for an existing ruleset: opened as Simple if it is exactly a Simple preset. */
export function stateFromRuleset(ruleset: Ruleset, config?: RoomConfig, hint?: { seq: SeqMode; simple: SimpleSettings }): EditorState {
  const simple = hint?.seq === 'simple' ? hint.simple : detectSimple(ruleset);
  return {
    v: 1,
    config: config ?? defaultConfig(),
    seq: simple ? 'simple' : 'custom',
    simple: simple ?? { ...DEFAULT_SIMPLE },
    ruleset: structuredClone(ruleset),
  };
}

/** A blank template. Captains name the teams, so no names have to be made up for every future room. */
export function defaultTemplateState(): EditorState {
  const s = defaultState();
  return { ...s, config: { ...s.config, sideNames: 'captain' }, template: { name: '', appendDate: true } };
}

/** Editor state for a template, to change it (`source`: its saved entry) or to make a new one from it. */
export function stateFromTemplate(t: RoomTemplate, name: string, hint?: EditorHint, source?: string): EditorState {
  return {
    ...stateFromRuleset(t.ruleset, { ...structuredClone(t.config), title: t.title.text }, hint),
    // Rules named after their template follow its name.
    ruleset: { ...structuredClone(t.ruleset), name: t.ruleset.name === t.name ? '' : t.ruleset.name },
    template: { name, appendDate: t.title.appendDate },
    ...(source ? { source } : {}),
  };
}

/** The template for what is in the editor. A blank title text means the template's name. */
export function templateFromState(s: EditorState, ruleset: Ruleset, name: string, appendDate: boolean): RoomTemplate {
  const { title, ...config } = trimConfig(s.config);
  return {
    kind: 'roomTemplate',
    schemaVersion: ROOM_TEMPLATE_SCHEMA_VERSION,
    name,
    title: { text: title || name, appendDate },
    config,
    ruleset: { ...structuredClone(ruleset), name: ruleset.name.trim() || name },
  };
}

// ----------------------------------------------------------------------------- derived ruleset

export const DEFAULT_SIDE: SideRule = { type: 'picker' };
export const NO_SIDE: SideRule = { type: 'none' };

/** Starting sides are decided in the draft unless every set's rule is `none`. */
export const sidesDrafted = (sides: readonly SideRule[]): boolean => sides.length === 0 || sides.some((s) => s.type !== 'none');

/** Keep one side rule per set: pad with the default (or `none` when sides are off), drop extras. */
export function syncSides(sides: readonly SideRule[], setCount: number): SideRule[] {
  const fill = sidesDrafted(sides) ? DEFAULT_SIDE : NO_SIDE;
  const out = sides.slice(0, setCount);
  while (out.length < setCount) out.push({ ...fill });
  return out;
}

/**
 * The stored ruleset with map rules by number of maps, `rules` changed. Rules for numbers no killer
 * of the pool has right now stay, so they are back when such a killer is.
 */
export function withMapRules(r: Ruleset, rules: Record<number, MapRule> = {}): Ruleset {
  const { mapDraft } = mapRulesByCount(r);
  const kept = r.mapDraft && 'byCount' in r.mapDraft ? r.mapDraft.byCount : {};
  return { ...r, mapDraft: { ...mapDraft, byCount: { ...kept, ...mapDraft.byCount, ...rules } } };
}

/** Rules saved with different map rules per set, which now go by the number of maps: set 1's are used. */
export const mapRulesIssue = (r: Ruleset): RulesetIssue | null =>
  mapRulesByCount(r).exact ? null : { code: 'map_rules_per_set', severity: 'warning' };

export function setCountOf(s: EditorState): number {
  return s.seq === 'simple' ? s.simple.setCount : s.ruleset.setCount;
}

export interface Effective {
  ruleset: Ruleset;
  /** False when the Simple preset could not be built (engine unavailable). */
  built: boolean;
}

/** The ruleset that would be submitted. Maps of killers outside the pool are dropped, and so are map rules none of its killers needs. */
export function effectiveRuleset(s: EditorState): Effective {
  const pool = s.ruleset.pool;
  const inPool = new Set(pool);
  const killerMaps = Object.fromEntries(Object.entries(s.ruleset.killerMaps).filter(([k]) => inPool.has(k)));
  const { mapDraft, ...stored } = s.ruleset;
  // Written out only where it matters: rules without killers that have several maps stay as they were.
  const maps = mapDraft || needsMapDraft({ pool, killerMaps }) ? { mapDraft: mapRulesByCount({ pool, killerMaps, mapDraft }).mapDraft } : {};
  const common = { name: s.ruleset.name, pool, killerMaps, ...maps, timer: s.ruleset.timer };
  if (s.seq === 'simple') {
    const built = tryEngine(() => buildSimpleRuleset({ ...common, ...s.simple }));
    if (built.ok) {
      const r = built.value;
      return { ruleset: { ...r, ...common, sides: syncSides(s.ruleset.sides, r.setCount) }, built: true };
    }
    return {
      ruleset: { ...stored, ...common, setCount: s.simple.setCount, sides: syncSides(s.ruleset.sides, s.simple.setCount), blocks: [] },
      built: false,
    };
  }
  return { ruleset: { ...stored, ...common, sides: syncSides(s.ruleset.sides, s.ruleset.setCount) }, built: true };
}

/** Finds Simple settings that reproduce this ruleset's sequence exactly, if any. */
export function detectSimple(r: Ruleset): SimpleSettings | null {
  if (r.blocks.length !== 1) return null;
  const target = JSON.stringify(r.blocks);
  const maxBans = Math.min(40, Math.floor(r.pool.length / 2));
  for (const order of ['alternating', 'snake'] as const) {
    for (let bansPerTeam = 0; bansPerTeam <= maxBans; bansPerTeam++) {
      const built = tryEngine(() => buildSimpleRuleset({ name: r.name, pool: r.pool, killerMaps: r.killerMaps, bansPerTeam, setCount: r.setCount, order }));
      if (!built.ok) return null;
      if (JSON.stringify(built.value.blocks) === target) return { bansPerTeam, setCount: r.setCount, order };
    }
  }
  return null;
}

// ----------------------------------------------------------------------------- blocks

/** First free id `<prefix><n>` (stable once assigned; labels can change freely). */
export function nextBlockId(blocks: readonly Block[], prefix: 'p' | 'r'): string {
  const used = new Set(blocks.map((b) => b.id));
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export const phasesOf = (blocks: readonly Block[]): PhaseBlock[] => blocks.filter((b): b is PhaseBlock => b.type === 'phase');

/** Steps the draft runs in all phases, counting repeats. */
export const totalSteps = (blocks: readonly Block[]): number => phasesOf(blocks).reduce((n, p) => n + stepCount(p), 0);

/** Display name of a block: its label, or "Phase n" / "Rights request n" by position. */
export function blockTitle(
  blocks: readonly Block[],
  id: string,
  t: (k: 'editor.block.phaseN' | 'editor.block.rightsN', v: { n: number }) => string,
): string {
  const b = blocks.find((x) => x.id === id);
  if (!b) return id;
  if (b.label?.trim()) return b.label.trim();
  const n = blocks.filter((x) => x.type === b.type).indexOf(b) + 1;
  return t(b.type === 'phase' ? 'editor.block.phaseN' : 'editor.block.rightsN', { n });
}

/** The fixed team that is First in a phase, when it can be known without running the draft. */
export function staticFirstTeam(blocks: readonly Block[], phaseId: string, depth = 0): 'team1' | 'team2' | null {
  if (depth > LIMITS.maxBlocks) return null;
  const p = blocks.find((b) => b.id === phaseId);
  if (!p || p.type !== 'phase') return null;
  const f = p.first;
  if (f.type === 'team') return f.team;
  if (f.type === 'samePhase') return staticFirstTeam(blocks, f.phaseId, depth + 1);
  if (f.type === 'oppositePhase') {
    const x = staticFirstTeam(blocks, f.phaseId, depth + 1);
    return x === null ? null : x === 'team1' ? 'team2' : 'team1';
  }
  return null;
}

// ----------------------------------------------------------------------------- room config

export type ConfigField = 'title' | 'team1' | 'team2' | 'teamsSame';

export interface ConfigIssue {
  field: ConfigField;
  severity: 'error' | 'warning';
}

/**
 * Local room-settings problems (errors unless noted), by the rules of RoomConfigSchema: team names
 * are required only when fixed here. The other fields cannot hold an invalid value.
 */
export function configIssues(c: RoomConfig): ConfigIssue[] {
  const out: ConfigIssue[] = [];
  const names = sideNamesOf(c);
  if (!c.title.trim()) out.push({ field: 'title', severity: 'error' });
  if (names === 'fixed') {
    if (!c.teamNames[0].trim()) out.push({ field: 'team1', severity: 'error' });
    if (!c.teamNames[1].trim()) out.push({ field: 'team2', severity: 'error' });
  }
  if (names !== 'player' && c.teamNames[0].trim() && c.teamNames[0].trim().toLowerCase() === c.teamNames[1].trim().toLowerCase())
    out.push({ field: 'teamsSame', severity: 'warning' });
  return out;
}

/** The config as submitted: trimmed, and consistent where one setting decides another. */
export function trimConfig(c: RoomConfig): RoomConfig {
  const byPlayer = sideNamesOf(c) === 'player';
  return {
    ...c,
    title: c.title.trim(),
    teamNames: byPlayer ? ['', ''] : [c.teamNames[0].trim(), c.teamNames[1].trim()],
    ...(byPlayer ? { maxTeamMembers: 1 } : {}),
    startMode: c.mode === 'selfService' ? 'auto' : c.startMode,
  };
}

// ----------------------------------------------------------------------------- session draft

const DraftConfigSchema = RoomConfigFieldsSchema.omit({ title: true });

export function loadDraft(key: string): EditorState | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const s = JSON.parse(raw) as EditorState;
    if (s?.v !== 1 || typeof s.config?.title !== 'string' || s.config.title.length > ROOM_LIMITS.titleMax) return null;
    if (s.seq !== 'simple' && s.seq !== 'custom') return null;
    const r = RulesetSchema.safeParse(s.ruleset);
    // Unfinished work is fine (a blank title or team name), values out of range are not.
    const c = DraftConfigSchema.safeParse(s.config);
    if (!r.success || !c.success) return null;
    const config = { ...c.data, title: s.config.title };
    if (config.sideNames === 'player') config.maxTeamMembers = 1;
    return { ...s, config, ruleset: r.data };
  } catch {
    return null;
  }
}

export function saveDraft(key: string, s: EditorState): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(s));
  } catch {
    /* storage unavailable or full */
  }
}

export function clearDraft(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** sessionStorage key used by the create page. */
export const NEW_ROOM_DRAFT_KEY = 'pb.editorDraft.new';
/** sessionStorage key of unsaved template work. Each subject (a template, a source to copy, or a blank one) has its own, so one never shows another's. */
export const templateDraftKey = (subject: string) => `pb.editorDraft.template.${subject}`;
