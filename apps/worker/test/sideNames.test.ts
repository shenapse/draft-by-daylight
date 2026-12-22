// Where the sides' names come from (fixed, captain, player), and seating through a player room's link.
import { describe, expect, it } from 'vitest';
import { BUILT_IN_TEMPLATES, instantiateTemplate, type LinkInfo, type ResultDoc, type RoomConfig } from '@pb/core';
import { Client, advanceClock, connect, createRoom, enter, openSocket, playOut, readyBoth, req, setupTeams, simpleRuleset, syncAll, type Room, type Teams } from './helpers';

const PLAYER_ROOM: Partial<RoomConfig> = { sideNames: 'player', teamNames: ['', ''], joinMode: 'open', maxTeamMembers: 1, captainGraceSec: 15 };

const joinRes = (room: Room, token: string, name: string) => req(`/api/rooms/${room.roomId}/join`, { method: 'POST', json: { token, name } });
const linkNames = async (room: Room, token: string) => {
  const { teamNames, sideNames } = (await req<LinkInfo>(`/api/rooms/${room.roomId}/link`, { token })).body;
  return { teamNames, sideNames };
};
const viewNames = (c: Client) => c.view.teams.map((t) => t.name);

async function finalizedResult(t: Teams): Promise<ResultDoc> {
  await readyBoth(t);
  await playOut(t);
  await t.a.ok({ type: 'confirmFinalize' });
  await syncAll(t.all, t.a.view.revision);
  await t.b.ok({ type: 'confirmFinalize' });
  const r = await req<ResultDoc>(`/api/results/${t.b.view.resultId}`);
  expect(r.status).toBe(200);
  return r.body;
}

describe('player rooms: the shared link seats the newcomer', () => {
  it('first and second player get a side, a third is refused, and nobody joins after the start', async () => {
    const room = await createRoom(PLAYER_ROOM);
    const open = room.tokens.open!;
    expect(await linkNames(room, open)).toEqual({ teamNames: ['', ''], sideNames: 'player' });

    const a = await enter(room.roomId, open, 'Alice');
    expect(a.view.me).toMatchObject({ team: 'team1', isCaptain: true });
    expect(a.view.history.at(-1)).toMatchObject({ type: 'captain', team: 'team1', participantName: 'Alice', via: 'auto' });
    expect(viewNames(a)).toEqual(['Alice', '']);
    expect(a.view.config.teamNames).toEqual(['', '']);

    const b = await enter(room.roomId, open, 'Bob');
    expect(b.view.me).toMatchObject({ team: 'team2', isCaptain: true });
    await a.waitState((v) => v.teams[1].name === 'Bob');
    expect(viewNames(a)).toEqual(['Alice', 'Bob']);
    expect((await linkNames(room, open)).teamNames).toEqual(['Alice', 'Bob']);
    expect(await joinRes(room, open, 'Carol')).toMatchObject({ status: 409, body: { error: 'team_full' } });

    await readyBoth({ room, a, b, all: [a, b] });
    expect(a.view.status).toBe('drafting');
    expect(await joinRes(room, open, 'Carol')).toMatchObject({ status: 409, body: { error: 'wrong_status' } });
    // Not even in the place of a player who is away: the opponent holds the same link.
    b.close();
    await a.waitState((v) => v.teams[1].captainDisconnectedAt !== null);
    await advanceClock(room.roomId, 16_000);
    expect(await joinRes(room, open, 'Carol')).toMatchObject({ status: 409, body: { error: 'wrong_status' } });
    // The player themselves still gets back in.
    const back = await connect(room.roomId, b.session, 'Bob', b.participantId);
    expect(back.view.me).toMatchObject({ team: 'team2', isCaptain: true });
  });

  it('in the lobby a newcomer replaces whichever player is away past the reconnect time', async () => {
    const room = await createRoom(PLAYER_ROOM);
    const open = room.tokens.open!;
    const a = await enter(room.roomId, open, 'Alice');
    const b = await enter(room.roomId, open, 'Bob');
    await a.ok({ type: 'setReady', ready: true }, { rev: null });
    b.close();
    await a.waitState((v) => v.teams[1].captainDisconnectedAt !== null);
    // Side 1 is simply full, side 2 may open: the newcomer is told to wait.
    expect(await joinRes(room, open, 'Carol')).toMatchObject({ status: 409, body: { error: 'grace_not_elapsed' } });

    await advanceClock(room.roomId, 16_000);
    const c = await enter(room.roomId, open, 'Carol');
    expect(c.view.me).toMatchObject({ team: 'team2', isCaptain: true });
    expect(c.view.history.at(-1)).toMatchObject({ type: 'captain', team: 'team2', participantName: 'Carol', via: 'takeover' });
    expect(viewNames(c)).toEqual(['Alice', 'Carol']);
    expect(c.view.teams.map((t) => t.ready)).toEqual([true, false]);

    // The replaced player's session no longer works.
    const back = new Client(await openSocket(room.roomId), 'Bob-back', b.session, b.participantId);
    back.send({ type: 'auth', session: b.session });
    expect((await back.closed).code).toBe(4003);
  });

  it('a room with one link per team keeps seating by link, after the start too', async () => {
    const room = await createRoom({ ...PLAYER_ROOM, joinMode: 'perTeam' });
    const b = await enter(room.roomId, room.tokens.team2!, 'Bob');
    expect(viewNames(b)).toEqual(['', 'Bob']);
    expect(await joinRes(room, room.tokens.team2!, 'Carol')).toMatchObject({ status: 409, body: { error: 'team_full' } });
    const a = await enter(room.roomId, room.tokens.team1!, 'Alice');
    await readyBoth({ room, a, b, all: [a, b] });
    b.close();
    await a.waitState((v) => v.teams[1].captainDisconnectedAt !== null);
    await advanceClock(room.roomId, 16_000);
    const c = await enter(room.roomId, room.tokens.team2!, 'Carol');
    expect(viewNames(c)).toEqual(['Alice', 'Carol']);
  });

  it('a removed player leaves their side unnamed', async () => {
    const room = await createRoom({ ...PLAYER_ROOM, mode: 'staffed' });
    const staff = await enter(room.roomId, room.tokens.manage, 'Staff');
    const a = await enter(room.roomId, room.tokens.open!, 'Alice');
    await staff.ok({ type: 'removeParticipant', participantId: a.participantId }, { rev: null });
    await staff.waitState((v) => v.teams[0].captainId === null);
    expect(viewNames(staff)).toEqual(['', '']);
    expect((await enter(room.roomId, room.tokens.open!, 'Bob')).view.me.team).toBe('team1');
  });
});

describe('names in the shared result', () => {
  it('player: the players are the sides, and no other participant is named', async () => {
    const { config, ruleset } = instantiateTemplate(BUILT_IN_TEMPLATES[0]!.template, '2026-12-19');
    const room = await createRoom(config, ruleset);
    const org = await enter(room.roomId, room.tokens.manage, 'Olga');
    const a = await enter(room.roomId, room.tokens.open!, 'Alice');
    const b = await enter(room.roomId, room.tokens.open!, 'Bob');
    const result = await finalizedResult({ room, a, b, all: [a, b, org] });
    expect(result).toMatchObject({ roomTitle: '1v1 Draft · 2026-12-19', teamNames: ['Alice', 'Bob'], sideNames: 'player' });
    expect(result.sets).toHaveLength(3);
    expect(JSON.stringify(result)).not.toContain('Olga');
    expect(JSON.stringify({ ...result, teamNames: null })).not.toMatch(/Alice|Bob/);
  });

  it('fixed and captain: never a participant name, also while a side is unnamed', async () => {
    const fixed = await finalizedResult(await setupTeams());
    expect(fixed).toMatchObject({ teamNames: ['Alpha', 'Bravo'], sideNames: 'fixed' });

    const t = await setupTeams({ sideNames: 'captain', teamNames: ['', ''] });
    expect(await linkNames(t.room, t.room.tokens.team2!)).toEqual({ teamNames: ['', ''], sideNames: 'captain' });
    expect(viewNames(t.a)).toEqual(['', '']);
    await t.b.ok({ type: 'setTeamName', name: 'Crows' }, { rev: null });
    const captain = await finalizedResult(t);
    expect(captain).toMatchObject({ teamNames: ['', 'Crows'], sideNames: 'captain' });

    for (const r of [fixed, captain]) expect(JSON.stringify(r)).not.toMatch(/"(A1|B1)"/);
  });
});

describe('setTeamName', () => {
  it('a captain names their own team in the lobby, and everyone stays ready', async () => {
    const t = await setupTeams({ sideNames: 'captain', teamNames: ['', ''] });
    const org = await enter(t.room.roomId, t.room.tokens.manage, 'Org');
    const a2 = await enter(t.room.roomId, t.room.tokens.team1!, 'A2');
    t.all.push(org, a2);
    await t.a.ok({ type: 'setReady', ready: true }, { rev: null });

    await t.a.ok({ type: 'setTeamName', name: '  Ravens ' }, { rev: null });
    await syncAll(t.all, t.a.view.revision);
    expect(viewNames(t.b)).toEqual(['Ravens', '']);
    expect(t.b.view.config.teamNames).toEqual(['Ravens', '']);
    expect(t.b.view.teams.map((x) => x.ready)).toEqual([true, false]);
    expect((await linkNames(t.room, t.room.tokens.team1!)).teamNames).toEqual(['Ravens', '']);

    // The same name again changes nothing.
    const rev = t.a.view.revision;
    await t.a.ok({ type: 'setTeamName', name: 'Ravens' }, { rev: null });
    expect((await connect(t.room.roomId, org.session, 'Org')).view.revision).toBe(rev);

    expect(await a2.cmd({ type: 'setTeamName', name: 'X' }, { rev: null })).toMatchObject({ ok: false, error: 'not_captain' });
    expect(await org.cmd({ type: 'setTeamName', name: 'X' }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
    expect(await t.a.cmd({ type: 'setTeamName', name: '   ' }, { rev: null })).toMatchObject({ ok: false, error: 'bad_request' });

    await t.b.ok({ type: 'setReady', ready: true }, { rev: null });
    expect(await t.a.cmd({ type: 'setTeamName', name: 'Late' }, { rev: null })).toMatchObject({ ok: false, error: 'wrong_status' });
  });

  it('is refused where names are fixed or come from the players', async () => {
    const fixed = await setupTeams();
    expect(await fixed.a.cmd({ type: 'setTeamName', name: 'X' }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
    const room = await createRoom(PLAYER_ROOM, simpleRuleset);
    const a = await enter(room.roomId, room.tokens.open!, 'Alice');
    expect(await a.cmd({ type: 'setTeamName', name: 'X' }, { rev: null })).toMatchObject({ ok: false, error: 'forbidden' });
  });
});
