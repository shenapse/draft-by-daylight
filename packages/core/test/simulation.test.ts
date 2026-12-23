import { describe, expect, it } from 'vitest';
import {
  applyAction,
  buildSimpleRuleset,
  communityCupFinals,
  communityCupFinalsAdvance,
  communityCupGroup,
  draftViewFor,
  drawRandomPlan,
  hasErrors,
  replay,
  seededRng,
  undoLast,
  validateRuleset,
  type DraftLog,
  type DraftState,
  type Roster,
  type Ruleset,
  type TeamSlot,
} from '../src';
import rosterJson from '../src/roster.json';
import { Draft, expectConsistent, T0 } from './helpers';

const roster = rosterJson as unknown as Roster;
const allKillers = roster.killers.map((k) => k.id);

/** Random Simple rulesets that validate: pool sized so the odd decider works. */
function randomSimple(rng: () => number): Ruleset {
  const setCount = 1 + Math.floor(rng() * 7);
  const bansPerTeam = Math.floor(rng() * 4);
  const odd = setCount % 2 === 1;
  const minPool = 2 * bansPerTeam + setCount;
  const poolSize = odd ? minPool + Math.floor(rng() * 5) : minPool + Math.floor(rng() * 10);
  const start = Math.floor(rng() * (allKillers.length - poolSize));
  const pool = allKillers.slice(start, start + poolSize);
  const order = rng() < 0.5 ? 'alternating' : 'snake';
  // Odd set counts need at least one team ban before the last killer.
  const r = buildSimpleRuleset({ name: 'sim', pool, bansPerTeam: odd && bansPerTeam === 0 && poolSize === setCount ? 1 : bansPerTeam, setCount, order });
  return hasErrors(validateRuleset(r)) ? buildSimpleRuleset({ name: 'sim', pool: allKillers.slice(0, 12), bansPerTeam: 2, setCount: 2, order }) : r;
}

/** Variants that exercise toss/choice sides, random bans, resubmit and priority clashes. */
function variants(): Ruleset[] {
  const group = communityCupGroup;
  const resubmit: Ruleset = { ...group, blocks: group.blocks.map((b) => (b.type === 'rights' ? { ...b, clash: { type: 'resubmit' } } : b)) as Ruleset['blocks'] };
  const priority: Ruleset = { ...group, blocks: group.blocks.map((b) => (b.type === 'rights' ? { ...b, clash: { type: 'priority', team: 'team2' } } : b)) as Ruleset['blocks'] };
  const randomBans: Ruleset = {
    ...communityCupFinals,
    sides: [{ type: 'toss' }, { type: 'choice', chooser: 'opponent' }, { type: 'choice', chooser: 'team2' }],
    blocks: communityCupFinals.blocks.map((b) =>
      b.type === 'phase' && b.id === 'bans' ? { ...b, steps: b.steps.map((s, i) => (i % 3 === 2 ? { type: 'randomBan' as const } : s)) } : b,
    ),
  };
  const maps = roster.maps.map((m) => m.id);
  const withMaps = (r: Ruleset, timing: 'afterPick' | 'afterKillers'): Ruleset => ({
    ...r,
    killerMaps: Object.fromEntries(r.pool.map((k, i) => [k, maps.slice(i, i + (i % 5))])),
    mapDraft: {
      timing,
      byCount: { 2: { type: 'opponent' }, 3: { type: 'veto', first: 'opponent', bans: 2, pick: 'picker' }, 4: { type: 'veto', first: 'picker', bans: 2, pick: 'opponent' } },
    },
  });
  /** The earlier form with one rule per set. */
  const perSet = (r: Ruleset): Ruleset => ({
    ...r,
    mapDraft: {
      timing: 'afterPick',
      sets: r.sides.map((_, i) => ([{ type: 'veto', first: 'opponent', bans: 2, pick: 'picker' }, { type: 'opponent' }, { type: 'veto', first: 'picker', bans: 9, pick: 'opponent' }] as const)[i % 3]!),
    },
  });
  return [communityCupGroup, communityCupFinals, communityCupFinalsAdvance, resubmit, priority, randomBans, withMaps(communityCupGroup, 'afterPick'), withMaps(randomBans, 'afterKillers'), perSet(withMaps(communityCupFinals, 'afterPick'))];
}

function checkInvariants(r: Ruleset, s: DraftState, log?: DraftLog) {
  expectConsistent(r, s, Object.values(log?.randomBans ?? {}));
  for (const t of ['team1', 'team2', null] as const) {
    const v = draftViewFor(s, t);
    expect(v).not.toHaveProperty('hiddenSubmissions');
    if (t === null) expect(v.mySubmission).toBeNull();
  }
  // Selections are made by the team the step names.
  for (const h of s.history) {
    if (h.type === 'ban' && !h.random) expect(h.team).not.toBeNull();
    if (h.type === 'ban' && h.random) expect(h.team).toBeNull();
  }
}

/** Play with random legal moves, random undos (validated against a state stack) and final overrides. */
function play(r: Ruleset, seed: number): DraftState {
  const rng = seededRng(seed);
  const d = new Draft(r, drawRandomPlan(r, seededRng(seed + 100_000)), false);
  const team = (): TeamSlot => (rng() < 0.5 ? 'team1' : 'team2');
  const states: DraftState[] = [d.state]; // state after i actions
  let undos = 0;
  for (let guard = 0; guard < 2000 && d.state.status !== 'complete'; guard++) {
    checkInvariants(r, d.state, d.log);
    if (d.log.actions.length > 0 && rng() < 0.15 && undos < 20) {
      undos++;
      d.log = undoLast(d.log)!.log;
      d.state = replay(r, d.plan, d.log, T0);
      states.pop();
      // Same as before the undone action, except revealed rights (which survive undo) — compare the draft part.
      const prev = states[states.length - 1]!;
      expect(d.state.sets).toEqual(prev.sets);
      expect(d.state.bans).toEqual(prev.bans);
      expect(d.state.pending).toEqual(prev.pending);
      continue;
    }
    const p = d.state.pending!;
    if (p.type === 'confirmToss') {
      // Like submissions, confirmations are never undone: they update the current state.
      d.confirm(!p.confirmed.team1 && (p.confirmed.team2 || rng() < 0.5) ? 'team1' : 'team2');
      states[states.length - 1] = d.state;
      continue;
    }
    if (p.type === 'rights') {
      const t: TeamSlot = !p.submitted.team1 && (p.submitted.team2 || rng() < 0.5) ? 'team1' : 'team2';
      d.submit(t, rng() < 0.5 ? 0 : 1);
      states[states.length - 1] = d.state;
      continue;
    }
    if (p.type === 'select') {
      const av = d.state.available;
      expect(av.length).toBeGreaterThan(0);
      d.select(av[Math.floor(rng() * av.length)]!);
    } else if (p.type === 'selectMap') {
      d.act({ kind: 'selectMap', map: p.options[Math.floor(rng() * p.options.length)]! });
    } else {
      d.act({ kind: p.type, team: team() });
    }
    expect(d.state.actionsApplied).toBe(d.log.actions.length);
    states.push(d.state);
  }
  expect(d.state.status).toBe('complete');
  checkInvariants(r, d.state);

  // A few staff overrides with legal values.
  for (let i = 0; i < 3; i++) {
    const setIndex = Math.floor(rng() * r.setCount);
    const choices = [d.state.sets[setIndex]!.killer!, ...d.state.available];
    d.act({ kind: 'override', setIndex, killer: choices[Math.floor(rng() * choices.length)]!, killerFirst: team() }, null, true);
    while (d.state.pending?.type === 'selectMap') {
      const { options } = d.state.pending;
      expect(d.state.pending.setIndex).toBe(setIndex);
      d.act({ kind: 'selectMap', map: options[Math.floor(rng() * options.length)]! });
    }
    checkInvariants(r, d.state);
  }
  // Replaying the final log from scratch gives the same state.
  expect(replay(r, d.plan, d.log, T0)).toEqual(d.state);
  return d.state;
}

describe('seeded random simulations', () => {
  it('300 random Simple rulesets complete with no repeated killer', () => {
    const rng = seededRng(42);
    for (let i = 0; i < 300; i++) {
      const r = randomSimple(rng);
      expect(validateRuleset(r, roster)).toEqual([]);
      const s = play(r, i);
      expect(s.sets).toHaveLength(r.setCount);
    }
  });

  it('300 runs over Community Cup fixtures and variants', () => {
    const rs = variants();
    for (const r of rs) expect(hasErrors(validateRuleset(r, roster))).toBe(false);
    for (let i = 0; i < 300; i++) {
      const r = rs[i % rs.length]!;
      const s = play(r, 10_000 + i);
      expect(s.available.length).toBe(r.setCount === 2 ? 3 : 0);
    }
  });

  it('replay stops at the first record that does not fit', () => {
    const d = new Draft(communityCupGroup);
    d.submit('team1', 0);
    d.submit('team2', 1);
    d.act({ kind: 'chooseFirst', team: 'team1' });
    d.select('the-nurse');
    const bad = { action: { kind: 'select' as const, killer: 'the-nurse' }, team: 'team2' as const, byStaff: false, at: T0 + 99 };
    const good = { action: { kind: 'select' as const, killer: 'the-oni' }, team: 'team2' as const, byStaff: false, at: T0 + 100 };
    const s = replay(d.r, d.plan, { ...d.log, actions: [...d.log.actions, bad, good] }, T0);
    expect(s.actionsApplied).toBe(2);
    expect(s).toEqual({ ...d.state });
    expect(applyAction(d.r, d.plan, d.log, T0, good).ok).toBe(true);
  });
});
