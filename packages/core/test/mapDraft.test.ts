import { describe, expect, it } from 'vitest';
import {
  applyAction,
  finalDraftEntries,
  hasErrors,
  KillerPoolSchema,
  killersByMapCount,
  mapRulesByCount,
  mapsOf,
  pendingKey,
  previewRuleset,
  replay,
  RulesetSchema,
  snapshotRoster,
  timerFor,
  undoLast,
  validateRuleset,
  withMaps,
  type LegacyMapDraft,
  type MapDraft,
  type MapRule,
  type Roster,
  type Ruleset,
  type SideRule,
  type Step,
} from '../src';
import rosterJson from '../src/roster.json';
import { Draft, expectConsistent, plan, T0 } from './helpers';

const roster = rosterJson as unknown as Roster;
const [M1, M2, M3, M4] = roster.maps.map((m) => m.id) as [string, string, string, string];

// nurse: 4 maps, blight: 2, spirit: 3, oni: 1, wraith: none
const MAPS = { 'the-nurse': [M1, M2, M3, M4], 'the-blight': [M1, M2], 'the-spirit': [M1, M2, M3], 'the-oni': M4 };

function rules(over: Partial<Ruleset> = {}, steps?: Step[]): Ruleset {
  return {
    schemaVersion: 1,
    name: 'maps',
    pool: ['the-nurse', 'the-blight', 'the-spirit', 'the-oni', 'the-wraith'],
    killerMaps: MAPS,
    setCount: 2,
    sides: [{ type: 'picker' }, { type: 'picker' }],
    timer: { defaultSec: 60 },
    blocks: [
      {
        type: 'phase',
        id: 'p',
        first: { type: 'team', team: 'team1' },
        timerSec: 20,
        steps: steps ?? [
          { type: 'pick', actor: 'first' },
          { type: 'pick', actor: 'second' },
        ],
      },
    ],
    ...over,
  };
}
/** The earlier form with one rule per set, still played as written (running rooms, results, saved templates). */
const mapDraft = (timing: LegacyMapDraft['timing'], ...sets: MapRule[]): LegacyMapDraft => ({ timing, sets });
const byCount = (rules: Record<number, MapRule>, timing: MapDraft['timing'] = 'afterPick'): MapDraft => ({ timing, byCount: rules });
const veto = (first: 'picker' | 'opponent', bans: number, pick: 'picker' | 'opponent'): MapRule => ({ type: 'veto', first, bans, pick });
const map = (d: Draft, m: string) => d.act({ kind: 'selectMap', map: m });
const codes = (r: unknown) => validateRuleset(r, roster).map((i) => i.code);

describe('maps per killer', () => {
  it('reads the old single-map form, lists and nothing', () => {
    expect(mapsOf({ a: 'm' }, 'a')).toEqual(['m']);
    expect(mapsOf({ a: ['m', 'n'] }, 'a')).toEqual(['m', 'n']);
    expect(mapsOf({ a: [] }, 'a')).toEqual([]);
    expect(mapsOf({}, 'constructor')).toEqual([]);
    expect(mapsOf(undefined, 'a')).toEqual([]);
    expect(withMaps({ a: 'm' }, 'a', ['m', 'n', 'm'])).toEqual({ a: ['m', 'n'] });
    expect(withMaps({ a: ['m', 'n'] }, 'a', ['n'])).toEqual({ a: 'n' });
    expect(withMaps({ a: 'm', b: 'n' }, 'a', [])).toEqual({ b: 'n' });
  });

  it('keeps old rulesets and pools as they are', () => {
    const old = { ...rules(), killerMaps: { 'the-oni': M4 } };
    expect(RulesetSchema.parse(old)).toEqual(old);
    expect(RulesetSchema.parse(old)).not.toHaveProperty('mapDraft');
    const pool = { kind: 'killerPool', schemaVersion: 1, name: 'p', killers: ['the-oni'], killerMaps: { 'the-oni': M4 } };
    expect(KillerPoolSchema.parse(pool)).toEqual(pool);
  });

  it('snapshots every map of the pool', () => {
    const r = rules({ pool: ['the-spirit', 'the-oni'] });
    expect(snapshotRoster(roster, r).maps.map((m) => m.id).sort()).toEqual([M1, M2, M3, M4].sort());
  });
});

describe('map draft validation', () => {
  it('accepts maps without rules, and rules for every set', () => {
    expect(codes(rules())).toEqual([]);
    expect(codes(rules({ mapDraft: mapDraft('afterKillers', veto('opponent', 3, 'picker'), { type: 'opponent' }) }))).toEqual([]);
  });

  it('reports repeated and unknown maps and a wrong number of rules', () => {
    expect(codes(rules({ killerMaps: { 'the-nurse': [M1, M2, M1, M1] } }))).toEqual(['map_duplicate']);
    expect(codes(rules({ killerMaps: { 'the-nurse': [M1, 'nowhere'] } }))).toEqual(['unknown_map']);
    expect(codes(rules({ mapDraft: mapDraft('afterPick', { type: 'picker' }) }))).toEqual(['map_rules_length']);
    expect(codes(rules({ mapDraft: { timing: 'afterPick', sets: [{ type: 'veto', first: 'picker', bans: 0, pick: 'picker' }] } }))).toEqual(['invalid_schema']);
  });

  it('refuses an uncredited last killer only while a pool killer has several maps', () => {
    const last = (credit: 'none' | 'lastBanner', killerMaps: Ruleset['killerMaps']) =>
      rules({ setCount: 1, sides: [{ type: 'none' }], killerMaps, pool: ['the-nurse', 'the-oni'] }, [{ type: 'ban', actor: 'first' }, { type: 'lastKiller', credit }]);
    expect(validateRuleset(last('none', MAPS), roster)).toEqual([{ code: 'last_killer_maps_uncredited', severity: 'error', blockId: 'p', stepIndex: 1 }]);
    expect(codes(last('lastBanner', MAPS))).toEqual([]);
    expect(codes(last('none', { 'the-oni': M4 }))).toEqual([]);
    // Maps of killers outside the pool do not matter.
    expect(codes(last('none', { 'the-spirit': [M1, M2] }))).toEqual([]);
  });
});

describe('rules by number of maps', () => {
  const R = { 2: { type: 'opponent' }, 3: veto('opponent', 2, 'picker'), 4: veto('picker', 1, 'opponent') } satisfies Record<number, MapRule>;
  /** Kind and team of every map step until the set is settled, always choosing the first map left. */
  const steps = (d: Draft) => {
    const out: string[] = [];
    for (let p = d.state.pending; p?.type === 'selectMap'; p = d.state.pending) {
      out.push(`${p.kind}:${p.team}`);
      map(d, p.options[0]!);
    }
    return out;
  };

  it('lists the numbers the pool has, with their killers', () => {
    expect(killersByMapCount(rules())).toEqual([
      { count: 0, killers: ['the-wraith'] },
      { count: 1, killers: ['the-oni'] },
      { count: 2, killers: ['the-blight'] },
      { count: 3, killers: ['the-spirit'] },
      { count: 4, killers: ['the-nurse'] },
    ]);
    // Maps of killers outside the pool do not count.
    expect(killersByMapCount(rules({ pool: ['the-oni', 'the-blight'] })).map((x) => x.count)).toEqual([1, 2]);
    expect(killersByMapCount(rules({ pool: [] }))).toEqual([]);
  });

  it('applies the rule of the settled killer, whatever the set', () => {
    const expected = { 'the-blight': ['pick:team2'], 'the-spirit': ['ban:team2', 'ban:team1'], 'the-nurse': ['ban:team1', 'pick:team2'], 'the-oni': [], 'the-wraith': [] };
    for (const [killer, want] of Object.entries(expected)) {
      const d = new Draft(rules({ mapDraft: byCount(R) }), plan({}));
      d.select(killer);
      expect(steps(d), killer).toEqual(want);
      expectConsistent(d.r, d.state);
      // The same killer in set 2, picked by the other team.
      const e = new Draft(rules({ mapDraft: byCount(R, 'afterKillers') }), plan({}));
      e.select(killer === 'the-oni' ? 'the-wraith' : 'the-oni');
      e.select(killer);
      expect(steps(e), killer).toEqual(want.map((x) => (x.endsWith('1') ? x.replace('1', '2') : x.replace('2', '1'))));
      expect(e.state.status).toBe('complete');
    }
  });

  it('uses the picker where a number has no rule, and the new killer’s rule after a staff change', () => {
    const d = new Draft(rules({ mapDraft: byCount({ 3: R[3] }) }), plan({}));
    d.select('the-blight');
    expect(steps(d)).toEqual(['pick:team1']);
    d.select('the-oni');
    d.act({ kind: 'override', setIndex: 0, killer: 'the-spirit' }, null, true);
    expect(steps(d)).toEqual(['ban:team2', 'ban:team1']);
    expect(d.state.status).toBe('complete');
  });

  it('allows one ban fewer than there are maps', () => {
    expect(codes(rules({ mapDraft: byCount({ 2: veto('picker', 1, 'picker'), 4: veto('picker', 3, 'picker') }) }))).toEqual([]);
    expect(validateRuleset(rules({ mapDraft: byCount({ 3: veto('picker', 3, 'picker') }) }), roster)).toEqual([
      { code: 'map_bans_too_many', severity: 'error', params: { count: 3, bans: 3, max: 2 } },
    ]);
    for (const n of ['0', '1', '101', 'x', '02']) expect(codes(rules({ mapDraft: { timing: 'afterPick', byCount: { [n]: { type: 'picker' } } } })), n).toEqual(['invalid_schema']);
  });

  it('previews shared steps once and tells which numbers the others are for', () => {
    const items = (over: Partial<Ruleset>) =>
      previewRuleset(rules({ setCount: 1, ...over }, [{ type: 'pick', actor: 'first' }]))
        .items.filter((i) => i.mapCounts)
        .map((i) => `${i.mapStep}:${i.kind}:${i.actor.type === 'dynamic' ? i.actor.desc : ''}:${i.mapCounts!.join()}${i.conditional ? '?' : ''}`);
    expect(items({ mapDraft: byCount({ 2: veto('opponent', 1, 'picker'), 3: R[3], 4: R[4] }) })).toEqual([
      '0:mapBan:picker:4?', '1:mapPick:opponent:4?', '0:mapBan:opponent:2,3?', '1:mapBan:picker:3?',
    ]);
    expect(items({ pool: ['the-nurse', 'the-spirit'] })).toEqual(['0:mapPick:picker:3,4']);
  });
});

describe('converting rules per set', () => {
  it('is exact while every set plays out the same', () => {
    const v = veto('opponent', 9, 'picker');
    expect(mapRulesByCount(rules({ mapDraft: mapDraft('afterKillers', v, v) }))).toEqual({
      exact: true,
      mapDraft: byCount({ 2: { ...v, bans: 1 }, 3: { ...v, bans: 2 }, 4: { ...v, bans: 3 } } as Record<number, MapRule>, 'afterKillers'),
    });
    // With two maps, more bans or another final pick make no difference.
    const two = { pool: ['the-blight', 'the-oni'], mapDraft: mapDraft('afterPick', veto('picker', 1, 'picker'), veto('picker', 5, 'opponent')) };
    expect(mapRulesByCount(rules(two))).toEqual({ exact: true, mapDraft: byCount({ 2: veto('picker', 1, 'picker') }) });
    // Nothing to decide, nothing lost.
    expect(mapRulesByCount(rules({ pool: ['the-oni', 'the-wraith'], mapDraft: mapDraft('afterPick', v, { type: 'picker' }) }))).toEqual({ exact: true, mapDraft: byCount({}) });
  });

  it('uses set 1’s rule and says so when sets differ', () => {
    const r = rules({ pool: ['the-blight', 'the-spirit'], mapDraft: mapDraft('afterPick', { type: 'opponent' }, { type: 'picker' }) });
    expect(mapRulesByCount(r)).toEqual({ exact: false, mapDraft: byCount({ 2: { type: 'opponent' }, 3: { type: 'opponent' } }) });
  });

  it('keeps rules by number, only those the pool needs', () => {
    const r = rules({ pool: ['the-blight'], mapDraft: byCount({ 2: { type: 'opponent' }, 3: veto('picker', 1, 'picker') }, 'afterKillers') });
    expect(mapRulesByCount(r)).toEqual({ exact: true, mapDraft: byCount({ 2: { type: 'opponent' } }, 'afterKillers') });
    expect(mapRulesByCount(rules({ pool: ['the-blight'] })).mapDraft).toEqual(byCount({ 2: { type: 'picker' } }));
  });

  it('reads both forms unchanged', () => {
    for (const d of [mapDraft('afterPick', { type: 'picker' }, veto('picker', 9, 'picker')), byCount({ 3: { type: 'picker' } })]) {
      expect(RulesetSchema.parse(rules({ mapDraft: d })).mapDraft).toEqual(d);
    }
  });
});

describe('timing and roles', () => {
  it('drafts the map right after the killer, before the next killer', () => {
    const d = new Draft(rules({ mapDraft: mapDraft('afterPick', { type: 'opponent' }, { type: 'picker' }) }), plan({}));
    d.select('the-nurse');
    expect(d.state.sets[0]).toMatchObject({ map: null, mapDraft: { candidates: [M1, M2, M3, M4], bans: [], pickedBy: null } });
    expect(d.state.pending).toEqual({ type: 'selectMap', kind: 'pick', team: 'team2', setIndex: 0, stepIndex: 0, options: [M1, M2, M3, M4], phaseId: 'p' });
    expect(timerFor(d.r, d.state)).toBe(20);
    map(d, M2);
    expect(d.state.sets[0]).toMatchObject({ map: M2, mapDraft: { pickedBy: 'team2' } });
    d.expectSelect('pick', 'team2');
    d.select('the-blight');
    expect(d.state.pending).toMatchObject({ type: 'selectMap', team: 'team2', setIndex: 1 });
    // The same map may be played in two sets.
    map(d, M2);
    expect(d.state.status).toBe('complete');
    expectConsistent(d.r, d.state);
  });

  it('defaults to the picker, right after the killer', () => {
    const d = new Draft(rules(), plan({}));
    d.select('the-blight');
    expect(d.state.pending).toMatchObject({ type: 'selectMap', kind: 'pick', team: 'team1' });
  });

  it('drafts every map after all blocks, in set order, before the sides', () => {
    const sides: SideRule[] = [{ type: 'choice', chooser: 'opponent' }, { type: 'picker' }];
    const r = rules({ sides, mapDraft: mapDraft('afterKillers', { type: 'picker' }, veto('opponent', 1, 'picker')) });
    // A second block, so "after the killers" is more than "after the phase".
    r.blocks.push({ type: 'phase', id: 'q', first: { type: 'team', team: 'team2' }, steps: [{ type: 'ban', actor: 'first' }] });
    const d = new Draft(r, plan({}));
    d.select('the-nurse');
    d.select('the-spirit');
    d.expectSelect('ban', 'team2');
    d.select('the-oni');
    expect(d.state.pending).toEqual({ type: 'selectMap', kind: 'pick', team: 'team1', setIndex: 0, stepIndex: 0, options: [M1, M2, M3, M4] });
    expect(timerFor(r, d.state)).toBe(60);
    map(d, M1);
    expect(d.state.pending).toMatchObject({ type: 'selectMap', kind: 'ban', team: 'team1', setIndex: 1 });
    map(d, M1);
    expect(d.state.pending).toMatchObject({ type: 'selectMap', kind: 'pick', team: 'team2', setIndex: 1, options: [M2, M3] });
    map(d, M3);
    expect(d.state.pending).toMatchObject({ type: 'chooseSide', team: 'team2', setIndex: 0 });
  });

  it('follows a credited last killer, seen from its credited team', () => {
    const r = rules(
      { pool: ['the-nurse', 'the-oni'], setCount: 1, sides: [{ type: 'picker' }], mapDraft: mapDraft('afterPick', veto('picker', 2, 'opponent')) },
      [{ type: 'ban', actor: 'second' }, { type: 'lastKiller', credit: 'other' }],
    );
    const d = new Draft(r, plan({}));
    d.select('the-oni');
    expect(d.state.sets[0]).toMatchObject({ killer: 'the-nurse', pickedBy: 'team1', killerFirst: null });
    const seen = [];
    for (const m of [M1, M2, M3]) {
      const p = d.state.pending!;
      if (p.type !== 'selectMap') throw new Error('no map step');
      seen.push([p.kind, p.team]);
      map(d, m);
    }
    expect(seen).toEqual([['ban', 'team1'], ['ban', 'team2'], ['pick', 'team2']]);
    expect(d.state).toMatchObject({ status: 'complete', sets: [{ map: M3, killerFirst: 'team1' }] });
  });
});

describe('bans', () => {
  it('settles at once when one map is left and skips the steps after it', () => {
    const d = new Draft(rules({ mapDraft: mapDraft('afterPick', veto('opponent', 9, 'picker'), veto('picker', 1, 'opponent')) }), plan({}));
    d.select('the-spirit');
    expect(pendingKey(d.state.pending)).toBe('map:0:0');
    map(d, M1);
    expect(pendingKey(d.state.pending)).toBe('map:0:1');
    expect(d.state.pending).toMatchObject({ kind: 'ban', team: 'team1' });
    map(d, M3);
    expect(d.state.sets[0]).toMatchObject({ map: M2, mapDraft: { bans: [{ map: M1, by: 'team2' }, { map: M3, by: 'team1' }], pickedBy: null } });
    expect(d.state.history.slice(-3).map((h) => h.type)).toEqual(['mapBan', 'mapBan', 'mapAuto']);
    // Bans are the set's own: M1 is back for set 2. Two maps, one ban: no pick.
    d.select('the-blight');
    map(d, M2);
    expect(d.state.sets[1]!.map).toBe(M1);
    expect(d.state.status).toBe('complete');
  });

  it('needs nothing for killers with one map or none', () => {
    const d = new Draft(rules({ mapDraft: mapDraft('afterPick', veto('picker', 2, 'picker'), veto('picker', 2, 'picker')) }), plan({}));
    d.select('the-oni');
    d.select('the-wraith');
    expect(d.state.status).toBe('complete');
    expect(d.state.sets.map((s) => s.map)).toEqual([M4, null]);
    expect(d.state.sets.some((s) => 'mapDraft' in s)).toBe(false);
    expect(d.state.history.some((h) => h.type.startsWith('map'))).toBe(false);
  });

  it('checks the team, the map and the kind of action', () => {
    const d = new Draft(rules({ mapDraft: mapDraft('afterPick', veto('picker', 1, 'picker'), { type: 'picker' }) }), plan({}));
    const attempt = (action: Parameters<Draft['record']>[0], team: 'team1' | 'team2') => {
      const res = applyAction(d.r, d.plan, d.log, T0, d.record(action, team));
      return res.ok ? 'ok' : res.error;
    };
    expect(attempt({ kind: 'selectMap', map: M1 }, 'team1')).toBe('wrong_pending');
    d.select('the-spirit');
    expect(attempt({ kind: 'select', killer: 'the-oni' }, 'team1')).toBe('wrong_pending');
    expect(attempt({ kind: 'selectMap', map: M1 }, 'team2')).toBe('wrong_team');
    expect(attempt({ kind: 'selectMap', map: M4 }, 'team1')).toBe('unavailable_map');
    map(d, M1);
    expect(attempt({ kind: 'selectMap', map: M1 }, 'team1')).toBe('unavailable_map');
    expect(attempt({ kind: 'selectMap', map: M2 }, 'team1')).toBe('ok');
  });

  it('undoes one step at a time, the automatic result with its ban', () => {
    const d = new Draft(rules({ mapDraft: mapDraft('afterPick', veto('picker', 2, 'picker'), { type: 'picker' }) }), plan({}));
    d.select('the-spirit');
    const before = d.state;
    map(d, M1);
    const one = d.state;
    map(d, M2);
    const back = () => {
      d.log = undoLast(d.log)!.log;
      d.state = replay(d.r, d.plan, d.log, T0);
    };
    back();
    expect(d.state).toEqual(one);
    back();
    expect(d.state).toEqual(before);
    back();
    expect(d.state.sets).toEqual([]);
    d.expectSelect('pick', 'team1');
  });
});

describe('staff changing a killer after the draft', () => {
  function finished(sides: SideRule[] = [{ type: 'opponent' }, { type: 'none' }]) {
    const d = new Draft(rules({ sides, mapDraft: mapDraft('afterPick', veto('opponent', 1, 'picker'), { type: 'opponent' }) }), plan({}));
    d.select('the-oni');
    d.select('the-blight');
    map(d, M2);
    expect(d.state.status).toBe('complete');
    return d;
  }
  const override = (d: Draft, setIndex: number, killer: string) => d.act({ kind: 'override', setIndex, killer }, null, true);

  it('reopens only that set, with its original picker, and keeps the rest', () => {
    const d = finished();
    const [s0, s1] = d.state.sets;
    override(d, 0, 'the-nurse');
    expect(d.state.status).toBe('inProgress');
    expect(d.state.sets[0]).toMatchObject({ killer: 'the-nurse', map: null, pickedBy: s0!.pickedBy, killerFirst: s0!.killerFirst, overridden: true });
    expect(d.state.sets[1]).toEqual(s1);
    expect(d.state.pending).toEqual({ type: 'selectMap', kind: 'ban', team: 'team2', setIndex: 0, stepIndex: 0, options: [M1, M2, M3, M4], redraft: true });
    expect(timerFor(d.r, d.state)).toBe(60);
    // Another change waits for the map.
    expect(applyAction(d.r, d.plan, d.log, T0, d.record({ kind: 'override', setIndex: 1, killer: 'the-spirit' }, null, true))).toEqual({ ok: false, error: 'not_complete' });
    map(d, M4);
    expect(d.state.pending).toMatchObject({ kind: 'pick', team: 'team1', redraft: true });
    map(d, M3);
    expect(d.state.status).toBe('complete');
    expect(d.state.sets[0]).toMatchObject({ map: M3, killerFirst: s0!.killerFirst });
    expect(d.state.sets[1]).toEqual(s1);
    expect(d.state.history.filter((h) => h.type === 'side')).toHaveLength(1);
    expectConsistent(d.r, d.state);
  });

  it('settles a killer with one map or none at once', () => {
    const d = finished();
    override(d, 1, 'the-wraith');
    expect(d.state).toMatchObject({ status: 'complete', sets: [{}, { map: null, overridden: true }] });
    expect(d.state.sets[1]).not.toHaveProperty('mapDraft');
    const e = finished();
    override(e, 0, 'the-wraith');
    override(e, 1, 'the-oni');
    expect(e.state).toMatchObject({ status: 'complete', sets: [{ map: null }, { map: M4 }] });
  });

  it('keeps the map when only the side changes, or the killer stays', () => {
    const d = finished();
    d.act({ kind: 'override', setIndex: 1, killer: 'the-blight', killerFirst: 'team1' }, null, true);
    expect(d.state).toMatchObject({ status: 'complete', sets: [{}, { map: M2, killerFirst: 'team1', mapDraft: { pickedBy: 'team1' } }] });
  });

  it('undo returns to the finished draft', () => {
    const d = finished();
    const done = d.state;
    override(d, 0, 'the-spirit');
    map(d, M1);
    for (let i = 0; i < 2; i++) d.log = undoLast(d.log)!.log;
    expect(replay(d.r, d.plan, d.log, T0)).toEqual(done);
  });
});

describe('preview', () => {
  const items = (r: Ruleset) =>
    previewRuleset(r)
      .items.filter((i) => i.kind !== 'firstFixed')
      .map((i) => `${i.kind}${i.setIndex ?? ''}${i.kind.startsWith('map') && i.actor.type === 'dynamic' ? `:${i.actor.desc}` : ''}${i.conditional ? '?' : ''}`);

  it('puts the map steps after their killer or before the sides', () => {
    const pool = ['the-nurse', 'the-spirit'];
    const sets = [veto('opponent', 9, 'picker'), { type: 'opponent' }] as MapRule[];
    expect(items(rules({ pool, mapDraft: mapDraft('afterPick', ...sets) }))).toEqual([
      'pick0', 'mapBan0:opponent', 'mapBan0:picker', 'mapBan0:opponent?', 'pick1', 'mapPick1:opponent', 'sideFixed0', 'sideFixed1',
    ]);
    expect(items(rules({ pool, mapDraft: mapDraft('afterKillers', ...sets) }))).toEqual([
      'pick0', 'pick1', 'mapBan0:opponent', 'mapBan0:picker', 'mapBan0:opponent?', 'mapPick1:opponent', 'sideFixed0', 'sideFixed1',
    ]);
  });

  it('has no map steps without killers that have several maps', () => {
    expect(items(rules({ killerMaps: { 'the-oni': M4 } }))).toEqual(['pick0', 'pick1', 'sideFixed0', 'sideFixed1']);
  });
});

it('the room history of a redraft ends in the state it describes', () => {
  const d = new Draft(rules(), plan({}));
  d.select('the-oni');
  d.select('the-wraith');
  d.act({ kind: 'override', setIndex: 0, killer: 'the-blight' }, null, true);
  map(d, M1);
  const room = d.state.history.map((entry) => ({ at: entry.at, type: 'draft' as const, entry }));
  expect(finalDraftEntries(room)).toEqual(d.state.history);
  expect(hasErrors(validateRuleset(d.r, roster))).toBe(false);
});
