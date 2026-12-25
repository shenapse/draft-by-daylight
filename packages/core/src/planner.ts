// A best-of-N draft in the Simple form, worked out stage by stage: what the organizer guide shows
// while its example is adjusted. Everything comes from the same preset, preview and validation the
// editor uses, so the guide can never promise something the editor does not build.
import { buildSimpleRuleset, manyExtraBansIssue, previewRuleset, simpleExtraBans, validateRuleset } from './engine';
import type { RulesetIssue, SimpleOptions } from './engine';
import type { Roster } from './roster';
import type { Role, Ruleset } from './ruleset';

export interface DraftPlanOptions {
  pool: readonly string[];
  bansPerTeam: number;
  setCount: number;
  order?: SimpleOptions['order'];
}

export type DraftStageKind = 'bans' | 'picks' | 'extraBans' | 'last';

export interface DraftPlanStep {
  /** Position in the draft, from 1. */
  n: number;
  kind: 'ban' | 'pick' | 'last';
  /** null: nobody chooses (the last killer left). */
  role: Role | null;
  remainingAfter: number;
  /** From 0, for a step that fills a set. */
  setIndex?: number;
}

export interface DraftStage {
  kind: DraftStageKind;
  steps: DraftPlanStep[];
  first: number;
  second: number;
  remainingBefore: number;
  remainingAfter: number;
}

export interface SimpleDraftPlan {
  ruleset: Ruleset;
  /** The settings behind it, which the rules alone do not always tell (best of 1). */
  simple: Pick<SimpleOptions, 'bansPerTeam' | 'setCount' | 'order'>;
  issues: RulesetIssue[];
  /** Bans after the picks, until one killer is left. Negative: that many killers are missing. */
  extraBans: number;
  /** Bans and picks a team has to make. Coin tosses and the last killer left need no choice. */
  actions: number;
  stages: DraftStage[];
}

/** Starting sides are left out, as in the built-in templates. */
export function planSimpleDraft(o: DraftPlanOptions, roster?: Roster): SimpleDraftPlan {
  const { bansPerTeam, setCount, order = 'alternating' } = o;
  const simple = { bansPerTeam, setCount, order };
  const built = buildSimpleRuleset({ name: '', pool: [...o.pool], ...simple });
  const ruleset: Ruleset = { ...built, sides: built.sides.map(() => ({ type: 'none' })) };
  const warning = manyExtraBansIssue(simple, o.pool.length);

  const stages: DraftStage[] = [];
  let bans = 0;
  let n = 0;
  let before = o.pool.length;
  for (const it of previewRuleset(ruleset).items) {
    if (it.kind !== 'ban' && it.kind !== 'pick' && it.kind !== 'lastKiller') continue;
    const kind: DraftStageKind = it.kind === 'pick' ? 'picks' : it.kind === 'lastKiller' ? 'last' : bans++ < 2 * bansPerTeam ? 'bans' : 'extraBans';
    let stage = stages[stages.length - 1];
    if (stage?.kind !== kind) {
      stage = { kind, steps: [], first: 0, second: 0, remainingBefore: before, remainingAfter: before };
      stages.push(stage);
    }
    const role = it.actor.type === 'role' ? it.actor.role : null;
    if (role) stage[role]++;
    stage.steps.push({
      n: ++n,
      kind: it.kind === 'lastKiller' ? 'last' : it.kind,
      role,
      remainingAfter: it.remainingAfter,
      ...(it.setIndex !== undefined ? { setIndex: it.setIndex } : {}),
    });
    stage.remainingAfter = before = it.remainingAfter;
  }

  return {
    ruleset,
    simple,
    issues: [...validateRuleset(ruleset, roster), ...(warning ? [warning] : [])],
    extraBans: simpleExtraBans({ bansPerTeam, setCount, poolSize: o.pool.length }),
    actions: stages.reduce((sum, s) => sum + s.first + s.second, 0),
    stages,
  };
}

/**
 * The pool of `size` killers closest to the ones chosen: the first `size` of them, or all of them
 * plus the first ones of `fill` not chosen yet.
 */
export function resizePool(chosen: readonly string[], size: number, fill: readonly string[]): string[] {
  const out = chosen.slice(0, size);
  const has = new Set(out);
  for (const k of fill) {
    if (out.length >= size) break;
    if (!has.has(k)) {
      has.add(k);
      out.push(k);
    }
  }
  return out;
}
