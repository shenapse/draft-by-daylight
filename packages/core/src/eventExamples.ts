// Finished setups for events, shown in the organizer guide: each one is a whole room (settings and
// rules), so opening it in the editor gives exactly what the guide describes. Names are left to the
// guide: they would be in one language.
import { buildSimpleRuleset } from './engine/presets';
import type { SimpleOptions } from './engine/types';
import { RULESET_SCHEMA_VERSION, type Role, type Ruleset, type Step } from './ruleset';
import { BUILT_IN_TEMPLATES, ROOM_TEMPLATE_SCHEMA_VERSION, type RoomTemplate } from './template';

export type EventExampleId = 'casualDuel' | 'quickDuel' | 'teamGroups' | 'final' | 'stream';

export interface EventExample {
  id: EventExampleId;
  config: RoomTemplate['config'];
  ruleset: Ruleset;
  /** What was entered in Simple to get these rules. A best of 1 does not tell: its initial and extra bans run together. */
  simple?: Pick<SimpleOptions, 'bansPerTeam' | 'setCount' | 'order'>;
}

const duel = BUILT_IN_TEMPLATES.find((x) => x.id === 'builtin-1v1')!.template;

const DUEL_9 = duel.ruleset.pool.filter((k) => k !== 'the-cannibal' && k !== 'the-pig');
const TEAM_13 = [
  'the-blight',
  'the-cannibal',
  'the-cenobite',
  'the-dark-lord',
  'the-demogorgon',
  'the-doctor',
  'the-ghoul',
  'the-hillbilly',
  'the-mastermind',
  'the-nurse',
  'the-oni',
  'the-spirit',
  'the-wraith',
];
const TEAM_15 = [...TEAM_13, 'the-clown', 'the-pig'];
const TEAM_19 = [...TEAM_15, 'the-artist', 'the-dredge', 'the-lich', 'the-unknown'];

const steps = (type: 'ban' | 'pick', pattern: string): Step[] =>
  [...pattern].map((c) => ({ type, actor: (c === 'F' ? 'first' : 'second') satisfies Role }));
const LAST: Step = { type: 'lastKiller', credit: 'lastBanner' };

const simple = (pool: string[], bansPerTeam: number, setCount: number, timerSec: number): Pick<EventExample, 'ruleset' | 'simple'> => {
  const settings = { bansPerTeam, setCount, order: 'alternating' as const };
  const r = buildSimpleRuleset({ name: '', pool, ...settings });
  return { ruleset: { ...r, sides: r.sides.map(() => ({ type: 'none' })), timer: { defaultSec: timerSec } }, simple: settings };
};

const team: RoomTemplate['config'] = {
  teamNames: ['', ''],
  sideNames: 'captain',
  mode: 'staffed',
  startMode: 'auto',
  joinMode: 'perTeam',
  captainGraceSec: 60,
  maxTeamMembers: 5,
};

export const EVENT_EXAMPLES: readonly EventExample[] = [
  // The built-in 1v1 as it is.
  { id: 'casualDuel', config: duel.config, ruleset: { ...duel.ruleset, name: '' }, simple: { bansPerTeam: 3, setCount: 3, order: 'alternating' } },
  {
    id: 'quickDuel',
    config: { ...team, sideNames: 'player', maxTeamMembers: 1 },
    ...simple(DUEL_9, 3, 1, 30),
  },
  { id: 'teamGroups', config: team, ...simple(TEAM_15, 5, 3, 45) },
  {
    id: 'final',
    config: { ...team, startMode: 'staff', captainGraceSec: 90, maxTeamMembers: 8 },
    ruleset: {
      schemaVersion: RULESET_SCHEMA_VERSION,
      name: '',
      pool: TEAM_19,
      killerMaps: {},
      setCount: 5,
      sides: [{ type: 'picker' }, { type: 'picker' }, { type: 'picker' }, { type: 'picker' }, { type: 'toss' }],
      timer: { defaultSec: 60 },
      blocks: [
        {
          type: 'phase',
          id: 'p1',
          // Team 1 is the higher seed.
          first: { type: 'choice', chooser: { type: 'team', team: 'team1' } },
          steps: [...steps('ban', 'FSFSFSFSFS'), ...steps('pick', 'FSFS'), ...steps('ban', 'FSFS'), LAST],
        },
      ],
    },
  },
  {
    id: 'stream',
    config: { ...team, startMode: 'staff' },
    ruleset: {
      schemaVersion: RULESET_SCHEMA_VERSION,
      name: '',
      pool: TEAM_13,
      killerMaps: {},
      setCount: 3,
      sides: [{ type: 'none' }, { type: 'none' }, { type: 'none' }],
      timer: { defaultSec: 60 },
      blocks: [
        { type: 'phase', id: 'p1', first: { type: 'toss' }, steps: steps('ban', 'FSFSFSFS'), timerSec: 30 },
        { type: 'phase', id: 'p2', first: { type: 'samePhase', phaseId: 'p1' }, steps: [...steps('pick', 'FS'), ...steps('ban', 'FS'), LAST] },
      ],
    },
  },
];

/** The template an example turns into. */
export const eventTemplate = (e: EventExample, name: string): RoomTemplate => ({
  kind: 'roomTemplate',
  schemaVersion: ROOM_TEMPLATE_SCHEMA_VERSION,
  name,
  title: { text: name, appendDate: true },
  config: structuredClone(e.config),
  ruleset: structuredClone(e.ruleset),
});
