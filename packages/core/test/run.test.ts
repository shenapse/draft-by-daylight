import { describe, expect, it } from 'vitest';
import {
  actingTeams,
  applyAction,
  applySubmission,
  applyTossConfirm,
  communityCupFinals,
  communityCupGroup,
  draftViewFor,
  drawRandomPlan,
  pendingKey,
  replay,
  seededRng,
  timerFor,
  undoLast,
  validateRuleset,
  type DraftActionRecord,
  type DraftLog,
  type Ruleset,
} from '../src';
import { Draft, expectConsistent, plan, T0 } from './helpers';

const POOL = ['k-a', 'k-b', 'k-c', 'k-d', 'k-e', 'k-f'];

/** Exercises every automatic path: priority/resubmit rights, random ban, all first sources and side rules. */
const kitchenSink: Ruleset = {
  schemaVersion: 1,
  name: 'sink',
  pool: POOL,
  killerMaps: { 'k-a': 'm-a', 'k-e': 'm-e' },
  setCount: 4,
  sides: [{ type: 'toss' }, { type: 'opponent' }, { type: 'choice', chooser: 'picker' }, { type: 'choice', chooser: 'team1' }],
  timer: { defaultSec: 30 },
  blocks: [
    { type: 'rights', id: 'r1', rights: [{ kind: 'goFirst', phaseId: 'a' }, { kind: 'goSecond', phaseId: 'b' }], clash: { type: 'priority', team: 'team2' } },
    { type: 'rights', id: 'r2', rights: [{ kind: 'chooseFirst', phaseId: 'c' }, { kind: 'goFirst', phaseId: 'd' }], clash: { type: 'resubmit' } },
    { type: 'phase', id: 'a', first: { type: 'right' }, steps: [{ type: 'ban', actor: 'first' }, { type: 'randomBan' }], timerSec: 10 },
    { type: 'phase', id: 'b', first: { type: 'right' }, steps: [{ type: 'pick', actor: 'second' }], timerSec: null },
    { type: 'phase', id: 'c', first: { type: 'right' }, steps: [{ type: 'pick', actor: 'first' }] },
    { type: 'phase', id: 'd', first: { type: 'right' }, steps: [{ type: 'pick', actor: 'second' }] },
    { type: 'phase', id: 'e', first: { type: 'oppositePhase', phaseId: 'a' }, steps: [{ type: 'ban', actor: 'first' }, { type: 'lastKiller', credit: 'other' }] },
  ],
};

describe('replay basics', () => {
  it('kitchen sink: priority clash, resubmit then toss, random ban, sides', () => {
    const p = plan(
      { 'rights:r2:clash': 'team1', 'side:0': 'team2' },
      { 'phase:a:step:1': ['k-a', 'k-c', 'k-b', 'k-d', 'k-e', 'k-f'] },
    );
    const d = new Draft(kitchenSink, p);
    // r1: both want goFirst in a → priority team2
    d.submit('team1', 0);
    d.submit('team2', 0);
    expect(d.state.rights.r1).toMatchObject({ holders: ['team2', 'team1'], resolvedBy: 'priority' });
    expect(d.state.rights.r1).not.toHaveProperty('tossWinner');
    // r2: clash → resubmit round 2
    d.submit('team1', 1);
    d.submit('team2', 1);
    expect(d.state.pending).toEqual({ type: 'rights', blockId: 'r2', round: 2, submitted: { team1: false, team2: false } });
    expect(d.state.rights.r2).toBeUndefined();
    expect(d.log.submissions['r2:1']).toBeDefined();
    // round 2 clash again → toss (team1 wins, gets goFirst in d)
    d.submit('team2', 1);
    d.submit('team1', 1);
    expect(d.state.rights.r2).toEqual({
      blockId: 'r2',
      rounds: [
        { round: 1, requests: { team1: 1, team2: 1 } },
        { round: 2, requests: { team1: 1, team2: 1 } },
      ],
      holders: ['team2', 'team1'],
      resolvedBy: 'toss',
      tossWinner: 'team1',
    });
    // a: team2 goFirst
    expect(d.state.phaseFirst.a).toBe('team2');
    expect(timerFor(kitchenSink, d.state)).toBe(10);
    d.expectSelect('ban', 'team2');
    d.select('k-a');
    // random ban takes the first available in the shuffled order: k-a is gone → k-c
    expect(d.state.bans.at(-1)).toEqual({ killer: 'k-c', by: null, phaseId: 'a', stepIndex: 1 });
    // b: team1 holds goSecond → team2 First; pick by second = team1
    expect(d.state.phaseFirst.b).toBe('team2');
    expect(timerFor(kitchenSink, d.state)).toBeNull();
    d.expectSelect('pick', 'team1');
    d.select('k-b');
    // c: team2 holds chooseFirst
    expect(d.state.pending).toEqual({ type: 'chooseFirst', team: 'team2', phaseId: 'c' });
    expect(timerFor(kitchenSink, d.state)).toBe(30);
    d.act({ kind: 'chooseFirst', team: 'team1' });
    d.expectSelect('pick', 'team1');
    d.select('k-d');
    // d: team1 goFirst → pick by second = team2
    d.expectSelect('pick', 'team2');
    d.select('k-e');
    // e: opposite of a (team2 first in a) → team1 First; ban by team1, last killer credited to the other team (team2)
    expect(d.state.phaseFirst.e).toBe('team1');
    d.expectSelect('ban', 'team1');
    d.select('k-f');
    // Six killers are too few for this ruleset (it fails validation): the last killer finds none and is skipped, no throw.
    expect(d.state.sets).toHaveLength(3);
    expect(d.state.status).toBe('inProgress');
  });

  it('kitchen sink end to end with the last killer and every side rule', () => {
    const r: Ruleset = { ...kitchenSink, pool: [...POOL, 'k-g'] };
    const p = plan({ 'rights:r2:clash': 'team2', 'side:0': 'team2' }, { 'phase:a:step:1': ['k-g', 'k-a'] });
    const d = new Draft(r, p);
    d.submit('team1', 0);
    d.submit('team2', 1); // r1 distinct: team1 goFirst a, team2 goSecond b
    d.submit('team1', 0);
    d.submit('team2', 1); // r2 distinct: team1 chooseFirst c, team2 goFirst d
    d.select('k-a'); // team1 bans
    expect(d.state.bans.map((b) => b.killer)).toEqual(['k-a', 'k-g']);
    d.expectSelect('pick', 'team2'); // b: First = team1 (other of goSecond holder team2), second = team2
    d.select('k-b');
    expect(d.state.pending).toMatchObject({ type: 'chooseFirst', team: 'team1' });
    d.act({ kind: 'chooseFirst', team: 'team2' });
    d.expectSelect('pick', 'team2');
    d.select('k-c');
    d.expectSelect('pick', 'team1'); // d: team2 First
    d.select('k-d');
    d.expectSelect('ban', 'team2'); // e: opposite of a (team1) → team2
    d.select('k-e');
    // last killer k-f, credit other → team1
    expect(d.state.sets[3]).toMatchObject({ killer: 'k-f', pickedBy: 'team1', map: null });
    // sides: set 0 toss → team2; set 1 opponent of team2 → team1; set 2 picker (team1) chooses
    expect(d.state.sets[0]!.killerFirst).toBe('team2');
    expect(d.state.sets[1]!.killerFirst).toBe('team1');
    expect(d.state.pending).toEqual({ type: 'chooseSide', team: 'team1', setIndex: 2 });
    expect(timerFor(r, d.state)).toBe(30);
    d.act({ kind: 'chooseSide', team: 'team2' });
    expect(d.state.pending).toEqual({ type: 'chooseSide', team: 'team1', setIndex: 3 });
    d.act({ kind: 'chooseSide', team: 'team1' });
    expect(d.state.status).toBe('complete');
    expect(timerFor(r, d.state)).toBeNull();
    expect(d.state.sets.map((s) => s.killerFirst)).toEqual(['team2', 'team1', 'team2', 'team1']);
    expect(d.state.history.filter((h) => h.type === 'side').map((h) => (h.type === 'side' ? [h.via, h.chooser] : null))).toEqual([
      ['toss', undefined],
      ['opponent', undefined],
      ['choice', 'team1'],
      ['choice', 'team1'],
    ]);
    expectConsistent(r, d.state);
  });

  it('sides set to none are not decided in the draft', () => {
    const r: Ruleset = {
      schemaVersion: 1,
      name: 'no sides',
      pool: POOL,
      killerMaps: {},
      setCount: 2,
      sides: [{ type: 'none' }, { type: 'choice', chooser: 'team2' }],
      timer: { defaultSec: null },
      blocks: [{ type: 'phase', id: 'a', first: { type: 'team', team: 'team1' }, steps: [{ type: 'pick', actor: 'first' }, { type: 'pick', actor: 'second' }] }],
    };
    expect(validateRuleset(r)).toEqual([]);
    const d = new Draft(r);
    d.select('k-a');
    d.select('k-b');
    // set 1 is skipped: straight to set 2's choice
    expect(d.state.pending).toEqual({ type: 'chooseSide', team: 'team2', setIndex: 1 });
    d.act({ kind: 'chooseSide', team: 'team1' });
    expect(d.state.status).toBe('complete');
    expect(d.state.sets.map((s) => s.killerFirst)).toEqual([null, 'team1']);
    expect(d.state.history.filter((e) => e.type === 'side').map((e) => e.type === 'side' && e.setIndex)).toEqual([1]);
    expectConsistent(r, d.state);

    // every set off: the draft completes on the last pick, and staff can still set a side
    const off = new Draft({ ...r, sides: [{ type: 'none' }, { type: 'none' }] });
    off.select('k-a');
    off.select('k-b');
    expect(off.state.status).toBe('complete');
    expect(off.state.sets.map((s) => s.killerFirst)).toEqual([null, null]);
    expect(off.state.history.some((e) => e.type === 'side' || e.type === 'toss')).toBe(false);
    off.act({ kind: 'override', setIndex: 0, killerFirst: 'team2' }, null, true);
    expect(off.state.sets[0]).toMatchObject({ killerFirst: 'team2', overridden: true });
    expectConsistent(off.r, off.state);
  });

  it('team, toss and samePhase first sources; timestamps', () => {
    const r: Ruleset = {
      schemaVersion: 1,
      name: 't',
      pool: POOL,
      killerMaps: {},
      setCount: 1,
      sides: [{ type: 'picker' }],
      timer: { defaultSec: null },
      blocks: [
        { type: 'phase', id: 'a', first: { type: 'team', team: 'team2' }, steps: [{ type: 'randomBan' }] },
        { type: 'phase', id: 'b', first: { type: 'toss' }, steps: [{ type: 'ban', actor: 'second' }] },
        { type: 'phase', id: 'c', first: { type: 'samePhase', phaseId: 'b' }, steps: [{ type: 'randomBan' }, { type: 'pick', actor: 'first' }] },
      ],
    };
    const d = new Draft(r, plan({ 'phase:b:first': 'team1' }, { 'phase:a:step:0': ['k-f'], 'phase:c:step:0': ['k-a', 'k-b'] }));
    expect(d.state.history).toEqual([
      { type: 'first', phaseId: 'a', team: 'team2', via: 'team', at: T0, byStaff: false },
      { type: 'ban', killer: 'k-f', team: null, random: true, phaseId: 'a', stepIndex: 0, at: T0, byStaff: false },
      { type: 'toss', purpose: 'phaseFirst', key: 'phase:b:first', winner: 'team1', at: T0, byStaff: false },
      { type: 'first', phaseId: 'b', team: 'team1', via: 'toss', at: T0, byStaff: false },
    ]);
    d.expectSelect('ban', 'team2');
    d.act({ kind: 'select', killer: 'k-a' }, 'team2', true);
    const at = d.clock;
    expect(d.state.history.slice(4)).toEqual([
      { type: 'ban', killer: 'k-a', team: 'team2', random: false, phaseId: 'b', stepIndex: 0, at, byStaff: true },
      { type: 'first', phaseId: 'c', team: 'team1', via: 'phase', at, byStaff: false },
      { type: 'ban', killer: 'k-b', team: null, random: true, phaseId: 'c', stepIndex: 0, at, byStaff: false },
    ]);
  });
});

describe('coin toss confirmation', () => {
  const r: Ruleset = {
    schemaVersion: 1,
    name: 'c',
    pool: POOL,
    killerMaps: {},
    setCount: 1,
    sides: [{ type: 'toss' }],
    timer: { defaultSec: 30 },
    blocks: [{ type: 'phase', id: 'p', first: { type: 'toss' }, steps: [{ type: 'ban', actor: 'first' }, { type: 'pick', actor: 'second' }] }],
  };
  const tosses = plan({ 'phase:p:first': 'team2', 'side:0': 'team1' });

  it('waits after each toss until both teams confirm, with no timer', () => {
    const d = new Draft(r, tosses, false);
    const waiting = { type: 'confirmToss', key: 'phase:p:first', purpose: 'phaseFirst', winner: 'team2' } as const;
    expect(d.state.pending).toEqual({ ...waiting, confirmed: { team1: false, team2: false } });
    expect(d.state.history.map((h) => h.type)).toEqual(['toss']);
    expect(timerFor(r, d.state)).toBeNull();
    expect(actingTeams(d.state.pending)).toEqual(['team1', 'team2']);
    expect(pendingKey(d.state.pending)).toBe('toss:phase:p:first');
    // Nothing else can happen meanwhile.
    expect(applyAction(r, d.plan, d.log, T0, { action: { kind: 'select', killer: 'k-a' }, team: 'team2', byStaff: false, at: T0 })).toEqual({
      ok: false,
      error: 'wrong_pending',
    });

    d.confirm('team2', true);
    expect(d.state.pending).toEqual({ ...waiting, confirmed: { team1: false, team2: true } });
    expect(actingTeams(d.state.pending)).toEqual(['team1']);
    expect(applyTossConfirm(r, d.plan, d.log, T0, 'team2', { byStaff: false, at: d.tick() })).toEqual({ ok: false, error: 'already_submitted' });
    expect(applyTossConfirm(r, d.plan, d.log, T0, 'team3' as 'team1', { byStaff: false, at: d.tick() })).toEqual({ ok: false, error: 'wrong_team' });

    d.confirm('team1');
    const at = d.clock;
    expect(d.log.tossConfirms).toEqual({ 'phase:p:first': { team2: { byStaff: true, at: T0 + 1000 }, team1: { byStaff: false, at } } });
    // The phase begins when the result is confirmed.
    expect(d.state.history.slice(1)).toEqual([{ type: 'first', phaseId: 'p', team: 'team2', via: 'toss', at, byStaff: false }]);
    d.expectSelect('ban', 'team2');
    expect(applyTossConfirm(r, d.plan, d.log, T0, 'team1', { byStaff: false, at: d.tick() })).toEqual({ ok: false, error: 'wrong_pending' });

    // The side toss holds completion.
    d.select('k-a');
    d.select('k-b');
    expect(d.state.status).toBe('inProgress');
    expect(d.state.pending).toMatchObject({ type: 'confirmToss', key: 'side:0', purpose: 'side', winner: 'team1' });
    expect(d.state.sets[0]!.killerFirst).toBeNull();
    d.confirm('team1');
    d.confirm('team2');
    expect(d.state.status).toBe('complete');
    expect(d.state.sets[0]!.killerFirst).toBe('team1');
    expect(applyTossConfirm(r, d.plan, d.log, T0, 'team1', { byStaff: false, at: d.tick() })).toEqual({ ok: false, error: 'not_in_progress' });
  });

  it('confirmations survive undo: redoing reaches the confirmed result without asking again', () => {
    const d = new Draft(r, tosses, false);
    d.confirm('team1');
    d.confirm('team2');
    d.select('k-a');
    d.select('k-b');
    d.confirm('team1');
    d.confirm('team2');
    expect(d.state.status).toBe('complete');
    d.log = undoLast(d.log)!.log;
    d.state = replay(r, d.plan, d.log, T0);
    d.expectSelect('pick', 'team1');
    d.select('k-c');
    expect(d.state.status).toBe('complete');
    expect(d.state.history.filter((h) => h.type === 'toss')).toHaveLength(2);
  });

  it('a rights clash toss and a chooser toss wait too', () => {
    const d = new Draft(communityCupGroup, plan({ 'rights:rights:clash': 'team2' }), false);
    d.submit('team1', 1);
    d.submit('team2', 1);
    expect(d.state.pending).toMatchObject({ type: 'confirmToss', key: 'rights:rights:clash', purpose: 'rightsClash', winner: 'team2' });
    expect(d.state.rights).toEqual({});
    d.confirm('team1');
    d.confirm('team2');
    expect(d.state.rights.rights).toMatchObject({ resolvedBy: 'toss', tossWinner: 'team2' });

    const chooser: Ruleset = {
      ...r,
      blocks: [{ type: 'phase', id: 'p', first: { type: 'choice', chooser: { type: 'toss' } }, steps: [{ type: 'ban', actor: 'first' }, { type: 'pick', actor: 'second' }] }],
    };
    const c = new Draft(chooser, plan({ 'phase:p:chooser': 'team1', 'side:0': 'team1' }), false);
    expect(c.state.pending).toMatchObject({ type: 'confirmToss', purpose: 'phaseChooser', winner: 'team1' });
    c.confirm('team2');
    c.confirm('team1');
    expect(c.state.pending).toEqual({ type: 'chooseFirst', team: 'team1', phaseId: 'p' });
  });

  it('a log without confirmations (a draft started before them) needs none', () => {
    const s = replay(r, tosses, { actions: [], submissions: {} }, T0);
    expect(s.pending).toMatchObject({ type: 'select', kind: 'ban', team: 'team2' });
  });
});

describe('random plan', () => {
  it('draws every key that could be needed', () => {
    const p = drawRandomPlan(kitchenSink, seededRng(7));
    expect(Object.keys(p.tosses).sort()).toEqual(['rights:r2:clash', 'side:0']);
    expect(Object.keys(p.banOrders)).toEqual(['phase:a:step:1']);
    expect([...p.banOrders['phase:a:step:1']!].sort()).toEqual([...POOL].sort());
    const f = drawRandomPlan(communityCupFinals, seededRng(1));
    expect(Object.keys(f.tosses)).toEqual(['rights:rights:clash']);
    const adv = drawRandomPlan({ ...communityCupFinals, blocks: communityCupFinals.blocks.map((b) => (b.id === 'secondary' && b.type === 'phase' ? { ...b, first: { type: 'choice', chooser: { type: 'toss' } } } : b)) as Ruleset['blocks'] }, seededRng(1));
    expect(Object.keys(adv.tosses)).toEqual(['rights:rights:clash', 'phase:secondary:chooser']);
  });

  it('is deterministic per seed and both outcomes occur', () => {
    expect(drawRandomPlan(kitchenSink, seededRng(3))).toEqual(drawRandomPlan(kitchenSink, seededRng(3)));
    const winners = new Set(Array.from({ length: 40 }, (_, i) => drawRandomPlan(kitchenSink, seededRng(i)).tosses['side:0']));
    expect(winners).toEqual(new Set(['team1', 'team2']));
  });
});

describe('action errors', () => {
  const at = T0 + 1;
  const rec = (action: DraftActionRecord['action'], team: DraftActionRecord['team'], byStaff = false): DraftActionRecord => ({ action, team, byStaff, at });

  it('rights pending: actions are wrong_pending; submission errors', () => {
    const d = new Draft(communityCupGroup);
    expect(applyAction(d.r, d.plan, d.log, T0, rec({ kind: 'select', killer: 'the-nurse' }, 'team1'))).toEqual({ ok: false, error: 'wrong_pending' });
    expect(applySubmission(d.r, d.plan, d.log, T0, 'team1', { choice: 2 as 0, byStaff: false, at })).toEqual({ ok: false, error: 'bad_choice' });
    expect(applySubmission(d.r, d.plan, d.log, T0, 'team3' as 'team1', { choice: 0, byStaff: false, at })).toEqual({ ok: false, error: 'wrong_team' });
    d.submit('team1', 0);
    expect(applySubmission(d.r, d.plan, d.log, T0, 'team1', { choice: 1, byStaff: false, at })).toEqual({ ok: false, error: 'already_submitted' });
    d.submit('team2', 1);
    expect(applySubmission(d.r, d.plan, d.log, T0, 'team1', { choice: 1, byStaff: false, at })).toEqual({ ok: false, error: 'wrong_pending' });
  });

  it('select, chooseFirst, chooseSide and override errors', () => {
    const d = new Draft(communityCupGroup);
    d.submit('team1', 0);
    d.submit('team2', 1);
    const tryA = (r: DraftActionRecord) => applyAction(d.r, d.plan, d.log, T0, r);
    // chooseFirst pending for team1
    expect(tryA(rec({ kind: 'select', killer: 'the-nurse' }, 'team1'))).toEqual({ ok: false, error: 'wrong_pending' });
    expect(tryA(rec({ kind: 'chooseSide', team: 'team1' }, 'team1'))).toEqual({ ok: false, error: 'wrong_pending' });
    expect(tryA(rec({ kind: 'chooseFirst', team: 'team1' }, 'team2'))).toEqual({ ok: false, error: 'wrong_team' });
    expect(tryA(rec({ kind: 'chooseFirst', team: 'x' as 'team1' }, 'team1'))).toEqual({ ok: false, error: 'bad_choice' });
    expect(tryA(rec({ kind: 'override', setIndex: 0, killerFirst: 'team1' }, null, true))).toEqual({ ok: false, error: 'not_complete' });
    d.act({ kind: 'chooseFirst', team: 'team1' });
    // ban pending for team1
    expect(tryA(rec({ kind: 'select', killer: 'the-nurse' }, 'team2'))).toEqual({ ok: false, error: 'wrong_team' });
    expect(tryA(rec({ kind: 'select', killer: 'the-nurse' }, null, true))).toEqual({ ok: false, error: 'wrong_team' });
    expect(tryA(rec({ kind: 'select', killer: 'the-trapper' }, 'team1'))).toEqual({ ok: false, error: 'unknown_killer' });
    expect(tryA(rec({ kind: 'chooseFirst', team: 'team1' }, 'team1'))).toEqual({ ok: false, error: 'wrong_pending' });
    d.select('the-nurse');
    expect(tryA(rec({ kind: 'select', killer: 'the-nurse' }, 'team2'))).toEqual({ ok: false, error: 'unavailable_killer' });
    // staff entering on behalf of the acting team is fine
    expect(tryA(rec({ kind: 'select', killer: 'the-oni' }, 'team2', true)).ok).toBe(true);

    // finish the draft
    const rest = ['the-blight', 'the-spirit', 'the-oni', 'the-hillbilly', 'the-mastermind', 'the-nightmare', 'the-wraith', 'the-doctor', 'the-cenobite', 'the-unknown', 'the-ghoul'];
    for (const k of rest) d.select(k);
    expect(d.state.status).toBe('complete');
    expect(tryA(rec({ kind: 'select', killer: 'the-good-guy' }, 'team1'))).toEqual({ ok: false, error: 'not_in_progress' });
    expect(tryA(rec({ kind: 'chooseFirst', team: 'team1' }, 'team1'))).toEqual({ ok: false, error: 'not_in_progress' });
    expect(applySubmission(d.r, d.plan, d.log, T0, 'team1', { choice: 0, byStaff: false, at })).toEqual({ ok: false, error: 'not_in_progress' });
    const ov = (o: Omit<Extract<DraftActionRecord['action'], { kind: 'override' }>, 'kind'>, team: DraftActionRecord['team'] = null, byStaff = true) =>
      tryA(rec({ kind: 'override', ...o }, team, byStaff));
    expect(ov({ setIndex: 0, killerFirst: 'team2' }, 'team1', true)).toEqual({ ok: false, error: 'wrong_team' });
    expect(ov({ setIndex: 0, killerFirst: 'team2' }, null, false)).toEqual({ ok: false, error: 'wrong_team' });
    expect(ov({ setIndex: 2, killerFirst: 'team2' })).toEqual({ ok: false, error: 'bad_set_index' });
    expect(ov({ setIndex: -1, killerFirst: 'team2' })).toEqual({ ok: false, error: 'bad_set_index' });
    expect(ov({ setIndex: 0.5, killerFirst: 'team2' })).toEqual({ ok: false, error: 'bad_set_index' });
    expect(ov({ setIndex: 0 })).toEqual({ ok: false, error: 'bad_choice' });
    expect(ov({ setIndex: 0, killerFirst: 'nope' as 'team1' })).toEqual({ ok: false, error: 'bad_choice' });
    expect(ov({ setIndex: 0, killer: 'the-trapper' })).toEqual({ ok: false, error: 'unknown_killer' });
    expect(ov({ setIndex: 0, killer: 'the-nurse' })).toEqual({ ok: false, error: 'unavailable_killer' });
    expect(ov({ setIndex: 0, killer: 'the-ghoul' })).toEqual({ ok: false, error: 'unavailable_killer' });
  });

  it('chooseSide errors', () => {
    const r: Ruleset = {
      schemaVersion: 1,
      name: 's',
      pool: ['k-a', 'k-b'],
      killerMaps: {},
      setCount: 1,
      sides: [{ type: 'choice', chooser: 'opponent' }],
      timer: { defaultSec: null },
      blocks: [{ type: 'phase', id: 'p', first: { type: 'team', team: 'team1' }, steps: [{ type: 'pick', actor: 'first' }] }],
    };
    const d = new Draft(r);
    d.select('k-a');
    expect(d.state.pending).toEqual({ type: 'chooseSide', team: 'team2', setIndex: 0 });
    const tryA = (x: DraftActionRecord) => applyAction(d.r, d.plan, d.log, T0, x);
    expect(tryA(rec({ kind: 'chooseSide', team: 'team1' }, 'team1'))).toEqual({ ok: false, error: 'wrong_team' });
    expect(tryA(rec({ kind: 'chooseFirst', team: 'team1' }, 'team2'))).toEqual({ ok: false, error: 'wrong_pending' });
    expect(tryA(rec({ kind: 'chooseSide', team: 'z' as 'team1' }, 'team2'))).toEqual({ ok: false, error: 'bad_choice' });
    d.act({ kind: 'chooseSide', team: 'team1' });
    expect(d.state.status).toBe('complete');
  });
});

describe('overrides', () => {
  it('replace killer (old one returns), map recomputed, side; repeated overrides', () => {
    const d = new Draft(communityCupGroup, plan({}));
    d.submit('team1', 0);
    d.submit('team2', 1);
    d.act({ kind: 'chooseFirst', team: 'team1' });
    const ks = ['the-nurse', 'the-blight', 'the-spirit', 'the-oni', 'the-hillbilly', 'the-mastermind', 'the-nightmare', 'the-wraith', 'the-doctor', 'the-cenobite', 'the-unknown', 'the-ghoul'];
    for (const k of ks) d.select(k);
    expect(d.state.available).toEqual(['the-dark-lord', 'the-demogorgon', 'the-good-guy']);

    d.act({ kind: 'override', setIndex: 0, killer: 'the-dark-lord' }, null, true);
    expect(d.state.sets[0]).toEqual({ index: 0, killer: 'the-dark-lord', pickedBy: 'team1', map: 'wretched-shop', killerFirst: 'team1', overridden: true });
    expect(d.state.available).toEqual(['the-demogorgon', 'the-good-guy', 'the-unknown']);
    expect(d.state.history.at(-1)).toEqual({ type: 'override', setIndex: 0, killer: 'the-dark-lord', previousKiller: 'the-unknown', at: d.clock, byStaff: true });

    // the set's own killer is allowed (no-op killer), with a side change
    d.act({ kind: 'override', setIndex: 1, killer: 'the-ghoul', killerFirst: 'team1' }, null, true);
    expect(d.state.sets[1]).toMatchObject({ killer: 'the-ghoul', killerFirst: 'team1', overridden: true });
    // the killer returned by the first override can be used again
    d.act({ kind: 'override', setIndex: 1, killer: 'the-unknown' }, null, true);
    expect(d.state.sets.map((s) => s.killer)).toEqual(['the-dark-lord', 'the-unknown']);
    expect(d.state.available).toEqual(['the-demogorgon', 'the-ghoul', 'the-good-guy']); // pool order
    expect(d.state.status).toBe('complete');
    expectConsistent(d.r, d.state);
  });
});

describe('undo', () => {
  it('undoLast removes the last action only; null when empty', () => {
    expect(undoLast({ actions: [], submissions: { 'r:1': {} } })).toBeNull();
    const a: DraftActionRecord = { action: { kind: 'select', killer: 'x' }, team: 'team1', byStaff: false, at: 1 };
    const b: DraftActionRecord = { ...a, at: 2 };
    const log: DraftLog = { actions: [a, b], submissions: { 'r:1': { team1: { choice: 0, byStaff: false, at: 0 } } } };
    const u = undoLast(log)!;
    expect(u.removed).toBe(b);
    expect(u.log).toEqual({ actions: [a], submissions: log.submissions });
    expect(log.actions).toHaveLength(2);
  });

  it('a revealed random ban survives undo: same killer, and no team may take it earlier', () => {
    const r: Ruleset = {
      schemaVersion: 1,
      name: 'u',
      pool: POOL,
      killerMaps: {},
      setCount: 1,
      sides: [{ type: 'toss' }],
      timer: { defaultSec: null },
      blocks: [{ type: 'phase', id: 'p', first: { type: 'toss' }, steps: [{ type: 'ban', actor: 'first' }, { type: 'randomBan' }, { type: 'pick', actor: 'second' }] }],
    };
    const d = new Draft(r, plan({ 'phase:p:first': 'team2', 'side:0': 'team1' }, { 'phase:p:step:1': ['k-c', 'k-d', 'k-a'] }));
    d.select('k-a');
    expect(d.state.bans[1]!.killer).toBe('k-c');
    d.log = undoLast(d.log)!.log;
    d.state = replay(r, d.plan, d.log, T0);
    d.select('k-b');
    expect(d.state.bans[1]!.killer).toBe('k-c');
    d.log = undoLast(d.log)!.log;
    d.state = replay(r, d.plan, d.log, T0);
    // The revealed random result can't be taken by the earlier step…
    expect(applyAction(r, d.plan, d.log, T0, { action: { kind: 'select', killer: 'k-c' }, team: 'team2', byStaff: false, at: T0 })).toEqual({
      ok: false,
      error: 'unavailable_killer',
    });
    expect(d.state.available).not.toContain('k-c');
    // …and redoing differently still reveals the same random ban.
    d.select('k-d');
    expect(d.state.bans[1]!.killer).toBe('k-c');
    d.select('k-e');
    // undo past the random step and past the side toss: same toss result
    expect(d.state.sets[0]!.killerFirst).toBe('team1');
    d.log = undoLast(d.log)!.log;
    d.state = replay(r, d.plan, d.log, T0);
    expect(d.state.status).toBe('inProgress');
    d.select('k-f');
    expect(d.state.sets[0]).toMatchObject({ killer: 'k-f', killerFirst: 'team1' });
  });

  it('revealed submissions survive undo', () => {
    const d = new Draft(communityCupGroup, plan({ 'rights:rights:clash': 'team2' }));
    d.submit('team1', 1);
    d.submit('team2', 1);
    d.act({ kind: 'chooseFirst', team: 'team2' });
    const before = d.state;
    d.log = undoLast(d.log)!.log;
    d.state = replay(d.r, d.plan, d.log, T0);
    expect(d.state.pending).toEqual({ type: 'chooseFirst', team: 'team1', phaseId: 'bans' });
    expect(d.state.rights).toEqual(before.rights);
    expect(applySubmission(d.r, d.plan, d.log, T0, 'team1', { choice: 0, byStaff: false, at: 5 })).toEqual({ ok: false, error: 'wrong_pending' });
    expect(undoLast(d.log)).toBeNull();
  });

  it('after any prefix, undo then re-applying the same record gives an identical state', () => {
    for (const seed of [1, 2, 3]) {
      const full = simulate(communityCupFinals, seed);
      for (let k = 0; k < full.log.actions.length; k++) {
        const prefix: DraftLog = { actions: full.log.actions.slice(0, k + 1), submissions: full.log.submissions };
        const stateK = replay(full.r, full.plan, prefix, T0);
        const u = undoLast(prefix)!;
        expect(replay(full.r, full.plan, u.log, T0)).toEqual(replay(full.r, full.plan, { ...prefix, actions: prefix.actions.slice(0, k) }, T0));
        const redo = applyAction(full.r, full.plan, u.log, T0, u.removed);
        expect(redo.ok).toBe(true);
        if (redo.ok) {
          expect(redo.state).toEqual(stateK);
          expect(redo.log).toEqual(prefix);
        }
      }
    }
  });
});

describe('hidden information', () => {
  it('views never expose the other team’s unrevealed request', () => {
    const d = new Draft(communityCupGroup);
    d.submit('team2', 1);
    expect(d.state.hiddenSubmissions).toEqual({ team2: 1 });
    const v1 = draftViewFor(d.state, 'team1');
    const v2 = draftViewFor(d.state, 'team2');
    const vs = draftViewFor(d.state, null);
    expect(v1.mySubmission).toBeNull();
    expect(v2.mySubmission).toBe(1);
    expect(vs.mySubmission).toBeNull();
    for (const v of [v1, v2, vs]) {
      expect(v).not.toHaveProperty('hiddenSubmissions');
      expect(v.history).toEqual([]);
      expect(v.rights).toEqual({});
      expect(v.pending).toEqual({ type: 'rights', blockId: 'rights', round: 1, submitted: { team1: false, team2: true } });
    }
    expect(JSON.stringify(v1)).toEqual(JSON.stringify({ ...v2, mySubmission: null }));
    d.submit('team1', 0);
    expect(d.state.hiddenSubmissions).toEqual({});
    expect(draftViewFor(d.state, 'team1').mySubmission).toBeNull();
  });

  it('history never contains unrevealed data across a resubmit round', () => {
    const r: Ruleset = {
      ...communityCupGroup,
      blocks: communityCupGroup.blocks.map((b) => (b.type === 'rights' ? { ...b, clash: { type: 'resubmit' } } : b)) as Ruleset['blocks'],
    };
    const d = new Draft(r);
    d.submit('team1', 0);
    d.submit('team2', 0);
    expect(d.state.history.map((h) => h.type)).toEqual(['rightsRevealed']);
    d.submit('team2', 1);
    expect(d.state.history.map((h) => h.type)).toEqual(['rightsRevealed']);
    expect(draftViewFor(d.state, 'team1').mySubmission).toBeNull();
    expect(draftViewFor(d.state, 'team2').mySubmission).toBe(1);
    d.submit('team1', 1);
    expect(d.state.history.map((h) => h.type)).toEqual(['rightsRevealed', 'rightsRevealed', 'toss', 'rightsResolved']);
    expect(d.state.history[1]).toMatchObject({ round: 2, requests: { team1: 1, team2: 1 }, at: d.clock });
  });
});

describe('timerFor', () => {
  it('uses the phase timer for selections and choices of First, the default otherwise', () => {
    const r: Ruleset = { ...communityCupFinals, timer: { defaultSec: 60 }, blocks: communityCupFinals.blocks.map((b) => (b.type === 'phase' ? { ...b, timerSec: 20 } : b)) };
    const d = new Draft(r);
    expect(timerFor(r, d.state)).toBe(60); // rights
    d.submit('team1', 0);
    d.submit('team2', 1);
    expect(timerFor(r, d.state)).toBe(20); // chooseFirst
    expect(timerFor(communityCupFinals, d.state)).toBeNull();
  });
});

// ----------------------------------------------------------------------------- simulation helper

/** Plays a ruleset with seeded random legal moves; returns the final draft. */
export function simulate(r: Ruleset, seed: number): Draft {
  const rng = seededRng(seed);
  const d = new Draft(r, drawRandomPlan(r, seededRng(seed * 7919)), false);
  const team = () => (rng() < 0.5 ? 'team1' : 'team2');
  for (let guard = 0; guard < 500 && d.state.status !== 'complete'; guard++) {
    const p = d.state.pending!;
    if (p.type === 'confirmToss') {
      d.confirm(!p.confirmed.team1 && (p.confirmed.team2 || rng() < 0.5) ? 'team1' : 'team2', rng() < 0.2);
    } else if (p.type === 'rights') {
      const t = !p.submitted.team1 && (p.submitted.team2 || rng() < 0.5) ? 'team1' : 'team2';
      d.submit(t, rng() < 0.5 ? 0 : 1);
    } else if (p.type === 'select') {
      const av = d.state.available;
      d.select(av[Math.floor(rng() * av.length)]!);
    } else if (p.type === 'selectMap') {
      d.act({ kind: 'selectMap', map: p.options[Math.floor(rng() * p.options.length)]! });
    } else {
      d.act({ kind: p.type, team: team() });
    }
  }
  return d;
}

describe('reserved ids', () => {
  it('rejects block ids that collide with Object.prototype', () => {
    for (const id of ['__proto__', 'constructor', 'prototype']) {
      const issues = validateRuleset({ ...communityCupGroup, blocks: [{ type: 'phase', id, first: { type: 'toss' }, steps: [] }] });
      expect(issues.some((i) => i.code === 'invalid_schema')).toBe(true);
    }
  });
});
