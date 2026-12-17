// Fixtures: a seeded RNG and the Community Cup 01 rulesets (the engine's acceptance test).
import type { Ruleset, Step } from './ruleset';

/** Deterministic [0, 1) generator (mulberry32). */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Community Cup 01: 15 killers, each with its designated map. */
const COMMUNITY_CUP_MAPS: Record<string, string> = {
  'the-blight': 'suffocation-pit',
  'the-cenobite': 'dead-dawg-saloon',
  'the-dark-lord': 'wretched-shop',
  'the-demogorgon': 'dead-sands',
  'the-doctor': 'dead-sands',
  'the-ghoul': 'ormond-lake-mine',
  'the-good-guy': 'dead-dawg-saloon',
  'the-hillbilly': 'blood-lodge',
  'the-mastermind': 'coal-tower-1',
  'the-nightmare': 'dead-dawg-saloon',
  'the-nurse': 'coal-tower-1',
  'the-oni': 'coal-tower-1',
  'the-spirit': 'wrecker-s-yard',
  'the-unknown': 'ormond-lake-mine',
  'the-wraith': 'dead-dawg-saloon',
};

/** Primary bans: A B B A A B B A A B (A = First). */
const PRIMARY_BANS: Step[] = (['first', 'second', 'second', 'first', 'first', 'second', 'second', 'first', 'first', 'second'] as const).map(
  (actor) => ({ type: 'ban', actor }),
);

/**
 * Group stage: both teams privately request ban-order control (choose who bans first) or the
 * second-pick right; a clash goes to a coin toss. 10 primary bans, then picks X (First) and Y
 * (Second, the second-pick holder). Two sets; the picker plays killer first. Three killers remain.
 */
export const communityCupGroup: Ruleset = {
  schemaVersion: 1,
  name: 'Community Cup 01 – Group stage',
  pool: Object.keys(COMMUNITY_CUP_MAPS),
  killerMaps: { ...COMMUNITY_CUP_MAPS },
  setCount: 2,
  sides: [{ type: 'picker' }, { type: 'picker' }],
  timer: { defaultSec: null },
  blocks: [
    {
      type: 'rights',
      id: 'rights',
      label: 'Rights',
      rights: [
        { kind: 'chooseFirst', phaseId: 'bans' },
        { kind: 'goSecond', phaseId: 'picks' },
      ],
      clash: { type: 'toss' },
    },
    { type: 'phase', id: 'bans', label: 'Primary bans', first: { type: 'right' }, steps: PRIMARY_BANS },
    {
      type: 'phase',
      id: 'picks',
      label: 'Primary picks',
      first: { type: 'right' },
      steps: [
        { type: 'pick', actor: 'first' },
        { type: 'pick', actor: 'second' },
      ],
    },
  ],
};

function finals(name: string, chooser: { type: 'team'; team: 'team1' } | { type: 'toss' }): Ruleset {
  return {
    ...communityCupGroup,
    name,
    setCount: 3,
    sides: [{ type: 'picker' }, { type: 'picker' }, { type: 'picker' }],
    blocks: [
      ...communityCupGroup.blocks,
      {
        type: 'phase',
        id: 'secondary',
        label: 'Secondary bans',
        first: { type: 'choice', chooser },
        steps: [
          { type: 'ban', actor: 'first' },
          { type: 'ban', actor: 'second' },
          { type: 'lastKiller', credit: 'lastBanner' },
        ],
      },
    ],
  };
}

/**
 * Finals (semifinal draft): the group draft plus a secondary ban phase. team1 (the group winner)
 * chooses who is C (First); C and D ban one each; the last killer is set 3, credited to D.
 */
export const communityCupFinals: Ruleset = finals('Community Cup 01 – Semifinal', { type: 'team', team: 'team1' });

/** Finals advance draft: as communityCupFinals, but a coin toss decides who assigns C/D. */
export const communityCupFinalsAdvance: Ruleset = finals('Community Cup 01 – Advance draft', { type: 'toss' });
