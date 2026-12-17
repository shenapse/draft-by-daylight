import { evictDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { communityCupGroup, type Ruleset } from '@pb/core';
import { advanceClock, connect, dump, enter, playOut, readyBoth, setupTeams, settle, simpleRuleset, stub, syncAll } from './helpers';

describe('commands: races and retries', () => {
  it('two racing actions for one turn: exactly one commits', async () => {
    const t = await setupTeams({ mode: 'staffed', startMode: 'auto' });
    await readyBoth(t);
    const rev = t.a.view.revision;
    // Captain and staff both act for team1 on the same revision, sent back to back.
    const [x, y] = await Promise.all([
      t.a.cmd({ type: 'act', action: { kind: 'select', killer: 'the-nurse' } }, { rev }),
      t.staff!.cmd({ type: 'act', action: { kind: 'select', killer: 'the-oni' }, onBehalfOf: 'team1' }, { rev }),
    ]);
    expect([x.ok, y.ok].filter(Boolean)).toHaveLength(1);
    const loser = x.ok ? y : x;
    expect(loser.ok === false && loser.error).toBe('stale');
    await syncAll(t.all, rev + 1);
    expect(t.b.view.draft!.bans).toHaveLength(1);
    expect(t.b.view.revision).toBe(rev + 1);

    // Without a matching revision the second one fails on the engine instead (wrong turn).
    const again = await t.staff!.cmd({ type: 'act', action: { kind: 'select', killer: 'the-spirit' }, onBehalfOf: 'team1' });
    expect(again).toMatchObject({ ok: false, error: 'action_wrong_team' });
  });

  it('simultaneous rights requests from both teams both commit; a second request from one team is refused', async () => {
    const t = await setupTeams({}, communityCupGroup);
    await readyBoth(t);
    const rev = t.a.view.revision;
    const [x, y] = await Promise.all([
      t.a.cmd({ type: 'submitRight', blockId: 'rights', round: 1, choice: 0 }, { rev }),
      t.b.cmd({ type: 'submitRight', blockId: 'rights', round: 1, choice: 1 }, { rev }),
    ]);
    expect([x.ok, y.ok]).toEqual([true, true]);
    const again = await t.a.cmd({ type: 'submitRight', blockId: 'rights', round: 1, choice: 1 }, { rev });
    expect(again).toMatchObject({ ok: false });
  });

  it('a draft command is stale only when the draft changed since the sender\'s view', async () => {
    const t = await setupTeams({}, communityCupGroup);
    await readyBoth(t);
    await Promise.all([
      t.a.ok({ type: 'submitRight', blockId: 'rights', round: 1, choice: 0 }),
      t.b.ok({ type: 'submitRight', blockId: 'rights', round: 1, choice: 1 }),
    ]);
    await syncAll(t.all, Math.max(t.a.view.revision, t.b.view.revision));
    const chooser = t.a.view.draft!.pending!.type === 'chooseFirst' && t.a.view.draft!.pending!.team === 'team1' ? t.a : t.b;
    await chooser.ok({ type: 'act', action: { kind: 'chooseFirst', team: 'team1' } });
    await syncAll(t.all, chooser.view.revision);
    const rev = t.a.view.revision; // team1 (t.a) makes the first ban
    // Bump the revision twice without touching the draft: an undo request and its cancellation.
    await t.b.ok({ type: 'requestUndo' });
    await t.b.ok({ type: 'cancelUndo' });
    await syncAll(t.all, rev + 2);
    expect(await t.a.cmd({ type: 'act', action: { kind: 'select', killer: 'the-nurse' } }, { rev })).toMatchObject({ ok: true });
    // The draft changed after `rev`: team2's action based on it is stale.
    expect(await t.b.cmd({ type: 'act', action: { kind: 'select', killer: 'the-oni' } }, { rev: rev + 2 })).toMatchObject({
      ok: false,
      error: 'stale',
    });
  });

  it('a retried commandId commits once and returns the same ack', async () => {
    const t = await setupTeams();
    await readyBoth(t);
    const rev = t.a.view.revision;
    const cmd = { type: 'act', action: { kind: 'select', killer: 'the-nurse' } } as const;
    const first = await t.a.cmd(cmd, { rev, commandId: 'retry-0001' });
    expect(first.ok).toBe(true);
    const second = await t.a.cmd(cmd, { rev, commandId: 'retry-0001' });
    expect(second).toEqual(first);
    // Also from a fresh connection of the same participant (reload).
    const again = await connect(t.room.roomId, t.a.session, 'A1-reload');
    expect(await again.cmd(cmd, { rev, commandId: 'retry-0001' })).toEqual(first);
    await settle();
    expect(t.b.view.draft!.bans).toHaveLength(1);
    expect(t.b.view.revision).toBe(rev + 1);
    // Errors are remembered too: the same id never runs twice.
    const bad = await t.a.cmd(cmd, { rev: 0, commandId: 'retry-0002' });
    expect(bad).toMatchObject({ ok: false, error: 'stale' });
    expect(await t.a.cmd(cmd, { rev: t.a.view.revision, commandId: 'retry-0002' })).toEqual(bad);
  });

  it('rejects malformed messages, commands before auth and missing expectedRevision', async () => {
    const t = await setupTeams();
    await readyBoth(t);
    t.a.send({ type: 'cmd', commandId: 'malformed-1', cmd: { type: 'act', action: { kind: 'nope' } } });
    expect(await t.a.waitFor((m) => m.type === 'ack' && m.commandId === 'malformed-1')).toMatchObject({ ok: false, error: 'bad_request' });
    t.a.ws.send('not json');
    await t.a.waitFor((m) => m.type === 'error' && m.error === 'bad_request');
    expect(await t.a.cmd({ type: 'act', action: { kind: 'select', killer: 'the-nurse' } }, { rev: null })).toMatchObject({ ok: false, error: 'bad_request' });
    expect(await t.b.cmd({ type: 'act', action: { kind: 'select', killer: 'the-nurse' } })).toMatchObject({ ok: false, error: 'action_wrong_team' });
    expect(await t.a.cmd({ type: 'act', action: { kind: 'select', killer: 'the-trapper' } })).toMatchObject({ ok: false, error: 'action_unknown_killer' });
    t.a.send({ type: 'ping' });
    await t.a.waitFor((m) => m.type === 'pong');
  });
});

describe('recovery', () => {
  it('state survives a Durable Object restart; clients reconnect and continue', async () => {
    const t = await setupTeams();
    await readyBoth(t);
    await t.a.ok({ type: 'act', action: { kind: 'select', killer: 'the-nurse' } });
    const rev = t.a.view.revision;
    const before = await dump(t.room.roomId);

    await evictDurableObject(stub(t.room.roomId), { webSockets: 'close' });
    await t.a.closed;
    const a = await connect(t.room.roomId, t.a.session, 'A1');
    const b = await connect(t.room.roomId, t.b.session, 'B1');
    expect(a.view.revision).toBe(rev);
    expect(a.view.draft!.bans.map((x) => x.killer)).toEqual(['the-nurse']);
    expect(a.view.me.isCaptain).toBe(true);
    expect(a.view.draft!.pending).toMatchObject({ type: 'select', team: 'team2' });
    expect((await dump(t.room.roomId)).history).toEqual(before.history);
    await b.ok({ type: 'act', action: { kind: 'select', killer: 'the-oni' } });
    await a.waitState((v) => v.draft?.bans.length === 2);
  });

  it('hibernation keeps sockets authenticated across eviction', async () => {
    const t = await setupTeams();
    await readyBoth(t);
    await evictDurableObject(stub(t.room.roomId), { webSockets: 'hibernate' });
    await t.a.ok({ type: 'act', action: { kind: 'select', killer: 'the-nurse' } });
    await t.b.waitState((v) => v.draft?.bans.length === 1);
  });

  it('captain disconnect pauses the timer; a teammate can claim only after the grace period', async () => {
    const timed: Ruleset = { ...simpleRuleset, timer: { defaultSec: 30 } };
    const t = await setupTeams({ captainGraceSec: 15 }, timed);
    const a2 = await enter(t.room.roomId, t.room.tokens.team1!, 'A2');
    t.all.push(a2);
    await readyBoth(t);
    const v0 = a2.view;
    expect(v0.timer).toMatchObject({ durationMs: 30_000, paused: false, expired: false });
    expect(v0.timer.deadline).toBeGreaterThan(v0.serverNow);

    expect(await a2.cmd({ type: 'claimCaptain' }, { rev: null })).toMatchObject({ ok: false, error: 'captain_present' });
    t.a.close();
    const v1 = await a2.waitState((v) => v.teams[0].captainDisconnectedAt !== null);
    expect(v1.participants.find((p) => p.name === 'A1')!.connected).toBe(false);
    expect(v1.teams[0].claimableAt).toBe(v1.teams[0].captainDisconnectedAt! + 15_000);
    expect(v1.timer).toMatchObject({ paused: true, pausedReason: 'captainDisconnected', deadline: null });
    expect(v1.timer.pausedRemainingMs).toBeGreaterThan(25_000);

    expect(await a2.cmd({ type: 'claimCaptain' }, { rev: null })).toMatchObject({ ok: false, error: 'grace_not_elapsed' });
    // While paused, time does not run out.
    await advanceClock(t.room.roomId, 16_000);
    await a2.ok({ type: 'claimCaptain' }, { rev: null });
    expect(a2.view.me.isCaptain).toBe(true);
    expect(a2.view.history.at(-1)).toMatchObject({ type: 'captain', via: 'graceClaim', participantName: 'A2' });
    expect(a2.view.timer.paused).toBe(false);
    expect(a2.view.timer.expired).toBe(false);
    expect(a2.view.timer.deadline! - a2.view.serverNow).toBeGreaterThan(25_000);

    // The returning former captain respects the new assignment.
    const back = await connect(t.room.roomId, t.a.session, 'A1-back');
    expect(back.view.me.isCaptain).toBe(false);
    expect(await back.cmd({ type: 'claimCaptain' }, { rev: null })).toMatchObject({ ok: false, error: 'captain_present' });

    // Timer runs out: nothing is skipped, the action stays pending.
    await advanceClock(t.room.roomId, 31_000);
    await a2.ok({ type: 'tentative', killer: 'the-nurse' }, { rev: null });
    expect(a2.view.timer.expired).toBe(true);
    expect(a2.view.draft!.pending).toMatchObject({ type: 'select', team: 'team1' });
    await a2.ok({ type: 'act', action: { kind: 'select', killer: 'the-nurse' } });
    expect(a2.view.timer.expired).toBe(false);
  });
});

describe('undo', () => {
  it('request → accept undoes one action; decline and cancel; staff undo', async () => {
    const t = await setupTeams({ mode: 'staffed', startMode: 'auto' });
    await readyBoth(t);
    expect(await t.a.cmd({ type: 'requestUndo' })).toMatchObject({ ok: false, error: 'nothing_to_undo' });
    await t.a.ok({ type: 'act', action: { kind: 'select', killer: 'the-nurse' } });
    await syncAll(t.all, t.a.view.revision);

    // Request by team1, declined by team2.
    await t.a.ok({ type: 'requestUndo' });
    expect(await t.a.cmd({ type: 'requestUndo' })).toMatchObject({ ok: false, error: 'undo_pending' });
    await syncAll(t.all, t.a.view.revision);
    expect(t.b.view.undoRequest).toMatchObject({ team: 'team1' });
    expect(await t.a.cmd({ type: 'respondUndo', accept: true })).toMatchObject({ ok: false, error: 'forbidden' });
    await t.b.ok({ type: 'respondUndo', accept: false });
    expect(t.b.view.undoRequest).toBeNull();
    expect(t.b.view.history.at(-1)).toMatchObject({ type: 'undoDeclined', team: 'team2' });
    expect(await t.b.cmd({ type: 'respondUndo', accept: true })).toMatchObject({ ok: false, error: 'no_undo_request' });

    // Request then cancel.
    await t.a.ok({ type: 'requestUndo' });
    await syncAll(t.all, t.a.view.revision);
    expect(await t.b.cmd({ type: 'cancelUndo' }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
    await t.a.ok({ type: 'cancelUndo' }, { rev: null });

    // A new action cancels a pending request.
    await t.b.ok({ type: 'requestUndo' });
    await syncAll(t.all, t.b.view.revision);
    await t.b.ok({ type: 'act', action: { kind: 'select', killer: 'the-oni' } });
    expect(t.b.view.undoRequest).toBeNull();

    // Request → accept.
    await syncAll(t.all, t.b.view.revision);
    await t.b.ok({ type: 'requestUndo' });
    await syncAll(t.all, t.b.view.revision);
    await t.a.ok({ type: 'respondUndo', accept: true });
    await syncAll(t.all, t.a.view.revision);
    expect(t.b.view.draft!.bans.map((x) => x.killer)).toEqual(['the-nurse']);
    expect(t.b.view.draft!.pending).toMatchObject({ type: 'select', team: 'team2' });
    const u = t.b.view.history.find((h) => h.type === 'undo');
    expect(u).toMatchObject({ requestedBy: 'team2', approvedBy: 'team1', byStaff: false });
    expect(u?.type === 'undo' && u.undone.map((e) => e.type)).toEqual(['ban']);
    // The undone ban stays in history as it happened.
    expect(t.b.view.history.filter((h) => h.type === 'draft' && h.entry.type === 'ban')).toHaveLength(2);

    // Staff undo directly; captains cannot use the staff command.
    expect(await t.a.cmd({ type: 'undo' })).toMatchObject({ ok: false, error: 'forbidden' });
    await t.staff!.ok({ type: 'undo' });
    await syncAll(t.all, t.staff!.view.revision);
    expect(t.a.view.draft!.bans).toHaveLength(0);
    expect(t.a.view.history.at(-1)).toMatchObject({ type: 'undo', requestedBy: null, approvedBy: null, byStaff: true });
    expect(await t.staff!.cmd({ type: 'undo' })).toMatchObject({ ok: false, error: 'nothing_to_undo' });
  });

  it('undo after completion resets finalize confirmations', async () => {
    const t = await setupTeams();
    await readyBoth(t);
    await playOut(t);
    await t.a.ok({ type: 'confirmFinalize' });
    await syncAll(t.all, t.a.view.revision);
    await t.b.ok({ type: 'requestUndo' });
    await syncAll(t.all, t.b.view.revision);
    await t.a.ok({ type: 'respondUndo', accept: true });
    expect(t.a.view.status).toBe('drafting');
    expect(t.a.view.finalize.confirmed).toEqual({ team1: false, team2: false, staff: false });
  });
});
