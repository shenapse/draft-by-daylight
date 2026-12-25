// Ruleset: the draft procedure, independent of any room. Rooms keep their own copy.
//
// Model in one paragraph: a ruleset is an ordered list of blocks. A `rights` block asks both teams to
// privately request one of two rights. A `phase` block has a First and a Second team (decided by
// `first`) and an ordered list of steps that refer to those roles, optionally
// run several times (`repeat`). Picks (and `lastKiller`) fill sets 1..setCount in order. After every block has run, each set's starting side is resolved from
// `sides[setIndex]` (or left open when that rule is `none`). Each killer may have any number of maps
// (`killerMaps`): none leaves the set without a map, one settles it with the killer, several start a map
// draft for that set (`mapDraft`) by the rule for that many maps, right after the killer or once every
// block has run.
import { z } from 'zod';

export const RULESET_SCHEMA_VERSION = 1 as const;

export const LIMITS = {
  maxSets: 15,
  maxBlocks: 30,
  maxStepsPerPhase: 120,
  maxTotalSteps: 200,
  maxRepeat: 50,
  maxPool: 200,
  maxMapsPerKiller: 100,
  maxMapBans: 100,
  nameMax: 80,
  labelMax: 40,
  timerMinSec: 5,
  timerMaxSec: 3600,
} as const;

/** Slugs from dbd-assets (`the-nurse`, `coal-tower-1`). */
export const SlugSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80);
/**
 * Block ids: short, chosen by the editor, unique within a ruleset. They key plain objects in draft
 * state, so names that collide with Object.prototype are refused.
 */
const RESERVED_IDS = new Set(['__proto__', 'constructor', 'prototype', 'hasOwnProperty', 'toString', 'valueOf']);
export const BlockIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,24}$/)
  .refine((s) => !RESERVED_IDS.has(s), { message: 'reserved id' });

export const TeamSlotSchema = z.enum(['team1', 'team2']);
export type TeamSlot = z.infer<typeof TeamSlotSchema>;
export const TEAM_SLOTS: readonly TeamSlot[] = ['team1', 'team2'];
export const otherTeam = (t: TeamSlot): TeamSlot => (t === 'team1' ? 'team2' : 'team1');

/** A role within one phase. */
export const RoleSchema = z.enum(['first', 'second']);
export type Role = z.infer<typeof RoleSchema>;

/**
 * A right a team can request in a `rights` block, always tied to one later phase.
 * - chooseFirst: the holder chooses which team is First in that phase.
 * - goFirst: the holder is First in that phase.
 * - goSecond: the holder is Second in that phase (the other team is First).
 */
export const RightSchema = z.object({
  kind: z.enum(['chooseFirst', 'goFirst', 'goSecond']),
  phaseId: BlockIdSchema,
});
export type Right = z.infer<typeof RightSchema>;

/**
 * Both teams requested the same right:
 * - toss: a coin toss; the winner receives the requested right, the other team the remaining one.
 * - priority: `team` receives the requested right.
 * - resubmit: both teams submit again, once; a second clash is settled by a coin toss.
 */
export const ClashRuleSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('toss') }),
  z.object({ type: z.literal('priority'), team: TeamSlotSchema }),
  z.object({ type: z.literal('resubmit') }),
]);
export type ClashRule = z.infer<typeof ClashRuleSchema>;

export const ChooserSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('team'), team: TeamSlotSchema }),
  /** A coin toss decides which team chooses. */
  z.object({ type: z.literal('toss') }),
]);
export type Chooser = z.infer<typeof ChooserSchema>;

/** Who is First in a phase. */
export const FirstSourceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('team'), team: TeamSlotSchema }),
  /** The coin toss winner is First. */
  z.object({ type: z.literal('toss') }),
  /** A team (fixed, or decided by a toss) chooses which team is First. */
  z.object({ type: z.literal('choice'), chooser: ChooserSchema }),
  /** Decided by the one right (in an earlier rights block) that targets this phase. */
  z.object({ type: z.literal('right') }),
  /** Same First team as an earlier phase. */
  z.object({ type: z.literal('samePhase'), phaseId: BlockIdSchema }),
  /** The earlier phase's Second team is First here. */
  z.object({ type: z.literal('oppositePhase'), phaseId: BlockIdSchema }),
]);
export type FirstSource = z.infer<typeof FirstSourceSchema>;

export const StepSchema = z.discriminatedUnion('type', [
  /** Public, sequential ban by the team in `actor` role. */
  z.object({ type: z.literal('ban'), actor: RoleSchema }),
  /** Public, sequential pick; fills the next set. */
  z.object({ type: z.literal('pick'), actor: RoleSchema }),
  /** The server bans a random available killer. Credited to no team. */
  z.object({ type: z.literal('randomBan') }),
  /**
   * Exactly one killer must remain; it fills the next set.
   * credit: lastBanner = the team that made the most recent team ban counts as its picker;
   * other = the other team; none = no team.
   */
  z.object({ type: z.literal('lastKiller'), credit: z.enum(['lastBanner', 'other', 'none']) }),
]);
export type Step = z.infer<typeof StepSchema>;

export const RightsBlockSchema = z.object({
  type: z.literal('rights'),
  id: BlockIdSchema,
  label: z.string().max(LIMITS.labelMax).optional(),
  rights: z.tuple([RightSchema, RightSchema]),
  clash: ClashRuleSchema,
});
export type RightsBlock = z.infer<typeof RightsBlockSchema>;

/**
 * Runs a phase's steps `times` times in total. The phase's First is decided once, before the first
 * run. With `swap`, the First and Second roles of the steps trade places on every other run.
 */
export const RepeatSchema = z.object({
  times: z.number().int().min(1).max(LIMITS.maxRepeat),
  swap: z.boolean(),
});
export type Repeat = z.infer<typeof RepeatSchema>;

export const PhaseBlockSchema = z
  .object({
    type: z.literal('phase'),
    id: BlockIdSchema,
    label: z.string().max(LIMITS.labelMax).optional(),
    first: FirstSourceSchema,
    /** The steps of one run. Use phaseSteps / stepAt / stepCount for what the draft runs. */
    steps: z.array(StepSchema).max(LIMITS.maxStepsPerPhase),
    /** Absent = the steps run once. */
    repeat: RepeatSchema.optional(),
    /** Per-action timer for this phase in seconds; overrides `timer.defaultSec`. null = no timer. */
    timerSec: z.number().int().min(LIMITS.timerMinSec).max(LIMITS.timerMaxSec).nullable().optional(),
  })
  .refine((p) => stepCount(p) <= LIMITS.maxStepsPerPhase, {
    path: ['repeat'],
    message: `at most ${LIMITS.maxStepsPerPhase} steps per phase, counting repeats`,
  });
export type PhaseBlock = z.infer<typeof PhaseBlockSchema>;

type Repeated = { steps: readonly Step[]; repeat?: Repeat | undefined };

/** Steps the draft runs in this phase, counting repeats. */
export const stepCount = (p: Repeated): number => p.steps.length * (p.repeat?.times ?? 1);

/** Where a run step (an index into phaseSteps) comes from: its index in `steps` and its run, both from 0. */
export const stepSource = (p: Repeated, index: number): { step: number; run: number } => ({
  step: index % p.steps.length,
  run: Math.floor(index / p.steps.length),
});

/** The run step at `index` (below stepCount), with its roles swapped if its run calls for it. */
export function stepAt(p: Repeated, index: number): Step {
  const { step, run } = stepSource(p, index);
  const s = p.steps[step]!;
  if (!p.repeat?.swap || run % 2 === 0 || (s.type !== 'ban' && s.type !== 'pick')) return s;
  return { ...s, actor: s.actor === 'first' ? 'second' : 'first' };
}

/** The steps the draft runs, repeats written out. `stepIndex` in draft state, plans and previews indexes this list. */
export const phaseSteps = (p: Repeated): Step[] => Array.from({ length: stepCount(p) }, (_, i) => stepAt(p, i));

export const BlockSchema = z.discriminatedUnion('type', [RightsBlockSchema, PhaseBlockSchema]);
export type Block = z.infer<typeof BlockSchema>;

/**
 * Who starts on killer in a set.
 * - picker: the team credited with the set's killer (default).
 * - opponent: the other team.
 * - toss: a coin toss; the winner starts on killer.
 * - choice: `chooser` chooses which team starts on killer.
 * - none: not decided in the draft; the set has no starting side (staff may still set one).
 */
export const SideRuleSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('picker') }),
  z.object({ type: z.literal('opponent') }),
  z.object({ type: z.literal('toss') }),
  z.object({
    type: z.literal('choice'),
    chooser: z.union([z.enum(['picker', 'opponent']), TeamSlotSchema]),
  }),
  z.object({ type: z.literal('none') }),
]);
export type SideRule = z.infer<typeof SideRuleSchema>;

/** A killer's maps: one slug, or a list of distinct slugs. No entry (or an empty list) = no map. */
export const KillerMapsSchema = z.record(SlugSchema, z.union([SlugSchema, z.array(SlugSchema).max(LIMITS.maxMapsPerKiller)]));
export type KillerMaps = z.infer<typeof KillerMapsSchema>;

/** The distinct maps of a killer, in the order they were set. */
export function mapsOf(killerMaps: KillerMaps | undefined, killer: string): string[] {
  const v = killerMaps && Object.prototype.hasOwnProperty.call(killerMaps, killer) ? killerMaps[killer] : undefined;
  return v === undefined ? [] : typeof v === 'string' ? [v] : [...new Set(v)];
}

/** `killerMaps` with this killer's maps replaced: a slug for one map, a list for several, no entry for none. */
export function withMaps(killerMaps: KillerMaps, killer: string, maps: readonly string[]): KillerMaps {
  const next = { ...killerMaps };
  const distinct = [...new Set(maps)];
  if (distinct.length === 0) delete next[killer];
  else next[killer] = distinct.length === 1 ? distinct[0]! : distinct;
  return next;
}

/** Maps assigned to killers in total. */
export const countMaps = (killerMaps: KillerMaps | undefined): number =>
  Object.keys(killerMaps ?? {}).reduce((n, k) => n + mapsOf(killerMaps, k).length, 0);

/** The killers of the pool by how many maps they have, fewest first. Only counts some killer has are listed. */
export function killersByMapCount(r: { pool: readonly string[]; killerMaps: KillerMaps }): { count: number; killers: string[] }[] {
  const by = new Map<number, string[]>();
  for (const k of new Set(r.pool)) {
    const n = mapsOf(r.killerMaps, k).length;
    by.set(n, [...(by.get(n) ?? []), k]);
  }
  return [...by].map(([count, killers]) => ({ count, killers })).sort((a, b) => a.count - b.count);
}

/** Whether any killer of the pool has several maps, so sets may need a map draft. */
export const needsMapDraft = (r: { pool: readonly string[]; killerMaps: KillerMaps }): boolean => r.pool.some((k) => mapsOf(r.killerMaps, k).length > 1);

/** A team seen from a set: the one credited with its killer, or the other one. */
export const SetTeamSchema = z.enum(['picker', 'opponent']);
export type SetTeam = z.infer<typeof SetTeamSchema>;

/**
 * How a set's map is settled when its killer has several maps.
 * - picker / opponent: that team picks the map.
 * - veto: the teams ban in turn, `first` first, `bans` times in total; then `pick` picks one of the rest.
 * One map left settles the set at once: with `bans` one below the number of maps, `pick` has nothing to do.
 */
export const MapRuleSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('picker') }),
  z.object({ type: z.literal('opponent') }),
  z.object({ type: z.literal('veto'), first: SetTeamSchema, bans: z.number().int().min(1).max(LIMITS.maxMapBans), pick: SetTeamSchema }),
]);
export type MapRule = z.infer<typeof MapRuleSchema>;

/** afterPick: right after each set's killer is settled. afterKillers: after every block, in set order, before the sides. */
const MapTimingSchema = z.enum(['afterPick', 'afterKillers']);

export const MapDraftSchema = z.object({
  timing: MapTimingSchema,
  /** The rule for killers with that many maps ('2' and up). Counts without one use DEFAULT_MAP_RULE. */
  byCount: z.record(z.string().regex(/^([2-9]|[1-9][0-9]|100)$/), MapRuleSchema),
});
export type MapDraft = z.infer<typeof MapDraftSchema>;

/**
 * The form before rules went by the number of maps: one rule per set. Still read, and played as
 * written, so that running rooms, results and saved templates keep their rules. The editor writes
 * `MapDraft` only (see mapRulesByCount).
 */
export const LegacyMapDraftSchema = z.object({
  timing: MapTimingSchema,
  /** Length must equal setCount. */
  sets: z.array(MapRuleSchema).max(LIMITS.maxSets),
});
export type LegacyMapDraft = z.infer<typeof LegacyMapDraftSchema>;

type WithMapDraft = { mapDraft?: MapDraft | LegacyMapDraft | undefined };

export const DEFAULT_MAP_RULE: MapRule = { type: 'picker' };
/** What applies to rulesets without `mapDraft`. */
export const mapTiming = (r: WithMapDraft): MapDraft['timing'] => r.mapDraft?.timing ?? 'afterPick';

/** The rule for a set whose killer has `count` maps (2 or more). Only the legacy form looks at the set. */
export function mapRuleOf(r: WithMapDraft, setIndex: number, count: number): MapRule {
  const d = r.mapDraft;
  return (d && ('byCount' in d ? d.byCount[count] : d.sets[setIndex])) ?? DEFAULT_MAP_RULE;
}

export interface MapStep {
  kind: 'ban' | 'pick';
  by: SetTeam;
}

/** The map draft's step after `done` bans (while more than one map is left). */
export function mapStepAt(rule: MapRule, done: number): MapStep {
  if (rule.type !== 'veto') return { kind: 'pick', by: rule.type };
  if (done >= rule.bans) return { kind: 'pick', by: rule.pick };
  const other: SetTeam = rule.first === 'picker' ? 'opponent' : 'picker';
  return { kind: 'ban', by: done % 2 === 0 ? rule.first : other };
}

/** Every step of a map draft over `count` maps. It ends with the pick, or with the ban that leaves one map. */
export function mapSteps(rule: MapRule, count: number): MapStep[] {
  const out: MapStep[] = [];
  while (count - out.length > 1 && out[out.length - 1]?.kind !== 'pick') out.push(mapStepAt(rule, out.length));
  return out;
}

/**
 * The map rules by number of maps, one for each number (2 and up) a killer of the pool has. Legacy
 * rules are converted: `exact` is false if the sets had rules that play out differently, in which
 * case set 1's rule is used.
 */
export function mapRulesByCount(r: WithMapDraft & { pool: readonly string[]; killerMaps: KillerMaps }): { mapDraft: MapDraft; exact: boolean } {
  const byCount: MapDraft['byCount'] = {};
  let exact = true;
  const legacy = r.mapDraft && !('byCount' in r.mapDraft) ? r.mapDraft.sets : [];
  for (const { count } of killersByMapCount(r)) {
    if (count < 2) continue;
    const rule = mapRuleOf(r, 0, count);
    const effect = JSON.stringify(mapSteps(rule, count));
    if (legacy.some((x) => JSON.stringify(mapSteps(x, count)) !== effect)) exact = false;
    byCount[count] = legacy.length && rule.type === 'veto' ? { ...rule, bans: Math.min(rule.bans, count - 1) } : { ...rule };
  }
  return { mapDraft: { timing: mapTiming(r), byCount }, exact };
}

export const RulesetSchema = z.object({
  schemaVersion: z.literal(RULESET_SCHEMA_VERSION),
  name: z.string().max(LIMITS.nameMax),
  /** Killer slugs available in the draft. Order is irrelevant; duplicates are invalid. */
  pool: z.array(SlugSchema).max(LIMITS.maxPool),
  /** Maps per killer slug; read them with `mapsOf`. */
  killerMaps: KillerMapsSchema,
  /** How sets whose killer has several maps settle on one. Absent = each picker picks, right after the killer. */
  mapDraft: z.union([MapDraftSchema, LegacyMapDraftSchema]).optional(),
  setCount: z.number().int().min(1).max(LIMITS.maxSets),
  /** One rule per set; length must equal setCount. */
  sides: z.array(SideRuleSchema).max(LIMITS.maxSets),
  timer: z.object({
    /** Default per-action timer in seconds; null = off. */
    defaultSec: z.number().int().min(LIMITS.timerMinSec).max(LIMITS.timerMaxSec).nullable(),
  }),
  blocks: z.array(BlockSchema).max(LIMITS.maxBlocks),
});
export type Ruleset = z.infer<typeof RulesetSchema>;

/** A reusable killer pool (saved locally or exported as JSON). */
export const KillerPoolSchema = z.object({
  kind: z.literal('killerPool'),
  schemaVersion: z.literal(1),
  name: z.string().max(LIMITS.nameMax),
  killers: z.array(SlugSchema).max(LIMITS.maxPool),
  killerMaps: KillerMapsSchema.optional(),
});
export type KillerPool = z.infer<typeof KillerPoolSchema>;

/** The JSON export envelope for a ruleset. */
export const RulesetFileSchema = z.object({
  kind: z.literal('ruleset'),
  ruleset: RulesetSchema,
});
export type RulesetFile = z.infer<typeof RulesetFileSchema>;
