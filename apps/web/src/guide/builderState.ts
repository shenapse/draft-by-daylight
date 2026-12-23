// The adjustable example of the organizer guide: its settings, and the editor state it turns into.
import { BUILT_IN_TEMPLATES, planSimpleDraft, resizePool, type RoomTemplate, type Ruleset, type SimpleDraftPlan } from '@pb/core';
import { stateFromTemplate, type EditorState } from '../editor/model';
import { roster } from '../lib/roster';

export interface BuilderState {
  setCount: number;
  bansPerTeam: number;
  size: number;
  /** The killers last chosen one by one. The pool follows from these and `size`, so passing through a small number loses none. */
  chosen: string[];
}

const teamTemplate = (): RoomTemplate => BUILT_IN_TEMPLATES.find((x) => x.id === 'builtin-team')!.template;

export const BASE_POOL: readonly string[] = teamTemplate().ruleset.pool;
export const INITIAL_BUILDER: BuilderState = { setCount: 3, bansPerTeam: 5, size: BASE_POOL.length, chosen: [...BASE_POOL] };
export const MAX_KILLERS = roster.killers.length;
export const MAX_BANS = Math.floor(MAX_KILLERS / 2);
export const SET_COUNTS = [1, 3, 5, 7, 9, 11, 13, 15] as const;

const FILL = [...BASE_POOL, ...roster.killers.map((k) => k.id)];

export const builderPool = (s: BuilderState): string[] => resizePool(s.chosen, s.size, FILL);
export const builderPlan = (s: BuilderState): SimpleDraftPlan => planSimpleDraft({ pool: builderPool(s), bansPerTeam: s.bansPerTeam, setCount: s.setCount }, roster);

/**
 * New template work with these rules and the room settings of Team vs Team. It has no source, so saving
 * never replaces the one it came from. The blank title means rooms are called after the template.
 */
export const templateStateFrom = (ruleset: Ruleset, name: string): EditorState => stateFromTemplate({ ...teamTemplate(), title: { text: '', appendDate: true }, ruleset }, name);

// ---- kept in this tab, so coming back from the editor finds the example as it was left

const KEY = 'pb.guide.example';

export function loadBuilder(): BuilderState {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as BuilderState | null;
    const int = (n: unknown, min: number, max: number) => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
    const known = new Set(roster.killers.map((k) => k.id));
    if (
      s &&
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
