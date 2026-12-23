// The adjustable example of the room guide: its settings, and the editor state it turns into.
import { BUILT_IN_TEMPLATES, planSimpleDraft, resizePool, type RoomTemplate, type Ruleset, type SimpleDraftPlan } from '@pb/core';
import { stateFromTemplate, type EditorState, type SimpleSettings } from '../editor/model';
import { roster } from '../lib/roster';

export interface BuilderState {
  /** Whose room settings a template made from it gets: Team vs Team or the 1v1. */
  kind: 'team' | 'duel';
  setCount: number;
  bansPerTeam: number;
  size: number;
  /** The killers last chosen one by one. The pool follows from these and `size`, so passing through a small number loses none. */
  chosen: string[];
}

const builtIn = (kind: BuilderState['kind']): RoomTemplate => BUILT_IN_TEMPLATES.find((x) => x.id === (kind === 'team' ? 'builtin-team' : 'builtin-1v1'))!.template;

export const BASE_POOL: readonly string[] = builtIn('team').ruleset.pool;
/** The killers of the built-in template of a kind. */
export const basePool = (kind: BuilderState['kind']): string[] => [...builtIn(kind).ruleset.pool];
export const INITIAL_BUILDER: BuilderState = { kind: 'team', setCount: 3, bansPerTeam: 5, size: BASE_POOL.length, chosen: [...BASE_POOL] };
export const MAX_KILLERS = roster.killers.length;
export const MAX_BANS = Math.floor(MAX_KILLERS / 2);
export const SET_COUNTS = [1, 3, 5, 7, 9, 11, 13, 15] as const;

const FILL = [...BASE_POOL, ...roster.killers.map((k) => k.id)];

export const builderPool = (s: BuilderState): string[] => resizePool(s.chosen, s.size, FILL);
export const builderPlan = (s: BuilderState): SimpleDraftPlan => planSimpleDraft({ pool: builderPool(s), bansPerTeam: s.bansPerTeam, setCount: s.setCount }, roster);

/**
 * New template work from a whole setup. It has no source, so saving never replaces another template.
 * The blank title means rooms are called after the template.
 * `simple`: the settings the rules were made from, if any. Worked out from the rules, a best of 1
 * would show all of its bans as extra ones.
 */
export const newTemplateState = (t: RoomTemplate, name: string, simple?: SimpleSettings): EditorState =>
  stateFromTemplate({ ...t, title: { text: '', appendDate: true } }, name, simple && { seq: 'simple', simple });

/** The same from rules alone, with the room settings of a built-in template. */
export const templateStateFrom = (ruleset: Ruleset, name: string, kind: BuilderState['kind'] = 'team', simple?: SimpleSettings): EditorState =>
  newTemplateState({ ...builtIn(kind), ruleset }, name, simple);

// ---- kept in this tab, so coming back from the editor finds the example as it was left

const KEY = 'pb.guide.example';

export function loadBuilder(): BuilderState {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as BuilderState | null;
    const int = (n: unknown, min: number, max: number) => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
    const known = new Set(roster.killers.map((k) => k.id));
    if (
      s &&
      (s.kind === 'team' || s.kind === 'duel') &&
      int(s.size, 1, MAX_KILLERS) &&
      int(s.bansPerTeam, 0, MAX_BANS) &&
      (SET_COUNTS as readonly number[]).includes(s.setCount) &&
      Array.isArray(s.chosen) &&
      new Set(s.chosen).size === s.chosen.length &&
      s.chosen.every((k) => known.has(k))
    )
      return s;
  } catch {
    /* nothing usable stored */
  }
  return INITIAL_BUILDER;
}

export function storeBuilder(s: BuilderState): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}
