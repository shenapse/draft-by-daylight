import { describe, expect, it } from 'vitest';
import {
  communityCupFinals,
  communityCupFinalsAdvance,
  communityCupGroup,
  hasErrors,
  mapsOf,
  previewRuleset,
  validateRuleset,
  type Roster,
  type TeamSlot,
} from '../src';
import rosterJson from '../src/roster.json';
import { Draft, expectConsistent, plan, T0 } from './helpers';

const roster = rosterJson as unknown as Roster;

const BAN_ORDER: ('A' | 'B')[] = ['A', 'B', 'B', 'A', 'A', 'B', 'B', 'A', 'A', 'B'];
const BANS = [
  'the-nurse',
  'the-blight',
  'the-spirit',
  'the-oni',
  'the-hillbilly',
  'the-mastermind',
  'the-nightmare',
  'the-wraith',
  'the-doctor',
  'the-cenobite',
];

/** Runs the 10 primary bans and checks each actor. */
function primaryBans(d: Draft, teamA: TeamSlot) {
  const teamB: TeamSlot = teamA === 'team1' ? 'team2' : 'team1';
  BAN_ORDER.forEach((role, i) => {
    d.expectSelect('ban', role === 'A' ? teamA : teamB);
    d.select(BANS[i]!);
  });
}

describe('Community Cup fixtures', () => {
  it('validate without issues (with the roster)', () => {
    for (const r of [communityCupGroup, communityCupFinals, communityCupFinalsAdvance]) {
      expect(validateRuleset(r, roster)).toEqual([]);
    }
  });

  it('preview the group draft symbolically', () => {
    const p = previewRuleset(communityCupGroup);
    expect(p.setsProduced).toBe(2);
    expect(p.remainingAtEnd).toBe(3);
    expect(p.items.map((i) => i.kind)).toEqual([
      'rights',
      'firstChoice',
      ...Array(10).fill('ban'),
      'firstFixed',
      'pick',
      'pick',
      'sideFixed',
      'sideFixed',
    ]);
    expect(p.items[1]!.actor).toEqual({ type: 'dynamic', desc: 'rightHolder' });
    expect(p.items[2]!.actor).toEqual({ type: 'role', phaseId: 'bans', role: 'first' });
    expect(p.items[3]!.actor).toEqual({ type: 'role', phaseId: 'bans', role: 'second' });
    expect(p.setSources).toEqual([
      { setIndex: 0, blockId: 'picks', stepIndex: 0, kind: 'pick' },
      { setIndex: 1, blockId: 'picks', stepIndex: 1, kind: 'pick' },
    ]);
  });

  it('preview the finals: chooser toss for the advance draft, last killer credited', () => {
    const p = previewRuleset(communityCupFinalsAdvance);
    expect(p.setsProduced).toBe(3);
    expect(p.remainingAtEnd).toBe(0);
    const secondary = p.items.filter((i) => i.blockId === 'secondary');
    expect(secondary.map((i) => i.kind)).toEqual(['firstToss', 'firstChoice', 'ban', 'ban', 'lastKiller']);
    expect(secondary[1]!.actor).toEqual({ type: 'dynamic', desc: 'tossWinner' });
    expect(previewRuleset(communityCupFinals).items.find((i) => i.blockId === 'secondary')!.actor).toEqual({ type: 'team', team: 'team1' });
  });

  it('group draft, distinct requests', () => {
    const d = new Draft(communityCupGroup, plan({ 'rights:rights:clash': 'team1' }));
    expect(d.state.pending).toEqual({ type: 'rights', blockId: 'rights', round: 1, submitted: { team1: false, team2: false } });
    d.submit('team1', 0); // ban-order control
    expect(d.state.pending).toMatchObject({ type: 'rights', submitted: { team1: true, team2: false } });
    d.submit('team2', 1); // second-pick right
    expect(d.state.rights.rights).toMatchObject({ holders: ['team1', 'team2'], resolvedBy: 'distinct' });
    expect(d.state.pending).toEqual({ type: 'chooseFirst', team: 'team1', phaseId: 'bans' });

    d.act({ kind: 'chooseFirst', team: 'team2' }); // team2 is A
    expect(d.state.phaseFirst.bans).toBe('team2');
    primaryBans(d, 'team2');

    // team2 holds goSecond in picks: team1 is X.
    expect(d.state.phaseFirst.picks).toBe('team1');
    expect(d.state.pending).toEqual({ type: 'select', kind: 'pick', team: 'team1', phaseId: 'picks', stepIndex: 0, setIndex: 0 });
    d.select('the-unknown');
    d.expectSelect('pick', 'team2');
    d.select('the-ghoul');

    const s = d.state;
    expect(s.status).toBe('complete');
    expect(s.sets).toEqual([
      { index: 0, killer: 'the-unknown', pickedBy: 'team1', map: 'ormond-lake-mine', killerFirst: 'team1', overridden: false },
      { index: 1, killer: 'the-ghoul', pickedBy: 'team2', map: 'ormond-lake-mine', killerFirst: 'team2', overridden: false },
    ]);
    expect(s.available).toEqual(['the-dark-lord', 'the-demogorgon', 'the-good-guy']);
    expect(s.bans.map((b) => b.by)).toEqual(BAN_ORDER.map((x) => (x === 'A' ? 'team2' : 'team1')));
    expect(s.history.map((h) => h.type)).toEqual([
      'rightsRevealed',
      'rightsResolved',
      'first',
      ...Array(10).fill('ban'),
      'first',
      'pick',
      'pick',
      'side',
      'side',
    ]);
    expect(s.history.find((h) => h.type === 'first' && h.phaseId === 'picks')).toMatchObject({ via: 'right', team: 'team1' });
    expectConsistent(communityCupGroup, s);
  });

  it('group draft, both request ban-order control: the coin toss decides', () => {
    const d = new Draft(communityCupGroup, plan({ 'rights:rights:clash': 'team2' }));
    d.submit('team1', 0);
    d.submit('team2', 0);
    expect(d.state.rights.rights).toMatchObject({ holders: ['team2', 'team1'], resolvedBy: 'toss', tossWinner: 'team2' });
    expect(d.state.history.filter((h) => h.type === 'toss')).toEqual([
      { type: 'toss', purpose: 'rightsClash', key: 'rights:rights:clash', winner: 'team2', at: T0 + 2000, byStaff: false },
    ]);
    expect(d.state.pending).toEqual({ type: 'chooseFirst', team: 'team2', phaseId: 'bans' });
    d.act({ kind: 'chooseFirst', team: 'team2' });
    primaryBans(d, 'team2');
    // team1 holds second pick: team2 picks first.
    d.expectSelect('pick', 'team2');
    d.select('the-unknown');
    d.expectSelect('pick', 'team1');
    d.select('the-ghoul');
    expect(d.state.sets.map((x) => [x.killer, x.pickedBy, x.killerFirst])).toEqual([
      ['the-unknown', 'team2', 'team2'],
      ['the-ghoul', 'team1', 'team1'],
    ]);
  });

  it('group draft, both request the second-pick right', () => {
    const d = new Draft(communityCupGroup, plan({ 'rights:rights:clash': 'team1' }));
    d.submit('team2', 1);
    d.submit('team1', 1);
    // team1 wins the toss: holds goSecond (index 1); team2 holds chooseFirst.
    expect(d.state.rights.rights!.holders).toEqual(['team2', 'team1']);
    expect(d.state.pending).toMatchObject({ type: 'chooseFirst', team: 'team2' });
    d.act({ kind: 'chooseFirst', team: 'team1' });
    primaryBans(d, 'team1');
    d.expectSelect('pick', 'team2');
  });

  function runFinals(d: Draft, cFirst: TeamSlot) {
    d.submit('team1', 0);
    d.submit('team2', 1);
    d.act({ kind: 'chooseFirst', team: 'team1' });
    primaryBans(d, 'team1');
    d.select('the-unknown'); // team1 (X)
    d.select('the-ghoul'); // team2 (Y)
    expect(d.state.available).toEqual(['the-dark-lord', 'the-demogorgon', 'the-good-guy']);
    expect(d.state.pending).toMatchObject({ type: 'chooseFirst', phaseId: 'secondary' });
    d.act({ kind: 'chooseFirst', team: cFirst });
    const dTeam: TeamSlot = cFirst === 'team1' ? 'team2' : 'team1';
    d.expectSelect('ban', cFirst);
    d.select('the-good-guy');
    d.expectSelect('ban', dTeam);
    const at = d.clock + 1000;
    d.select('the-dark-lord');
    const s = d.state;
    expect(s.status).toBe('complete');
    expect(s.sets[2]).toEqual({ index: 2, killer: 'the-demogorgon', pickedBy: dTeam, map: 'dead-sands', killerFirst: dTeam, overridden: false });
    expect(s.history.find((h) => h.type === 'lastKiller')).toEqual({
      type: 'lastKiller',
      killer: 'the-demogorgon',
      team: dTeam,
      setIndex: 2,
      phaseId: 'secondary',
      stepIndex: 2,
      at,
      byStaff: false,
    });
    expect(s.available).toEqual([]);
    expectConsistent(d.r, s);
    return s;
  }

  it('semifinal draft: the group winner (team1) assigns C/D; set 3 goes to D', () => {
    const d = new Draft(communityCupFinals, plan({ 'rights:rights:clash': 'team1' }));
    const s = runFinals(d, 'team2');
    expect(s.history.find((h) => h.type === 'first' && h.phaseId === 'secondary')).toMatchObject({ via: 'choice', chooser: 'team1', team: 'team2' });
    expect(s.sets.map((x) => x.killerFirst)).toEqual(['team1', 'team2', 'team1']);
  });

  it('advance draft: a coin toss decides who assigns C/D', () => {
    const d = new Draft(communityCupFinalsAdvance, plan({ 'rights:rights:clash': 'team1', 'phase:secondary:chooser': 'team2' }));
    d.submit('team1', 0);
    d.submit('team2', 1);
    d.act({ kind: 'chooseFirst', team: 'team1' });
    primaryBans(d, 'team1');
    d.select('the-unknown');
    const at = d.clock + 1000;
    d.select('the-ghoul');
    expect(d.state.pending).toEqual({ type: 'chooseFirst', team: 'team2', phaseId: 'secondary' });
    expect(d.state.history.at(-1)).toEqual({ type: 'toss', purpose: 'phaseChooser', key: 'phase:secondary:chooser', winner: 'team2', at, byStaff: false });
    d.act({ kind: 'chooseFirst', team: 'team2' });
    d.select('the-good-guy');
    d.select('the-dark-lord');
    expect(d.state.sets[2]).toMatchObject({ killer: 'the-demogorgon', pickedBy: 'team1', killerFirst: 'team1' });
  });

  it('every slug in the fixtures exists in the roster', () => {
    const killers = new Set(roster.killers.map((k) => k.id));
    const maps = new Set(roster.maps.map((m) => m.id));
    for (const k of communityCupFinals.pool) {
      expect(killers.has(k)).toBe(true);
      expect(mapsOf(communityCupFinals.killerMaps, k).map((m) => maps.has(m))).toEqual([true]);
    }
    expect(communityCupFinals.pool).toHaveLength(15);
    expect(hasErrors(validateRuleset(communityCupFinals, roster))).toBe(false);
  });
});
