import { describe, expect, it } from 'vitest';
import { communityCupFinalsAdvance, communityCupGroup, type ResultDoc } from '@pb/core';
import { Client, advanceClock, config, createRoom, enter, join, openSocket, playOut, readyBoth, req, setupTeams, simpleRuleset, syncAll } from './helpers';

describe('self-service room', () => {
  it('create → join → ready → auto start → full Community Cup group draft → both captains finalize → result', async () => {
    const t = await setupTeams({}, communityCupGroup);
    const org = await enter(t.room.roomId, t.room.tokens.manage, 'Org');
    t.all.push(org);
    expect(t.a.view.status).toBe('lobby');
    expect(t.a.view.me).toMatchObject({ role: 'member', team: 'team1', isCaptain: true });
    expect(org.view.me.role).toBe('organizer');
    expect(org.view.links?.team1).toBe(t.room.links.team1);
    expect(t.a.view.links).toBeNull();
    expect(t.a.view.draft).toBeNull();

    await t.a.ok({ type: 'setReady', ready: true }, { rev: null });
    await t.b.waitState((v) => v.teams[0].ready);
    expect(t.b.view.status).toBe('lobby');
    await t.b.ok({ type: 'setReady', ready: true }, { rev: null });
    await syncAll(t.all, t.b.view.revision);
    expect(t.a.view.status).toBe('drafting');
    expect(t.a.view.history.find((h) => h.type === 'started')).toMatchObject({ forced: false });
    expect(t.a.view.draft!.pending).toMatchObject({ type: 'rights' });
    // Organizer has no powers after the start and no links.
    expect(org.view.links).toBeNull();
    expect((await org.cmd({ type: 'act', action: { kind: 'select', killer: 'the-nurse' }, onBehalfOf: 'team1' })).ok).toBe(false);

    await playOut(t);
    expect(t.a.view.status).toBe('complete');
    expect(t.a.view.draft!.sets.map((s) => s.killer)).toEqual([expect.any(String), expect.any(String)]);
    expect(t.a.view.draft!.sets.every((s) => s.map && s.killerFirst)).toBe(true);
    expect(t.a.view.finalize).toEqual({ requires: 'captains', confirmed: { team1: false, team2: false, staff: false } });

    await t.a.ok({ type: 'confirmFinalize' });
    await syncAll(t.all, t.a.view.revision);
    expect(t.b.view.finalize.confirmed.team1).toBe(true);
    expect(t.b.view.status).toBe('complete');
    await t.b.ok({ type: 'confirmFinalize' });
    await syncAll(t.all, t.b.view.revision);
    const v = t.a.view;
    expect(v.status).toBe('finalized');
    expect(v.resultId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(v.completedAt).not.toBeNull();
    expect(v.expiresAt).toBe(v.completedAt! + 7 * 24 * 3600_000);

    const r = await req<ResultDoc>(`/api/results/${v.resultId}`);
    expect(r.status).toBe(200);
    expect(r.headers.get('X-Robots-Tag')).toContain('noindex');
    expect(r.body).toMatchObject({
      resultId: v.resultId,
      roomTitle: 'Test Cup',
      teamNames: ['Alpha', 'Bravo'],
      startedAt: v.startedAt,
      completedAt: v.completedAt,
      expiresAt: v.completedAt! + 30 * 24 * 3600_000,
      sets: v.draft!.sets,
    });
    // No names, links or captain/removed entries in the shared result.
    const json = JSON.stringify(r.body);
    for (const name of ['A1', 'B1', 'Org']) expect(json).not.toContain(`"${name}"`);
    expect(json).not.toContain('/join#t=');
    expect(r.body.history.some((h) => h.type === 'captain' || h.type === 'removed')).toBe(false);
    expect(r.body.history.filter((h) => h.type === 'draft').length).toBeGreaterThan(10);
    expect(r.body.history.at(-1)!.type).toBe('finalized');

    // Finalized: immutable.
    const late = await t.a.cmd({ type: 'requestUndo' });
    expect(late).toMatchObject({ ok: false, error: 'wrong_status' });
    const lateJoin = await req(`/api/rooms/${t.room.roomId}/join`, { method: 'POST', json: { token: t.room.tokens.team1, name: 'Late' } });
    expect(lateJoin.body).toEqual({ error: 'wrong_status' });
  });

  it('open room: entrants choose a team, then claim captaincy', async () => {
    const room = await createRoom({ joinMode: 'open' });
    const x = await enter(room.roomId, room.tokens.open!, 'X');
    expect(x.view.me.team).toBeNull();
    expect(await x.cmd({ type: 'claimCaptain' }, { rev: null })).toMatchObject({ ok: false, error: 'no_team' });
    await x.ok({ type: 'chooseTeam', team: 'team2' }, { rev: null });
    expect(x.view.me.team).toBe('team2');
    await x.ok({ type: 'claimCaptain' }, { rev: null });
    expect(x.view.teams[1].captainId).toBe(x.view.me.participantId);
  });

  it('open room: members switch teams until the start; a captain gives up the role and the ready mark', async () => {
    const room = await createRoom({ joinMode: 'open', maxTeamMembers: 2 });
    const [x, y, z] = (await Promise.all(['X', 'Y', 'Z'].map((n) => enter(room.roomId, room.tokens.open!, n)))) as [Client, Client, Client];
    await x.ok({ type: 'chooseTeam', team: 'team1' }, { rev: null });
    await x.ok({ type: 'claimCaptain' }, { rev: null });
    await x.ok({ type: 'setReady', ready: true }, { rev: null });
    const rev = x.view.revision;
    await x.ok({ type: 'chooseTeam', team: 'team1' }, { rev: null });
    expect(x.view).toMatchObject({ revision: rev, me: { team: 'team1', isCaptain: true } });

    await x.ok({ type: 'chooseTeam', team: 'team2' }, { rev: null });
    expect(x.view.me).toMatchObject({ team: 'team2', isCaptain: false });
    expect(x.view.teams.map((t) => [t.captainId, t.ready])).toEqual([[null, false], [null, false]]);

    // A full team takes nobody else; a member leaving does not unready the captain.
    await y.ok({ type: 'chooseTeam', team: 'team2' }, { rev: null });
    await z.ok({ type: 'chooseTeam', team: 'team1' }, { rev: null });
    expect(await z.cmd({ type: 'chooseTeam', team: 'team2' }, { rev: null })).toMatchObject({ ok: false, error: 'team_full' });
    await x.ok({ type: 'claimCaptain' }, { rev: null });
    await x.ok({ type: 'setReady', ready: true }, { rev: null });
    await y.ok({ type: 'chooseTeam', team: 'team1' }, { rev: null });
    expect(y.view.teams[1]).toMatchObject({ captainId: x.view.me.participantId, ready: true });

    await y.ok({ type: 'claimCaptain' }, { rev: null });
    await y.ok({ type: 'setReady', ready: true }, { rev: null });
    expect(y.view.status).toBe('drafting');
    expect(await z.cmd({ type: 'chooseTeam', team: 'team2' }, { rev: null })).toMatchObject({ ok: false, error: 'wrong_status' });
  });

  it('a team invitation decides the team, and player seats are fixed: neither can switch', async () => {
    const t = await setupTeams();
    expect(await t.a.cmd({ type: 'chooseTeam', team: 'team2' }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
    const room = await createRoom({ joinMode: 'open', sideNames: 'player', teamNames: ['', ''], maxTeamMembers: 1 });
    const x = await enter(room.roomId, room.tokens.open!, 'X');
    expect(await x.cmd({ type: 'chooseTeam', team: 'team2' }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
  });

  it('open room with one member per team: switching makes the member captain of the new team', async () => {
    const room = await createRoom({ joinMode: 'open', maxTeamMembers: 1 });
    const x = await enter(room.roomId, room.tokens.open!, 'X');
    await x.ok({ type: 'chooseTeam', team: 'team1' }, { rev: null });
    await x.ok({ type: 'chooseTeam', team: 'team2' }, { rev: null });
    expect(x.view.teams.map((t) => t.captainId)).toEqual([null, x.view.me.participantId]);
  });

  it('lobby: organizer edits rules (clears ready), regenerates invites; members cannot', async () => {
    const t = await setupTeams();
    const org = await enter(t.room.roomId, t.room.tokens.manage, 'Org');
    t.all.push(org);
    await t.a.ok({ type: 'setReady', ready: true }, { rev: null });
    await syncAll(t.all, t.a.view.revision);
    expect(org.view.teams[0].ready).toBe(true);

    const rules = { ...simpleRuleset, name: 'Edited' };
    expect(await t.a.cmd({ type: 'updateRoom', ruleset: rules }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
    const bad = await org.cmd({ type: 'updateRoom', ruleset: { ...rules, pool: [] } }, { rev: null });
    expect(bad).toMatchObject({ ok: false, error: 'invalid_ruleset' });
    expect(await org.cmd({ type: 'updateRoom', config: { ...org.view.config, mode: 'staffed' } }, { rev: null })).toMatchObject({ ok: false, error: 'bad_request' });
    await org.ok({ type: 'updateRoom', ruleset: rules, config: { ...org.view.config, title: 'Renamed', startMode: 'staff' } }, { rev: null });
    await syncAll(t.all, org.view.revision);
    expect(t.a.view.ruleset.name).toBe('Edited');
    expect(t.a.view.config).toMatchObject({ title: 'Renamed', startMode: 'auto' });
    expect(t.a.view.teams.map((x) => x.ready)).toEqual([false, false]);
    expect(t.a.view.history.some((h) => h.type === 'rulesEdited')).toBe(true);

    const old = t.room.tokens.team1!;
    const ack = await org.ok({ type: 'regenerateInvite', which: 'team1' }, { rev: null });
    const fresh = ack.ok && ack.data?.links?.team1;
    expect(fresh).toMatch(/#t=[0-9a-f]{64}$/);
    expect(fresh).not.toContain(old);
    expect(org.view.links!.team1).toBe(fresh);
    expect((await req(`/api/rooms/${t.room.roomId}/join`, { method: 'POST', json: { token: old, name: 'Z' } })).status).toBe(401);
    await join(t.room.roomId, (fresh as string).split('#t=')[1]!, 'Z');

    // Switching to an open room replaces the team links with one participant link.
    await org.ok({ type: 'updateRoom', config: { ...org.view.config, joinMode: 'open' } }, { rev: null });
    expect(Object.keys(org.view.links!).sort()).toEqual(['manage', 'open']);
  });

  it('Community Cup finals (toss chooser, last killer) completes', async () => {
    const t = await setupTeams({}, communityCupFinalsAdvance);
    await readyBoth(t);
    await playOut(t, { rights: { team1: 0, team2: 0 } }); // clash → toss
    const d = t.a.view.draft!;
    expect(d.sets).toHaveLength(3);
    expect(d.sets.every((s) => s.killer && s.killerFirst)).toBe(true);
    expect(d.history.some((h) => h.type === 'toss' && h.purpose === 'rightsClash')).toBe(true);
    expect(d.history.some((h) => h.type === 'lastKiller')).toBe(true);
  });

  it('a coin toss waits, without a timer, until both captains confirm it', async () => {
    const t = await setupTeams({}, communityCupFinalsAdvance);
    const member = await enter(t.room.roomId, t.room.tokens.team1!, 'A2');
    t.all.push(member);
    await readyBoth(t);
    await t.a.ok({ type: 'submitRight', blockId: 'rights', round: 1, choice: 0 });
    await t.b.ok({ type: 'submitRight', blockId: 'rights', round: 1, choice: 0 });
    await syncAll(t.all, t.b.view.revision);
    const p = t.a.view.draft!.pending!;
    expect(p).toMatchObject({ type: 'confirmToss', key: 'rights:rights:clash', purpose: 'rightsClash', confirmed: { team1: false, team2: false } });
    expect(t.a.view.timer.durationMs).toBeNull();
    expect(t.a.view.draft!.rights).toEqual({});

    expect(await t.a.cmd({ type: 'confirmToss', key: 'side:0' })).toMatchObject({ ok: false, error: 'action_wrong_pending' });
    expect(await member.cmd({ type: 'confirmToss', key: 'rights:rights:clash' })).toMatchObject({ ok: false, error: 'not_captain' });
    expect(await t.a.cmd({ type: 'confirmToss', key: 'rights:rights:clash', onBehalfOf: 'team2' })).toMatchObject({ ok: false, error: 'forbidden' });
    // Nothing is undone while waiting: there is nothing before the toss to undo.
    expect(await t.a.cmd({ type: 'requestUndo' })).toMatchObject({ ok: false, error: 'nothing_to_undo' });

    await t.a.ok({ type: 'confirmToss', key: 'rights:rights:clash' });
    await syncAll(t.all, t.a.view.revision);
    expect(t.b.view.draft!.pending).toMatchObject({ type: 'confirmToss', confirmed: { team1: true, team2: false } });
    // A repeated confirmation changes nothing.
    const rev = t.a.view.revision;
    await t.a.ok({ type: 'confirmToss', key: 'rights:rights:clash' });
    expect(t.a.view.revision).toBe(rev);

    await t.b.ok({ type: 'confirmToss', key: 'rights:rights:clash' });
    await syncAll(t.all, t.b.view.revision);
    expect(t.a.view.draft!.rights.rights).toMatchObject({ resolvedBy: 'toss' });
    expect(t.a.view.draft!.pending!.type).not.toBe('confirmToss');
  });

  it('staff confirm a coin toss for a team', async () => {
    const t = await setupTeams({ mode: 'staffed', startMode: 'auto' }, communityCupFinalsAdvance);
    const staff = t.staff!;
    await readyBoth(t);
    await t.a.ok({ type: 'submitRight', blockId: 'rights', round: 1, choice: 1 });
    await t.b.ok({ type: 'submitRight', blockId: 'rights', round: 1, choice: 1 });
    await syncAll(t.all, t.b.view.revision);
    const key = 'rights:rights:clash';
    expect(await staff.cmd({ type: 'confirmToss', key })).toMatchObject({ ok: false, error: 'bad_request' });
    await staff.ok({ type: 'confirmToss', key, onBehalfOf: 'team2' });
    await syncAll(t.all, staff.view.revision);
    expect(t.a.view.draft!.pending).toMatchObject({ type: 'confirmToss', confirmed: { team1: false, team2: true } });
    await t.a.ok({ type: 'confirmToss', key });
    await syncAll(t.all, t.a.view.revision);
    expect(staff.view.draft!.rights.rights).toMatchObject({ resolvedBy: 'toss' });
  });
});

describe('staffed room', () => {
  it('force start, act on behalf, override, restart, staff finalize', async () => {
    const t = await setupTeams({ mode: 'staffed', startMode: 'staff' });
    const staff = t.staff!;
    expect(staff.view.me.role).toBe('staff');
    expect(staff.view.links).toMatchObject({ manage: t.room.links.manage, team1: t.room.links.team1 });

    // Ready alone does not start a staff-start room; start without both ready needs force.
    await t.a.ok({ type: 'setReady', ready: true }, { rev: null });
    expect(await t.a.cmd({ type: 'start' }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
    expect(await staff.cmd({ type: 'start' }, { rev: null })).toMatchObject({ ok: false, error: 'not_ready' });
    await staff.ok({ type: 'start', force: true }, { rev: null });
    await syncAll(t.all, staff.view.revision);
    expect(t.a.view.status).toBe('drafting');
    expect(t.a.view.history.find((h) => h.type === 'started')).toMatchObject({ forced: true });

    // Staff act for team1 (pending), captains still can act for their own team.
    expect(await staff.cmd({ type: 'act', action: { kind: 'select', killer: 'the-nurse' } })).toMatchObject({ ok: false, error: 'bad_request' });
    await staff.ok({ type: 'act', action: { kind: 'select', killer: 'the-nurse' }, onBehalfOf: 'team1' });
    await syncAll(t.all, staff.view.revision);
    const ban = t.a.view.draft!.history.find((h) => h.type === 'ban')!;
    expect(ban).toMatchObject({ killer: 'the-nurse', team: 'team1', byStaff: true });
    expect(await t.a.cmd({ type: 'act', action: { kind: 'select', killer: 'the-oni' } })).toMatchObject({ ok: false, error: 'action_wrong_team' });

    // Override is only allowed once complete.
    expect(await staff.cmd({ type: 'act', action: { kind: 'override', setIndex: 0, killerFirst: 'team2' } })).toMatchObject({
      ok: false,
      error: 'action_not_complete',
    });

    // Restart: new log, history kept.
    await staff.ok({ type: 'restart' }, { rev: null });
    await syncAll(t.all, staff.view.revision);
    expect(t.a.view.draft!.history.some((h) => h.type === 'ban')).toBe(false);
    expect(t.a.view.history.some((h) => h.type === 'restarted')).toBe(true);
    expect(t.a.view.history.some((h) => h.type === 'draft' && h.entry.type === 'ban')).toBe(true);

    await playOut(t, { viaStaff: true });
    expect(t.a.view.status).toBe('complete');
    const before = t.a.view.draft!.sets[0]!;
    await staff.ok({ type: 'act', action: { kind: 'override', setIndex: 0, killerFirst: before.killerFirst === 'team1' ? 'team2' : 'team1' } });
    await syncAll(t.all, staff.view.revision);
    expect(t.a.view.draft!.sets[0]).toMatchObject({ overridden: true });
    expect(await t.a.cmd({ type: 'act', action: { kind: 'override', setIndex: 0, killerFirst: 'team1' } })).toMatchObject({ ok: false, error: 'forbidden' });

    // Captains cannot finalize a staffed room.
    expect(await t.a.cmd({ type: 'confirmFinalize' })).toMatchObject({ ok: false, error: 'forbidden' });
    expect(await staff.cmd({ type: 'confirmFinalize' }, { rev: null })).toMatchObject({ ok: false, error: 'bad_request' });
    await staff.ok({ type: 'confirmFinalize' });
    await syncAll(t.all, staff.view.revision);
    expect(t.a.view.status).toBe('finalized');
    expect(t.a.view.history.slice(-2).map((h) => h.type)).toEqual(['finalizeConfirmed', 'finalized']);
    expect((await req(`/api/results/${t.a.view.resultId}`)).status).toBe(200);
    expect(await staff.cmd({ type: 'restart' }, { rev: null })).toMatchObject({ ok: false, error: 'wrong_status' });
  });

  it('pause blocks captains but not staff; remove participant closes their sockets and frees captaincy', async () => {
    const t = await setupTeams({ mode: 'staffed', startMode: 'auto' });
    const staff = t.staff!;
    await readyBoth(t);
    expect(t.a.view.status).toBe('drafting');
    await staff.ok({ type: 'pause' }, { rev: null });
    await syncAll(t.all, staff.view.revision);
    expect(t.a.view.paused).toBe(true);
    expect(t.a.view.timer.pausedReason).toBe('staff');
    expect(await t.a.cmd({ type: 'act', action: { kind: 'select', killer: 'the-nurse' } })).toMatchObject({ ok: false, error: 'paused' });
    await staff.ok({ type: 'act', action: { kind: 'select', killer: 'the-nurse' }, onBehalfOf: 'team1' });
    expect(await staff.cmd({ type: 'pause' }, { rev: null })).toMatchObject({ ok: false, error: 'wrong_status' });
    await staff.ok({ type: 'resume' }, { rev: null });
    await syncAll(t.all, staff.view.revision);
    await t.b.ok({ type: 'act', action: { kind: 'select', killer: 'the-oni' } });

    const b2 = await enter(t.room.roomId, t.room.tokens.team2!, 'B2');
    expect(await t.b.cmd({ type: 'removeParticipant', participantId: b2.view.me.participantId }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
    await staff.ok({ type: 'removeParticipant', participantId: t.b.view.me.participantId }, { rev: null });
    expect((await t.b.closed).code).toBe(4003);
    await b2.waitState((v) => v.teams[1].captainId === null);
    expect(b2.view.participants.some((p) => p.name === 'B1')).toBe(false);
    // The removed session cannot come back.
    const back = new Client(await openSocket(t.room.roomId), 'B1-again', t.b.session, '');
    back.send({ type: 'auth', session: t.b.session });
    expect((await back.closed).code).toBe(4003);
    await b2.ok({ type: 'claimCaptain' }, { rev: null });
    // Staff may transfer captaincy immediately.
    const b3 = await enter(t.room.roomId, t.room.tokens.team2!, 'B3');
    await staff.ok({ type: 'transferCaptain', to: b3.view.me.participantId }, { rev: null });
    await b3.waitState((v) => v.me.isCaptain);
    // And a captain to a teammate.
    await b3.ok({ type: 'transferCaptain', to: b2.view.me.participantId }, { rev: null });
    await b2.waitState((v) => v.me.isCaptain);
    expect(b2.view.history.filter((h) => h.type === 'captain').map((h) => h.type === 'captain' && h.via)).toEqual(
      expect.arrayContaining(['claim', 'staff', 'transfer']),
    );
  });
});

describe('abandon', () => {
  it('self-service: one captain asks, the other declines or agrees; an abandoned room keeps nothing open', async () => {
    const t = await setupTeams();
    // Not before the start.
    expect(await t.a.cmd({ type: 'requestAbandon' }, { rev: null })).toMatchObject({ ok: false, error: 'wrong_status' });
    await readyBoth(t);
    await t.a.ok({ type: 'act', action: { kind: 'select', killer: 'the-nurse' } });

    // Only captains ask, staff powers don't exist here, and nobody answers an absent request.
    const a2 = await enter(t.room.roomId, t.room.tokens.team1!, 'A2');
    t.all.push(a2);
    expect(await a2.cmd({ type: 'requestAbandon' }, { rev: null })).toMatchObject({ ok: false, error: 'not_captain' });
    expect(await t.a.cmd({ type: 'abandon' }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
    expect(await t.b.cmd({ type: 'respondAbandon', accept: true }, { rev: null })).toMatchObject({ ok: false, error: 'no_abandon_request' });

    // Ask, then decline.
    await t.a.ok({ type: 'requestAbandon' }, { rev: null });
    await syncAll(t.all, t.a.view.revision);
    expect(t.b.view.abandonRequest).toMatchObject({ team: 'team1' });
    expect(await t.a.cmd({ type: 'requestAbandon' }, { rev: null })).toMatchObject({ ok: false, error: 'abandon_pending' });
    expect(await t.a.cmd({ type: 'respondAbandon', accept: true }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
    expect(await t.b.cmd({ type: 'cancelAbandon' }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
    await t.b.ok({ type: 'respondAbandon', accept: false }, { rev: null });
    await syncAll(t.all, t.b.view.revision);
    expect(t.a.view.abandonRequest).toBeNull();
    expect(t.a.view.status).toBe('drafting');

    // Ask, cancel: nothing recorded for the cancel, as with undo.
    await t.b.ok({ type: 'requestAbandon' }, { rev: null });
    await t.b.ok({ type: 'cancelAbandon' }, { rev: null });
    await syncAll(t.all, t.b.view.revision);
    expect(t.a.view.abandonRequest).toBeNull();

    // The draft goes on meanwhile; a pending request survives actions and undo requests.
    await t.b.ok({ type: 'requestAbandon' }, { rev: null });
    await syncAll(t.all, t.b.view.revision);
    await t.b.ok({ type: 'act', action: { kind: 'select', killer: 'the-oni' } });
    await t.a.ok({ type: 'requestUndo' });
    await syncAll(t.all, t.a.view.revision);
    expect(t.a.view.abandonRequest).toMatchObject({ team: 'team2' });

    await t.a.ok({ type: 'respondAbandon', accept: true }, { rev: null });
    await syncAll(t.all, t.a.view.revision);
    const v = t.b.view;
    expect(v.status).toBe('abandoned');
    expect(v.abandonedAt).not.toBeNull();
    expect(v.abandonRequest).toBeNull();
    expect(v.undoRequest).toBeNull();
    expect(v.resultId).toBeNull();
    expect(v.completedAt).toBeNull();
    expect(v.expiresAt).toBe(v.abandonedAt! + 3600_000);
    expect(v.timer).toMatchObject({ paused: false, deadline: null });
    // The draft as it stood stays visible.
    expect(v.draft!.history.filter((h) => h.type === 'ban')).toHaveLength(2);
    expect(v.history.map((h) => h.type).filter((x) => x.startsWith('abandon'))).toEqual([
      'abandonRequested',
      'abandonDeclined',
      'abandonRequested',
      'abandonRequested',
      'abandoned',
    ]);
    expect(v.history.at(-1)).toMatchObject({ type: 'abandoned', requestedBy: 'team2', approvedBy: 'team1', byStaff: false });

    // Final: no draft, undo, captaincy or finalize commands, and no newcomers.
    for (const cmd of [
      { type: 'act', action: { kind: 'select', killer: v.draft!.available[0]! } },
      { type: 'respondUndo', accept: true },
      { type: 'requestAbandon' },
      { type: 'confirmFinalize' },
      { type: 'claimCaptain' },
    ] as const) {
      expect(await t.a.cmd(cmd)).toMatchObject({ ok: false, error: 'wrong_status' });
    }
    expect(await a2.cmd({ type: 'claimCaptain' }, { rev: null })).toMatchObject({ ok: false, error: 'wrong_status' });
    const late = await req(`/api/rooms/${t.room.roomId}/join`, { method: 'POST', json: { token: t.room.tokens.team1, name: 'Late' } });
    expect(late).toMatchObject({ status: 409, body: { error: 'wrong_status' } });
    const info = await req(`/api/rooms/${t.room.roomId}/link`, { token: t.room.tokens.team2 });
    expect(info.body).toMatchObject({ status: 'abandoned' });
  });

  it('staffed: staff abandon directly; captains cannot ask', async () => {
    const t = await setupTeams({ mode: 'staffed', startMode: 'auto' });
    const staff = t.staff!;
    await readyBoth(t);
    await staff.ok({ type: 'pause' }, { rev: null });
    expect(await t.a.cmd({ type: 'requestAbandon' }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
    expect(await t.a.cmd({ type: 'abandon' }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
    await staff.ok({ type: 'abandon' }, { rev: null });
    await syncAll(t.all, staff.view.revision);
    expect(t.a.view.status).toBe('abandoned');
    expect(t.a.view.paused).toBe(false);
    expect(t.a.view.history.at(-1)).toMatchObject({ type: 'abandoned', requestedBy: null, approvedBy: null, byStaff: true });
    for (const cmd of [{ type: 'abandon' }, { type: 'restart' }, { type: 'resume' }, { type: 'regenerateInvite', which: 'team1' }] as const) {
      expect(await staff.cmd(cmd, { rev: null })).toMatchObject({ ok: false, error: 'wrong_status' });
    }
    expect(await staff.cmd({ type: 'confirmFinalize' })).toMatchObject({ ok: false, error: 'wrong_status' });
  });

  it('a complete draft can still be abandoned instead of finalized', async () => {
    const t = await setupTeams();
    await readyBoth(t);
    await playOut(t);
    await t.a.ok({ type: 'confirmFinalize' });
    await t.a.ok({ type: 'requestAbandon' }, { rev: null });
    await syncAll(t.all, t.a.view.revision);
    await t.b.ok({ type: 'respondAbandon', accept: true }, { rev: null });
    await syncAll(t.all, t.b.view.revision);
    expect(t.a.view.status).toBe('abandoned');
    expect(t.a.view.resultId).toBeNull();
    expect(t.a.view.finalize.confirmed).toEqual({ team1: false, team2: false, staff: false });
  });
});

describe('team member limit', () => {
  const joinRes = (roomId: string, token: string, name: string) => req(`/api/rooms/${roomId}/join`, { method: 'POST', json: { token, name } });

  it('one member per team: joining makes the member captain; the team is then full', async () => {
    const room = await createRoom({ mode: 'staffed', startMode: 'auto', maxTeamMembers: 1 });
    const staff = await enter(room.roomId, room.tokens.manage, 'Staff');
    const a = await enter(room.roomId, room.tokens.team1!, 'A1');
    expect(a.view.me).toMatchObject({ team: 'team1', isCaptain: true });
    expect(a.view.history.at(-1)).toMatchObject({ type: 'captain', team: 'team1', participantName: 'A1', via: 'auto' });
    expect(await joinRes(room.roomId, room.tokens.team1!, 'A2')).toMatchObject({ status: 409, body: { error: 'team_full' } });

    const b = await enter(room.roomId, room.tokens.team2!, 'B1');
    expect(b.view.me.isCaptain).toBe(true);
    // No claim needed: both captains ready up and the draft starts.
    await a.ok({ type: 'setReady', ready: true }, { rev: null });
    await b.ok({ type: 'setReady', ready: true }, { rev: null });
    await syncAll([a, b, staff], b.view.revision);
    expect(a.view.status).toBe('drafting');

    // Removing the only member frees the seat; whoever joins next is captain at once, mid-draft too.
    await staff.ok({ type: 'removeParticipant', participantId: a.view.me.participantId }, { rev: null });
    const a2 = await enter(room.roomId, room.tokens.team1!, 'A2');
    expect(a2.view.me.isCaptain).toBe(true);
    expect(a2.view.teams[0].captainId).toBe(a2.view.me.participantId);
    await a2.ok({ type: 'act', action: { kind: 'select', killer: a2.view.draft!.available[0]! } });
  });

  it('open room: a full team cannot be chosen; a limit above one assigns no captain', async () => {
    const room = await createRoom({ joinMode: 'open', maxTeamMembers: 2 });
    const xs = await Promise.all(['X', 'Y', 'Z'].map((n) => enter(room.roomId, room.tokens.open!, n)));
    await xs[0]!.ok({ type: 'chooseTeam', team: 'team1' }, { rev: null });
    await xs[1]!.ok({ type: 'chooseTeam', team: 'team1' }, { rev: null });
    expect(await xs[2]!.cmd({ type: 'chooseTeam', team: 'team1' }, { rev: null })).toMatchObject({ ok: false, error: 'team_full' });
    await xs[2]!.ok({ type: 'chooseTeam', team: 'team2' }, { rev: null });
    expect(xs[2]!.view.teams.map((t) => t.captainId)).toEqual([null, null]);
  });

  it('open room with one member per team: choosing a team makes the member captain', async () => {
    const room = await createRoom({ joinMode: 'open', maxTeamMembers: 1 });
    const x = await enter(room.roomId, room.tokens.open!, 'X');
    const y = await enter(room.roomId, room.tokens.open!, 'Y');
    await x.ok({ type: 'chooseTeam', team: 'team2' }, { rev: null });
    expect(x.view.me.isCaptain).toBe(true);
    expect(await y.cmd({ type: 'chooseTeam', team: 'team2' }, { rev: null })).toMatchObject({ ok: false, error: 'team_full' });
  });

  it('lowering the limit keeps members and makes a lone member captain', async () => {
    const room = await createRoom();
    const org = await enter(room.roomId, room.tokens.manage, 'Org');
    await join(room.roomId, room.tokens.team1!, 'A1');
    await join(room.roomId, room.tokens.team1!, 'A2');
    const b = await enter(room.roomId, room.tokens.team2!, 'B1');
    expect(b.view.teams.map((t) => t.captainId)).toEqual([null, null]);

    await org.ok({ type: 'updateRoom', config: { ...org.view.config, maxTeamMembers: 1 } }, { rev: null });
    await syncAll([org, b], org.view.revision);
    expect(b.view.me.isCaptain).toBe(true);
    expect(b.view.teams[0].captainId).toBeNull(); // two members: nobody is chosen for them
    expect(b.view.participants.filter((p) => p.team === 'team1')).toHaveLength(2);
    expect(await joinRes(room.roomId, room.tokens.team1!, 'A3')).toMatchObject({ status: 409, body: { error: 'team_full' } });

    await org.ok({ type: 'updateRoom', config: { ...org.view.config, maxTeamMembers: null } }, { rev: null });
    await join(room.roomId, room.tokens.team1!, 'A3');
  });

  it('takeover: a newcomer replaces a one-member team\'s member once they are away past the reconnect time', async () => {
    const room = await createRoom({ mode: 'staffed', maxTeamMembers: 1, captainGraceSec: 15 });
    const staff = await enter(room.roomId, room.tokens.manage, 'Staff');
    const a = await enter(room.roomId, room.tokens.team1!, 'A1');
    const b = await enter(room.roomId, room.tokens.team2!, 'B1');
    await a.ok({ type: 'setReady', ready: true }, { rev: null });
    await b.ok({ type: 'setReady', ready: true }, { rev: null });
    await syncAll([a, b, staff], b.view.revision);
    expect(a.view.status).toBe('drafting');

    // Connected: simply full.
    expect(await joinRes(room.roomId, room.tokens.team1!, 'A2')).toMatchObject({ status: 409, body: { error: 'team_full' } });
    a.close();
    await staff.waitState((v) => v.teams[0].captainDisconnectedAt !== null);
    // Away, but may still return.
    expect(await joinRes(room.roomId, room.tokens.team1!, 'A2')).toMatchObject({ status: 409, body: { error: 'grace_not_elapsed' } });

    await advanceClock(room.roomId, 16_000);
    const a2 = await enter(room.roomId, room.tokens.team1!, 'A2');
    expect(a2.view.me.isCaptain).toBe(true);
    expect(a2.view.participants.filter((p) => p.team === 'team1').map((p) => p.name)).toEqual(['A2']);
    expect(a2.view.history.at(-1)).toMatchObject({ type: 'captain', team: 'team1', participantName: 'A2', via: 'takeover' });
    expect(a2.view.timer.pausedReason).toBeNull();
    await a2.ok({ type: 'act', action: { kind: 'select', killer: a2.view.draft!.available[0]! } });

    // The replaced member's session no longer works.
    const ws = await openSocket(room.roomId);
    const back = new Client(ws, 'A1-back', a.session, a.participantId);
    back.send({ type: 'auth', session: a.session });
    expect((await back.closed).code).toBe(4003);
  });

  it('takeover: a member who joined but never connected counts as away from the join after them', async () => {
    const room = await createRoom({ maxTeamMembers: 1, captainGraceSec: 15 });
    await join(room.roomId, room.tokens.team1!, 'Ghost');
    expect(await joinRes(room.roomId, room.tokens.team1!, 'A2')).toMatchObject({ status: 409, body: { error: 'grace_not_elapsed' } });
    await advanceClock(room.roomId, 16_000);
    const a2 = await enter(room.roomId, room.tokens.team1!, 'A2');
    expect(a2.view.me.isCaptain).toBe(true);
  });

  it('takeover in an open room: choosing the full team replaces its away member', async () => {
    const room = await createRoom({ joinMode: 'open', maxTeamMembers: 1, captainGraceSec: 15 });
    const x = await enter(room.roomId, room.tokens.open!, 'X');
    const y = await enter(room.roomId, room.tokens.open!, 'Y');
    await x.ok({ type: 'chooseTeam', team: 'team1' }, { rev: null });
    await x.ok({ type: 'setReady', ready: true }, { rev: null });
    expect(await y.cmd({ type: 'chooseTeam', team: 'team1' }, { rev: null })).toMatchObject({ ok: false, error: 'team_full' });
    x.close();
    await y.waitState((v) => v.teams[0].claimableAt !== null);
    expect(await y.cmd({ type: 'chooseTeam', team: 'team1' }, { rev: null })).toMatchObject({ ok: false, error: 'grace_not_elapsed' });
    await advanceClock(room.roomId, 16_000);
    await y.ok({ type: 'chooseTeam', team: 'team1' }, { rev: null });
    expect(y.view.me).toMatchObject({ team: 'team1', isCaptain: true });
    expect(y.view.teams[0].ready).toBe(false); // the new captain readies up themselves
    expect(y.view.participants.some((p) => p.name === 'X')).toBe(false);
  });

  it('refuses a limit outside 1..16', async () => {
    for (const maxTeamMembers of [0, 17]) {
      const r = await req('/api/rooms', { method: 'POST', json: { config: { ...config(), maxTeamMembers }, ruleset: simpleRuleset, turnstileToken: 'ok' } });
      expect(r.status).toBe(400);
    }
  });
});
