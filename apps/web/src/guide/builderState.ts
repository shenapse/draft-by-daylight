// Helpers for turning guide presets and examples into editor state.
import { BUILT_IN_TEMPLATES, planSimpleDraft, resizePool, type RoomTemplate, type Ruleset, type SimpleDraftPlan } from '@pb/core';
import { stateFromTemplate, type EditorState, type SimpleSettings } from '../editor/model';
import { roster } from '../lib/roster';

export interface BuilderState {
  /** Whose room settings a template made from it gets: Team vs Team or the 1v1. */
  kind: 'team' | 'duel';
  setCount: number;
  bansPerTeam: number;
  size: number;
  /** The base killers to start from before resizing to `size`. */
  chosen: string[];
}

const builtIn = (kind: BuilderState['kind']): RoomTemplate => BUILT_IN_TEMPLATES.find((x) => x.id === (kind === 'team' ? 'builtin-team' : 'builtin-1v1'))!.template;

const BASE_POOL: readonly string[] = builtIn('team').ruleset.pool;
/** The killers of the built-in template of a kind. */
export const basePool = (kind: BuilderState['kind']): string[] => [...builtIn(kind).ruleset.pool];

const FILL = [...BASE_POOL, ...roster.killers.map((k) => k.id)];

const builderPool = (s: BuilderState): string[] => resizePool(s.chosen, s.size, FILL);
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
