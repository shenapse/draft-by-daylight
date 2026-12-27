// What the room announces, from histories the real engine writes.
import { describe, expect, it } from 'vitest';
import { indexRoster, type DraftHistoryEntry, type Lang, type PendingItem, type RoomHistoryEntry, type Ruleset, type Step } from '@pb/core';
import { Draft, plan } from '../../../packages/core/test/helpers';
import { translate } from '../src/i18n';
import { roster } from '../src/lib/roster';
import { buildAnnouncements, collapseAnnouncements, lastActionIndex, recentChange, submissionNotices, type AnnounceViewer } from '../src/room/announce';
import type { DescribeCtx } from '../src/room/describe';

const ban = (actor: 'first' | 'second'): Step => ({ type: 'ban', actor });
const pick = (actor: 'first' | 'second'): Step => ({ type: 'pick', actor });

const POOL = ['the-trapper', 'the-wraith', 'the-hillbilly', 'the-nurse', 'the-blight', 'the-spirit'];
function ruleset(steps: Step[], over: Partial<Ruleset> = {}): Ruleset {
  const setCount = Math.max(1, steps.filter((s) => s.type === 'pick' || s.type === 'lastKiller').length);
  return {
    schemaVersion: 1,
    name: 'Test',
    pool: POOL,
    killerMaps: {},
    setCount,
    sides: Array.from({ length: setCount }, () => ({ type: 'none' as const })),
    timer: { defaultSec: null },
    blocks: [{ type: 'phase', id: 'p', label: 'Bans', first: { type: 'team', team: 'team1' }, steps }],
    ...over,
  };
}

const ctx = (r: Ruleset, lang: Lang = 'en'): DescribeCtx => ({
  t: (key, vars) => translate(lang, key, vars),
  lang,
  ruleset: r,
  roster: indexRoster(roster),
  teamNames: ['Alpha', 'Bravo'],
});

/** The room history entries for a draft's history from `from` on, as the room appends them. */
const room = (d: Draft, from = 0): RoomHistoryEntry[] => d.state.history.slice(from).map((entry) => ({ at: entry.at, type: 'draft', entry }));
/** Runs something on the draft and returns the entries the room adds for it. */
function added(d: Draft, run: () => void): RoomHistoryEntry[] {
  const n = d.state.history.length;
  run();
  return room(d, n);
}

const captain1: AnnounceViewer = { myTeam: 'team1', isCaptain: true, isStaff: false };
const captain2: AnnounceViewer = { myTeam: 'team2', isCaptain: true, isStaff: false };
const member1: AnnounceViewer = { myTeam: 'team1', isCaptain: false, isStaff: false };
const staff: AnnounceViewer = { myTeam: null, isCaptain: false, isStaff: true };

describe('buildAnnouncements', () => {
  it('announces a ban with the killer; compact only for the captain who made it', () => {
    const r = ruleset([ban('first'), ban('second'), pick('first')]);
    const d = new Draft(r);
    const add = added(d, () => d.select('the-nurse'));
    const cards = buildAnnouncements(ctx(r), add, captain2);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ tone: 'ban', mark: '✕', team: 'team1', killer: 'the-nurse', text: 'The Nurse', subs: [], more: 0, compact: false, speech: 'Alpha banned The Nurse.' });
    expect(buildAnnouncements(ctx(r), add, captain1)[0]!.compact).toBe(true);
    expect(buildAnnouncements(ctx(r), add, member1)[0]!.compact).toBe(false);
    expect(buildAnnouncements(ctx(r), add, staff)[0]!.compact).toBe(false);
  });

  it('puts what follows a pick by itself below it: sides, last killer, random bans; at most two lines', () => {
    const r = ruleset([pick('first'), { type: 'randomBan' }, { type: 'randomBan' }, { type: 'randomBan' }, ban('second'), { type: 'lastKiller', credit: 'lastBanner' }], {
      sides: [{ type: 'picker' }, { type: 'opponent' }],
    });
    const order = ['the-trapper', 'the-wraith', 'the-hillbilly', 'the-nurse', 'the-blight', 'the-spirit'];
    const d = new Draft(r, plan({}, { 'phase:p:step:1': order, 'phase:p:step:2': order, 'phase:p:step:3': order }));
    const [card, ...rest] = buildAnnouncements(ctx(r), added(d, () => d.select('the-nurse')), captain2);
    expect(rest).toEqual([]);
    expect(card).toMatchObject({ tone: 'pick', tag: 'Pick · Set 1', killer: 'the-nurse', more: 1 });
    expect(card!.subs).toEqual(['Random ban: The Trapper.', 'Random ban: The Wraith.']);
    expect(card!.speech).toContain('Random ban: The Hillbilly.');

    // The last ban: the killer left over and both sides.
    const [end] = buildAnnouncements(ctx(r), added(d, () => d.select('the-blight')), captain1);
    expect(end).toMatchObject({ tone: 'ban', killer: 'the-blight', team: 'team2', more: 1 });
    expect(end!.subs[0]).toContain('The Spirit is the last killer left');
    expect(end!.subs[1]).toContain('Alpha starts on killer');
  });

  it('makes a neutral card of a random ban nobody caused', () => {
    const r = ruleset([{ type: 'randomBan' }, ban('first'), pick('first')], {
      blocks: [{ type: 'phase', id: 'p', first: { type: 'toss' }, steps: [{ type: 'randomBan' }, ban('first'), pick('first')] }],
    });
    const d = new Draft(r, plan({ 'phase:p:first': 'team2' }, { 'phase:p:step:0': ['the-blight'] }), false);
    d.confirm('team1');
    const cards = buildAnnouncements(ctx(r), added(d, () => d.confirm('team2')), captain1);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ tone: 'neutral', tag: 'Random ban', team: null, killer: 'the-blight', subs: [], compact: false });
  });

  it('leaves coin tosses and what they decide to the toss card', () => {
    const r = ruleset([pick('first')], { blocks: [{ type: 'phase', id: 'p', first: { type: 'toss' }, steps: [pick('first')] }], sides: [{ type: 'toss' }] });
    const d = new Draft(r, plan({ 'phase:p:first': 'team2', 'side:0': 'team1' }), false);
    // As the draft starts: the toss alone.
    expect(room(d).map((h) => h.type === 'draft' && h.entry.type)).toEqual(['toss']);
    expect(buildAnnouncements(ctx(r), room(d), captain1)).toEqual([]);
    // One confirmation adds nothing; the second one adds who goes first.
    expect(added(d, () => d.confirm('team1'))).toEqual([]);
    const first = added(d, () => d.confirm('team2'));
    expect(first).toMatchObject([{ entry: { type: 'first', via: 'toss' } }]);
    expect(buildAnnouncements(ctx(r), first, captain1)).toEqual([]);
    // A pick followed by a side toss: only the pick.
    const picked = added(d, () => d.select('the-nurse'));
    expect(picked.map((h) => h.type === 'draft' && h.entry.type)).toEqual(['pick', 'toss']);
    expect(buildAnnouncements(ctx(r), picked, captain1)).toMatchObject([{ tone: 'pick', subs: [], more: 0 }]);
    d.confirm('team1');
    const side = added(d, () => d.confirm('team2'));
    expect(side).toMatchObject([{ entry: { type: 'side', via: 'toss' } }]);
    expect(buildAnnouncements(ctx(r), side, captain1)).toEqual([]);
  });

  const rights = (clash: 'toss' | 'resubmit'): Ruleset =>
    ruleset([], {
      blocks: [
        { type: 'rights', id: 'r', rights: [{ kind: 'goFirst', phaseId: 'p' }, { kind: 'goSecond', phaseId: 'p' }], clash: { type: clash } },
        { type: 'phase', id: 'p', label: 'Bans', first: { type: 'right' }, steps: [ban('first'), pick('second')] },
      ],
    });

  it('shows both requests and who holds what on one card', () => {
    const r = rights('toss');
    const d = new Draft(r);
    expect(added(d, () => d.submit('team1', 1))).toEqual([]);
    const cards = buildAnnouncements(ctx(r), added(d, () => d.submit('team2', 0)), captain2);
    expect(cards).toHaveLength(1);
    expect(cards[0]!.rights).toEqual([
      { team: 'team1', text: 'requested and holds “Ban second in Bans”' },
      { team: 'team2', text: 'requested and holds “Ban first in Bans”' },
    ]);
    expect(cards[0]).toMatchObject({ compact: false, detail: undefined, subs: ['Bravo goes first in Bans (requested right).'] });
  });

  it('leaves the outcome of clashing requests to the toss card, and says when to submit again', () => {
    const r = rights('toss');
    const d = new Draft(r, plan({ 'rights:r:clash': 'team2' }), false);
    d.submit('team1', 0);
    const [card, ...rest] = buildAnnouncements(ctx(r), added(d, () => d.submit('team2', 0)), captain1);
    expect(rest).toEqual([]);
    expect(card!.rights!.map((x) => x.text)).toEqual(['requested “Ban first in Bans”', 'requested “Ban first in Bans”']);
    expect(card!.detail).toBe('Same request: a coin toss decides');
    d.confirm('team1');
    const settled = added(d, () => d.confirm('team2'));
    expect(settled.map((h) => h.type === 'draft' && h.entry.type)).toEqual(['rightsResolved', 'first']);
    expect(buildAnnouncements(ctx(r), settled, captain1)).toEqual([]);

    const again = rights('resubmit');
    const d2 = new Draft(again);
    d2.submit('team1', 0);
    expect(buildAnnouncements(ctx(again), added(d2, () => d2.submit('team2', 0)), captain1)).toMatchObject([{ detail: 'Same request: both submit again' }]);
  });

  it('announces choices, map steps and the map left over', () => {
    const maps = ['coal-tower-1', 'coal-tower-2', 'dead-sands'].filter((x) => roster.maps.some((m) => m.id === x));
    const r = ruleset([pick('first')], {
      blocks: [{ type: 'phase', id: 'p', label: 'Picks', first: { type: 'choice', chooser: { type: 'team', team: 'team2' } }, steps: [pick('first')] }],
      killerMaps: { 'the-nurse': maps.slice(0, 2) },
      mapDraft: { timing: 'afterPick', byCount: { 2: { type: 'veto', bans: 1, first: 'opponent', pick: 'picker' } } },
      sides: [{ type: 'choice', chooser: 'opponent' }],
    });
    const d = new Draft(r);
    const choice = added(d, () => d.act({ kind: 'chooseFirst', team: 'team1' }));
    expect(buildAnnouncements(ctx(r), choice, captain2)).toMatchObject([{ tone: 'neutral', team: 'team2', compact: true, text: 'Bravo chose Alpha to go first in Picks.' }]);
    expect(buildAnnouncements(ctx(r), choice, captain1)).toMatchObject([{ compact: false }]);
    d.select('the-nurse');
    const p = d.state.pending as Extract<PendingItem, { type: 'selectMap' }>;
    expect(p).toMatchObject({ type: 'selectMap', kind: 'ban' });
    const [map] = buildAnnouncements(ctx(r), added(d, () => d.act({ kind: 'selectMap', map: p.options[0]! })), captain1);
    expect(map).toMatchObject({ tone: 'ban', tag: 'Map ban', map: p.options[0], detail: 'Set 1 · The Nurse' });
    expect(map!.subs[0]).toContain('is the last map left for Set 1');
    const side = added(d, () => d.act({ kind: 'chooseSide', team: 'team1' }));
    expect(buildAnnouncements(ctx(r), side, captain1)).toMatchObject([{ tag: 'Starting side · Set 1', team: 'team2', text: 'Set 1: Bravo chose Alpha to start on killer.' }]);
  });

  it('marks what staff entered; compact for staff, not for the team', () => {
    const r = ruleset([ban('first'), pick('first')]);
    const d = new Draft(r);
    const add = added(d, () => d.act({ kind: 'select', killer: 'the-nurse' }, 'team1', true));
    expect(buildAnnouncements(ctx(r), add, captain1)).toMatchObject([{ compact: false, detail: '(entered by staff)' }]);
    expect(buildAnnouncements(ctx(r), add, staff)).toMatchObject([{ compact: true }]);
    d.select('the-blight');
    const over = added(d, () => d.act({ kind: 'override', setIndex: 0, killer: 'the-spirit' }, null, true));
    expect(buildAnnouncements(ctx(r), over, captain1)).toMatchObject([{ tag: 'Staff override · Set 1', killer: 'the-spirit', team: null, compact: false }]);
  });

  it('warns about an undo and a restart', () => {
    const r = ruleset([ban('first'), ban('second'), pick('first')]);
    const d = new Draft(r);
    d.select('the-nurse');
    const undo: RoomHistoryEntry = { at: 5, type: 'undo', requestedBy: 'team1', approvedBy: 'team2', byStaff: false, undone: d.state.history.slice(-1) };
    const [card] = buildAnnouncements(ctx(r), [{ at: 4, type: 'undoRequested', team: 'team1' }, undo], captain1);
    expect(card).toMatchObject({ tone: 'warn', tag: 'Undone', text: 'Alpha banned The Nurse.', detail: 'Alpha requested, Bravo approved', compact: false });
    expect(buildAnnouncements(ctx(r), [undo], captain2)).toMatchObject([{ compact: true }]);
    // The new draft's fixed First team belongs to the restart.
    const [again, ...rest] = buildAnnouncements(ctx(r), [{ at: 6, type: 'restarted' }, ...room(new Draft(r))], captain1);
    expect(rest).toEqual([]);
    expect(again).toMatchObject({ tone: 'warn', subs: ['Alpha goes first in Bans.'] });
  });

  it('says nothing about lobby and pause entries, and speaks Japanese without spaces', () => {
    const r = ruleset([ban('first'), { type: 'randomBan' }, pick('first')]);
    expect(buildAnnouncements(ctx(r), [{ at: 1, type: 'paused' }, { at: 2, type: 'resumed' }, { at: 3, type: 'finalizeConfirmed', by: 'team1' }], captain1)).toEqual([]);
    const d = new Draft(r, plan({}, { 'phase:p:step:1': ['the-blight'] }));
    const [card] = buildAnnouncements(ctx(r, 'ja'), added(d, () => d.select('the-nurse')), captain2);
    expect(card).toMatchObject({ tag: 'バン', text: 'ナース' });
    expect(card!.speech).not.toMatch(/。 /);
  });
});

describe('collapseAnnouncements', () => {
  it('keeps the last two of three or more and counts the rest', () => {
    const r = ruleset([ban('first'), ban('second'), ban('first'), ban('second'), pick('first')]);
    const d = new Draft(r);
    const n = d.state.history.length;
    for (const k of ['the-trapper', 'the-wraith', 'the-hillbilly', 'the-nurse']) d.select(k);
    const all = buildAnnouncements(ctx(r), room(d, n), captain1);
    expect(all).toHaveLength(4);
    expect(collapseAnnouncements(all.slice(0, 2))).toEqual(all.slice(0, 2));
    expect(collapseAnnouncements(all).map((a) => [a.killer, a.skipped])).toEqual([['the-hillbilly', 0], ['the-nurse', 2]]);
  });
});

describe('submissionNotices', () => {
  const p = (team1: boolean, team2: boolean, round: 1 | 2 = 1): PendingItem => ({ type: 'rights', blockId: 'r', round, submitted: { team1, team2 } });
  const d = ctx(ruleset([pick('first')]));
  it('tells the other team submitted, never the viewer’s own request', () => {
    expect(submissionNotices(d, p(false, false), p(false, true), captain1)).toMatchObject([{ team: 'team2', notice: true, text: 'Bravo has submitted (the request stays hidden)' }]);
    expect(submissionNotices(d, p(false, false), p(true, false), captain1)).toEqual([]);
    expect(submissionNotices(d, p(false, false), p(true, false), member1)).toEqual([]);
    expect(submissionNotices(d, p(false, false), p(true, false), { ...staff, actingFor: 'team1' })).toEqual([]);
    expect(submissionNotices(d, p(false, false), p(true, false), staff)).toHaveLength(1);
  });
  it('says nothing when the same update revealed the requests, or nothing changed', () => {
    expect(submissionNotices(d, p(true, false), null, captain1)).toEqual([]);
    expect(submissionNotices(d, p(true, false), p(false, false, 2), captain1)).toEqual([]);
    expect(submissionNotices(d, p(false, true), p(false, true), captain1)).toEqual([]);
  });
});

describe('lastActionIndex and recentChange', () => {
  const at = (n: number, entry: Partial<DraftHistoryEntry>): RoomHistoryEntry => ({ at: n, type: 'draft', entry: { at: n, byStaff: false, ...entry } as DraftHistoryEntry });
  const banBy1 = at(1, { type: 'ban', killer: 'a', team: 'team1', random: false });
  const random = (n: number, killer = 'b') => at(n, { type: 'ban', killer, team: null, random: true });

  it('keeps an action over what it caused, but not over a later random ban', () => {
    expect(lastActionIndex([])).toBe(-1);
    expect(lastActionIndex([{ at: 0, type: 'started', forced: false }, at(0, { type: 'toss' })])).toBe(-1);
    expect(lastActionIndex([banBy1, random(1), { at: 3, type: 'paused' }])).toBe(0);
    expect(lastActionIndex([banBy1, at(1, { type: 'toss' }), at(5, { type: 'first', via: 'toss' }), random(5), random(5, 'c')])).toBe(3);
    expect(lastActionIndex([random(1)])).toBe(0);
    expect(lastActionIndex([banBy1, { at: 2, type: 'undo', requestedBy: null, approvedBy: null, byStaff: true, undone: [] }])).toBe(1);
  });

  it('points out the killers, sets and steps of the latest action', () => {
    const pickIt = at(2, { type: 'pick', killer: 'c', team: 'team2', setIndex: 0 });
    expect(recentChange([banBy1, pickIt, random(2)], 1, 3)).toEqual({ fromHistory: 1, fromStep: 1, killers: { c: 'pick', b: 'ban' }, sets: [0] });
    // Seen in one go: only the last action's.
    expect(recentChange([banBy1, pickIt], 0, 2)).toMatchObject({ fromStep: 0, killers: { c: 'pick' } });
    // An undo leaves nothing new on the board.
    expect(recentChange([banBy1, { at: 3, type: 'undo', requestedBy: null, approvedBy: null, byStaff: true, undone: [] }], 0, 0)).toMatchObject({ fromStep: 0, killers: {}, sets: [] });
  });
});
