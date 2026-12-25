// Map drafts through the room: who may act, private tentative maps, reconnects, and a staff change
// of a killer after the draft.
import { describe, expect, it } from 'vitest';
import rosterJson from '../../../packages/core/src/roster.json';
import type { ResultDoc, Ruleset } from '@pb/core';
import { advanceClock, connect, createRoom, enter, playOut, readyBoth, req, setupTeams, simpleRuleset, syncAll } from './helpers';

const maps = rosterJson.maps.map((m) => m.id);
const [A, B, C] = maps as [string, string, string];

const rules = (over: Partial<Ruleset> = {}): Ruleset => ({
  ...simpleRuleset,
  killerMaps: { 'the-oni': [A, B, C], 'the-spirit': [A, B], 'the-wraith': [B, C], 'the-doctor': C },
  mapDraft: { timing: 'afterPick', byCount: { 2: { type: 'opponent' }, 3: { type: 'veto', first: 'opponent', bans: 1, pick: 'picker' } } },
  ...over,
});

const pick = (killer: string) => ({ type: 'act', action: { kind: 'select', killer } }) as const;
const pickMap = (map: string) => ({ type: 'act', action: { kind: 'selectMap', map } }) as const;

describe('map draft', () => {
  it('runs through both captains with permission checks, private tentative maps and reconnects', async () => {
    const t = await setupTeams({}, rules({ timer: { defaultSec: 60 } }));
    const a2 = await enter(t.room.roomId, t.room.tokens.team1!, 'A2');
    const b2 = await enter(t.room.roomId, t.room.tokens.team2!, 'B2');
    t.all.push(a2, b2);
    await readyBoth(t);
    for (const [c, k] of [[t.a, 'the-blight'], [t.b, 'the-nurse'], [t.a, 'the-oni']] as const) {
      await c.ok(pick(k));
      await syncAll(t.all, c.view.revision);
    }
    // Set 1: the opponent (team2) bans one of three.
    expect(t.a.view.draft!.pending).toMatchObject({ type: 'selectMap', kind: 'ban', team: 'team2', setIndex: 0, options: [A, B, C] });
    expect(t.a.view.roster.maps.map((m) => m.id).sort()).toEqual([A, B, C].sort());
    expect(t.a.view.timer.durationMs).toBe(60_000);

    expect(await t.a.cmd(pickMap(A))).toMatchObject({ ok: false, error: 'action_wrong_team' });
    expect(await b2.cmd(pickMap(A))).toMatchObject({ ok: false, error: 'not_captain' });
    expect(await t.b.cmd(pickMap('no-such-map'))).toMatchObject({ ok: false, error: 'action_unavailable_map' });
    expect(await t.b.cmd(pick('the-spirit'))).toMatchObject({ ok: false, error: 'action_wrong_pending' });

    // Tentative: the acting team only.
    expect(await t.a.cmd({ type: 'tentativeMap', map: A })).toMatchObject({ ok: false, error: 'action_wrong_pending' });
    expect(await t.b.cmd({ type: 'tentative', killer: 'the-spirit' })).toMatchObject({ ok: false, error: 'action_wrong_pending' });
    expect(await t.b.cmd({ type: 'tentativeMap', map: 'no-such-map' })).toMatchObject({ ok: false, error: 'action_unavailable_map' });
    const seen = [t.a.messages.length, a2.messages.length];
    await t.b.ok({ type: 'tentativeMap', map: C });
    await b2.waitState((v) => v.tentativeMap === C);
    expect(b2.view.tentative).toBeNull();
    // A reconnecting teammate gets it back; the other team never does.
    const b3 = await connect(t.room.roomId, b2.session, 'B2-re');
    expect(b3.view.tentativeMap).toBe(C);
    const deadline = t.b.view.timer.deadline;
    expect(b3.view.timer.deadline).toBe(deadline);
    const aRe = await connect(t.room.roomId, a2.session, 'A2-re');
    expect(aRe.view.tentativeMap).toBeNull();
    for (const [i, c] of [t.a, a2].entries()) {
      for (const m of c.messages.slice(seen[i])) if (m.type === 'state') expect(m.view.tentativeMap).toBeNull();
    }

    await advanceClock(t.room.roomId, 1000);
    await t.b.ok(pickMap(C));
    await syncAll(t.all, t.b.view.revision);
    expect(t.b.view.tentativeMap).toBeNull();
    expect(t.a.view.draft!.pending).toMatchObject({ kind: 'pick', team: 'team1', options: [A, B] });
    expect(t.a.view.timer.deadline).toBeGreaterThan(deadline!);

    // Undo by agreement brings the ban back.
    await t.b.ok({ type: 'requestUndo' });
    await syncAll(t.all, t.b.view.revision);
    await t.a.ok({ type: 'respondUndo', accept: true });
    await syncAll(t.all, t.a.view.revision);
    expect(t.a.view.draft!.pending).toMatchObject({ kind: 'ban', team: 'team2', options: [A, B, C] });
    expect(t.a.view.history.at(-1)).toMatchObject({ type: 'undo', undone: [{ type: 'mapBan', map: C }] });

    await playOut(t);
    expect(t.a.view.status).toBe('complete');
    expect(t.a.view.draft!.sets.map((s) => s.map)).not.toContain(null);
  });

  it('staff changing a killer after the draft reopens that map draft and blocks finalizing', async () => {
    const t = await setupTeams({ mode: 'staffed' }, rules({ timer: { defaultSec: 60 } }));
    const staff = t.staff!;
    await readyBoth(t);
    for (const [c, k] of [[t.a, 'the-blight'], [t.b, 'the-nurse'], [t.a, 'the-doctor'], [t.b, 'the-spirit']] as const) {
      await c.ok(pick(k));
      await syncAll(t.all, c.view.revision);
    }
    // Staff act for the opponent of the last picker.
    expect(await staff.cmd({ ...pickMap(A), onBehalfOf: 'team2' })).toMatchObject({ ok: false, error: 'action_wrong_team' });
    await staff.ok({ ...pickMap(A), onBehalfOf: 'team1' });
    await syncAll(t.all, staff.view.revision);
    expect(staff.view.status).toBe('complete');
    const before = staff.view.draft!.sets;

    await staff.ok({ type: 'act', action: { kind: 'override', setIndex: 0, killer: 'the-oni' } });
    await syncAll(t.all, staff.view.revision);
    expect(staff.view.status).toBe('drafting');
    expect(staff.view.timer.durationMs).toBe(60_000);
    expect(staff.view.draft!.pending).toMatchObject({ type: 'selectMap', kind: 'ban', team: 'team2', setIndex: 0, redraft: true });
    expect(staff.view.draft!.sets[1]).toEqual(before[1]);
    expect(await staff.cmd({ type: 'confirmFinalize' })).toMatchObject({ ok: false, error: 'wrong_status' });

    await t.b.ok(pickMap(B));
    await syncAll(t.all, t.b.view.revision);
    await staff.ok({ ...pickMap(C), onBehalfOf: 'team1' });
    await syncAll(t.all, staff.view.revision);
    expect(staff.view.status).toBe('complete');
    expect(staff.view.finalize.confirmed).toEqual({ team1: false, team2: false, staff: false });
    expect(staff.view.draft!.sets[0]).toMatchObject({ killer: 'the-oni', map: C, pickedBy: 'team1', killerFirst: before[0]!.killerFirst });

    await staff.ok({ type: 'confirmFinalize' });
    await syncAll(t.all, staff.view.revision);
    const res = await req<ResultDoc>(`/api/results/${staff.view.resultId}`);
    expect(res.status).toBe(200);
    expect(res.body.sets[0]).toMatchObject({ map: C, mapDraft: { candidates: [A, B, C], bans: [{ map: B, by: 'team2' }], pickedBy: 'team1' } });
    expect(res.body.history.flatMap((h) => (h.type === 'draft' ? [h.entry.type] : [])).slice(-3)).toEqual(['override', 'mapBan', 'mapPick']);
  });

  it('refuses to create a room with an uncredited last killer and several maps', async () => {
    const r = rules({ pool: ['the-oni', 'the-spirit'], setCount: 1, sides: [{ type: 'none' }], mapDraft: undefined });
    const block = r.blocks[0]!;
    if (block.type !== 'phase') throw new Error('phase expected');
    r.blocks = [{ ...block, steps: [{ type: 'ban', actor: 'first' }, { type: 'lastKiller', credit: 'none' }] }];
    await expect(createRoom({}, r)).rejects.toThrow(/last_killer_maps_uncredited|invalid_ruleset/);
  });

  it('plays rules saved with one map rule per set as written', async () => {
    const legacy = { timing: 'afterPick', sets: [{ type: 'opponent' }, { type: 'picker' }] } as const;
    const t = await setupTeams({}, rules({ mapDraft: { timing: legacy.timing, sets: [...legacy.sets] } }));
    await readyBoth(t);
    expect(t.a.view.ruleset.mapDraft).toEqual(legacy);
    for (const [c, k] of [[t.a, 'the-blight'], [t.b, 'the-nurse'], [t.a, 'the-spirit']] as const) {
      await c.ok(pick(k));
      await syncAll(t.all, c.view.revision);
    }
    expect(t.a.view.draft!.pending).toMatchObject({ type: 'selectMap', kind: 'pick', team: 'team2', setIndex: 0 });
    await t.b.ok(pickMap(A));
    await syncAll(t.all, t.b.view.revision);
    await t.b.ok(pick('the-wraith'));
    await syncAll(t.all, t.b.view.revision);
    expect(t.a.view.draft!.pending).toMatchObject({ type: 'selectMap', kind: 'pick', team: 'team2', setIndex: 1 });
  });

  it('refuses more map bans than leave one map', async () => {
    await expect(createRoom({}, rules({ mapDraft: { timing: 'afterPick', byCount: { 3: { type: 'veto', first: 'picker', bans: 3, pick: 'picker' } } } }))).rejects.toThrow(/map_bans_too_many|invalid_ruleset/);
  });

  it('takes a pool where every killer has every map', async () => {
    const pool = rosterJson.killers.map((k) => k.id);
    const room = await createRoom({}, rules({ pool, killerMaps: Object.fromEntries(pool.map((k) => [k, maps])) }));
    expect(room.roomId).toBeTruthy();
  });
});
