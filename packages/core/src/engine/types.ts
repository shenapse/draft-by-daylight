// Types of the engine's public API (re-exported from ./index).
import type { KillerMaps, Role, TeamSlot } from '../ruleset';
import type { ActionError, DraftLog, DraftState } from '../draft';

// ----------------------------------------------------------------------------- validation

export type RulesetIssueCode =
  | 'invalid_schema'
  | 'pool_empty'
  | 'pool_duplicate'
  | 'unknown_killer'
  | 'unknown_map'
  | 'map_duplicate'
  | 'map_rules_length'
  | 'map_bans_too_many'
  | 'map_rules_per_set'
  | 'last_killer_maps_uncredited'
  | 'duplicate_block_id'
  | 'no_blocks'
  | 'empty_phase'
  | 'set_count_mismatch'
  | 'sides_length'
  | 'pool_exhausted'
  | 'last_killer_not_one'
  | 'first_unresolved'
  | 'phase_ref_invalid'
  | 'right_phase_invalid'
  | 'rights_same_phase'
  | 'right_target_mismatch'
  | 'side_needs_picker'
  | 'last_banner_missing'
  | 'chooser_needs_picker'
  | 'killers_left_over'
  | 'many_extra_bans';

export interface RulesetIssue {
  code: RulesetIssueCode;
  severity: 'error' | 'warning';
  /** Where it is, for the editor to highlight. */
  blockId?: string;
  /** Index in the phase's `steps` as written, not counting repeats. */
  stepIndex?: number;
  /** In a repeated phase: the first run (from 0) where the step fails. */
  run?: number;
  setIndex?: number;
  /** Values for the message, e.g. { produced: 2, expected: 3 } or { killer: 'the-nurse' }. */
  params?: Record<string, string | number>;
}

// ----------------------------------------------------------------------------- preview

export type PreviewActor =
  /** A role in a phase (team unknown until the phase's First is resolved). */
  | { type: 'role'; phaseId: string; role: Role }
  /** A fixed team. */
  | { type: 'team'; team: TeamSlot }
  /** Both teams at once (rights requests). */
  | { type: 'both' }
  /** The server (coin toss, random ban, last killer). */
  | { type: 'auto' }
  /** A team decided at run time, described by `desc` (e.g. 'tossWinner', 'rightHolder', 'picker', 'opponent'). */
  | { type: 'dynamic'; desc: 'tossWinner' | 'rightHolder' | 'picker' | 'opponent' };

export interface PreviewItem {
  blockId: string | null;
  /** Index in phaseSteps (repeats written out). */
  stepIndex?: number;
  setIndex?: number;
  /** Map steps: position in the set's map draft, from 0. */
  mapStep?: number;
  kind: 'rights' | 'firstToss' | 'firstChoice' | 'firstFixed' | 'ban' | 'pick' | 'randomBan' | 'lastKiller' | 'mapBan' | 'mapPick' | 'sideToss' | 'sideChoice' | 'sideFixed';
  actor: PreviewActor;
  /** Killers still available after this item. */
  remainingAfter: number;
  /** Map steps: the numbers of maps a killer of the pool can have for this step to come up, fewest first. */
  mapCounts?: number[];
  /** Map steps that do not come up with every killer of the pool. */
  conditional?: true;
}

export interface RulesetPreview {
  items: PreviewItem[];
  setsProduced: number;
  remainingAtEnd: number;
  /** Per set: the step that fills it. */
  setSources: { setIndex: number; blockId: string; stepIndex: number; kind: 'pick' | 'lastKiller' }[];
}

// ----------------------------------------------------------------------------- presets

export interface SimpleOptions {
  name: string;
  pool: string[];
  killerMaps?: KillerMaps;
  bansPerTeam: number;
  setCount: number;
  order: 'alternating' | 'snake';
}

// ----------------------------------------------------------------------------- running a draft

export type ApplyResult = { ok: true; log: DraftLog; state: DraftState } | { ok: false; error: ActionError };
