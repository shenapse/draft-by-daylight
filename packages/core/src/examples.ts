// Worked examples of house rules for the organizer guide, each a complete ruleset that can be opened
// in the editor. Blocks carry no labels: those would be in one language.
import { buildSimpleRuleset } from './engine';
import { RULESET_SCHEMA_VERSION, type Block, type Role, type Ruleset, type SideRule, type Step } from './ruleset';
import { BUILT_IN_TEMPLATES } from './template';

export type RuleExampleId =
  | 'twoSets'
  | 'snake'
  | 'midBans'
  | 'seed'
  | 'winnerChooses'
  | 'swapPhase'
  | 'rights'
  | 'repeat'
  | 'randomBans'
  | 'neutralLast';

export interface RuleExample {
  id: RuleExampleId;
  /** Which sequence type of the editor makes it. */
  seq: 'simple' | 'custom';
  ruleset: Ruleset;
}

const POOL = BUILT_IN_TEMPLATES.find((x) => x.id === 'builtin-team')!.template.ruleset.pool;

const role = (c: string): Role => (c === 'F' ? 'first' : 'second');
const bans = (pattern: string): Step[] => [...pattern].map((c) => ({ type: 'ban', actor: role(c) }));
const picks = (pattern: string): Step[] => [...pattern].map((c) => ({ type: 'pick', actor: role(c) }));
const LAST: Step = { type: 'lastKiller', credit: 'lastBanner' };
/** 3 bans each, 1 pick each, 1 ban each, the last killer: 11 killers, as the built-in 1v1. */
const STANDARD: Step[] = [...bans('FSFSFS'), ...picks('FS'), ...bans('FS'), LAST];

const none = (n: number): SideRule[] => Array.from({ length: n }, () => ({ type: 'none' }));

const custom = (id: RuleExampleId, poolSize: number, setCount: number, blocks: Block[], sides = none(setCount)): RuleExample => ({
  id,
  seq: 'custom',
  ruleset: {
    schemaVersion: RULESET_SCHEMA_VERSION,
    name: '',
    pool: POOL.slice(0, poolSize),
    killerMaps: {},
    setCount,
    sides,
    timer: { defaultSec: null },
    blocks,
  },
});

const simple = (id: RuleExampleId, poolSize: number, setCount: number, bansPerTeam: number, order: 'alternating' | 'snake'): RuleExample => ({
  id,
  seq: 'simple',
  ruleset: { ...buildSimpleRuleset({ name: '', pool: POOL.slice(0, poolSize), bansPerTeam, setCount, order }), sides: none(setCount) },
});

export const RULE_EXAMPLES: readonly RuleExample[] = [
  simple('twoSets', 15, 2, 3, 'alternating'),
  simple('snake', 11, 3, 3, 'snake'),
  custom('midBans', 13, 5, [{ type: 'phase', id: 'p1', first: { type: 'toss' }, steps: [...bans('FSFS'), ...picks('FS'), ...bans('SFSF'), ...picks('SF'), LAST] }]),
  custom('seed', 11, 3, [{ type: 'phase', id: 'p1', first: { type: 'team', team: 'team1' }, steps: STANDARD }]),
  custom('winnerChooses', 11, 3, [{ type: 'phase', id: 'p1', first: { type: 'choice', chooser: { type: 'toss' } }, steps: STANDARD }]),
  custom('swapPhase', 11, 3, [
    { type: 'phase', id: 'p1', first: { type: 'toss' }, steps: bans('FSFSFS') },
    { type: 'phase', id: 'p2', first: { type: 'oppositePhase', phaseId: 'p1' }, steps: [...picks('FS'), ...bans('FS'), LAST] },
  ]),
  custom('rights', 15, 2, [
    {
      type: 'rights',
      id: 'r1',
      rights: [
        { kind: 'chooseFirst', phaseId: 'p1' },
        { kind: 'goSecond', phaseId: 'p2' },
      ],
      clash: { type: 'toss' },
    },
    { type: 'phase', id: 'p1', first: { type: 'right' }, steps: bans('FSSFFSSFFS') },
    { type: 'phase', id: 'p2', first: { type: 'right' }, steps: picks('FS') },
  ]),
  custom('repeat', 11, 3, [
    { type: 'phase', id: 'p1', first: { type: 'toss' }, steps: bans('FS'), repeat: { times: 3, swap: true } },
    { type: 'phase', id: 'p2', first: { type: 'samePhase', phaseId: 'p1' }, steps: [...picks('FS'), ...bans('FS'), LAST] },
  ]),
  custom('randomBans', 11, 3, [
    { type: 'phase', id: 'p1', first: { type: 'toss' }, steps: [{ type: 'randomBan' }, { type: 'randomBan' }, ...bans('FSFS'), ...picks('FS'), ...bans('FS'), LAST] },
  ]),
  custom(
    'neutralLast',
    11,
    3,
    [{ type: 'phase', id: 'p1', first: { type: 'toss' }, steps: [...STANDARD.slice(0, -1), { type: 'lastKiller', credit: 'none' }] }],
    [{ type: 'picker' }, { type: 'picker' }, { type: 'toss' }],
  ),
];
