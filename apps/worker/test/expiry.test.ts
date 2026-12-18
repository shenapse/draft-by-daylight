import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { afterEach, describe, expect, it } from 'vitest';
import { purgeExpired } from '../src/db';
import type { DraftRoom } from '../src/draftRoom';
import { clock } from '../src/index';
import { advanceClock, createRoom, dump, playOut, readyBoth, req, setupTeams, stub, syncAll } from './helpers';

const H = 3600_000;
const indexRow = (id: string) => env.DB.prepare('SELECT * FROM rooms WHERE id = ?').bind(id).first<any>();
/** The index row is written after the ack; poll briefly. */
async function indexStatus(id: string, want: string) {
  for (let i = 0; i < 50; i++) {
    const row = await indexRow(id);
    if (row?.status === want) return row;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`index status never became ${want}`);
}

afterEach(() => {
  clock.now = () => Date.now();
});

async function finalized() {
  const t = await setupTeams();
  await readyBoth(t);
  await playOut(t);
  await t.a.ok({ type: 'confirmFinalize' });
  await syncAll(t.all, t.a.view.revision);
  await t.b.ok({ type: 'confirmFinalize' });
  return t;
}

describe('expiry', () => {
  it('an unstarted room expires 24 h after creation (lazily on access, or by alarm)', async () => {
    const lazy = await createRoom();
    await advanceClock(lazy.roomId, 24 * H);
    expect(await req(`/api/rooms/${lazy.roomId}/link`, { token: lazy.tokens.manage })).toMatchObject({ status: 410, body: { error: 'expired' } });
    expect(await req(`/api/rooms/${lazy.roomId}/link`, { token: lazy.tokens.manage })).toMatchObject({ status: 404, body: { error: 'not_found' } });
    expect(await indexRow(lazy.roomId)).toBeNull();

    const room = await createRoom();
    await advanceClock(room.roomId, 24 * H - 1000);
    await runDurableObjectAlarm(stub(room.roomId)); // early: nothing happens
    expect((await dump(room.roomId)).room).not.toBeNull();
    await advanceClock(room.roomId, 1000);
    await runDurableObjectAlarm(stub(room.roomId));
    expect((await dump(room.roomId)).room).toBeNull();
    expect(await indexRow(room.roomId)).toBeNull();
    expect((await req(`/api/rooms/${room.roomId}/join`, { method: 'POST', json: { token: room.tokens.team1, name: 'x' } })).status).toBe(404);
  });

  it('an in-progress room lives 24 h since the last saved command; sockets are closed on expiry', async () => {
    const t = await setupTeams();
    await readyBoth(t);
    await indexStatus(t.room.roomId, 'drafting');
    await advanceClock(t.room.roomId, 23 * H);
    await t.a.ok({ type: 'act', action: { kind: 'select', killer: 'the-nurse' } });
    await advanceClock(t.room.roomId, 23 * H);
    await runDurableObjectAlarm(stub(t.room.roomId));
    expect((await dump(t.room.roomId)).room).not.toBeNull();
    // The index row followed the activity (within its slack).
    const row = await indexRow(t.room.roomId);
    expect(row.expires_at).toBeGreaterThan(Date.now() + 40 * H);
    expect(row.status).toBe('drafting');
    await advanceClock(t.room.roomId, 1 * H);
    await runDurableObjectAlarm(stub(t.room.roomId));
    expect((await t.a.closed).code).toBe(4004);
    expect((await dump(t.room.roomId)).room).toBeNull();
    expect(await indexRow(t.room.roomId)).toBeNull();
  });

  it('a finalized room lives 7 days; its result outlives it for 30 days', async () => {
    const t = await finalized();
    const resultId = t.b.view.resultId!;
    await indexStatus(t.room.roomId, 'finalized');
    await advanceClock(t.room.roomId, 7 * 24 * H - 1000);
    await runDurableObjectAlarm(stub(t.room.roomId));
    expect((await dump(t.room.roomId)).room).not.toBeNull();
    await advanceClock(t.room.roomId, 1000);
    await runDurableObjectAlarm(stub(t.room.roomId));
    expect((await dump(t.room.roomId)).room).toBeNull();

    expect((await req(`/api/results/${resultId}`)).status).toBe(200);
    clock.now = () => Date.now() + 30 * 24 * H;
    expect(await req(`/api/results/${resultId}`)).toMatchObject({ status: 410, body: { error: 'expired' } });
    // The hourly purge removes it.
    const n = await purgeExpired(env.DB, Date.now() + 30 * 24 * H);
    expect(n.results).toBeGreaterThanOrEqual(1);
    expect((await req(`/api/results/${resultId}`)).status).toBe(404);
  });

  it('an abandoned room lives 1 h from abandonment and leaves no result', async () => {
    const t = await setupTeams();
    await readyBoth(t);
    await t.a.ok({ type: 'requestAbandon' }, { rev: null });
    await syncAll(t.all, t.a.view.revision);
    await t.b.ok({ type: 'respondAbandon', accept: true }, { rev: null });
    await indexStatus(t.room.roomId, 'abandoned');
    const row = await indexRow(t.room.roomId);
    expect(row.expires_at).toBeLessThanOrEqual(Date.now() + 1 * H);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM results WHERE room_id = ?').bind(t.room.roomId).first<{ n: number }>()).toEqual({ n: 0 });
    await advanceClock(t.room.roomId, 1 * H - 1000);
    await runDurableObjectAlarm(stub(t.room.roomId));
    expect((await dump(t.room.roomId)).room).not.toBeNull();
    await advanceClock(t.room.roomId, 1000);
    await runDurableObjectAlarm(stub(t.room.roomId));
    expect((await t.a.closed).code).toBe(4004);
    expect((await dump(t.room.roomId)).room).toBeNull();
    expect(await indexRow(t.room.roomId)).toBeNull();
  });

  it('a failed result write is retried by the alarm until it succeeds', async () => {
    const t = await setupTeams();
    await readyBoth(t);
    await playOut(t);
    await runInDurableObject(stub(t.room.roomId), (inst: DraftRoom) => {
      inst.failResultWrites = 2;
    });
    await t.a.ok({ type: 'confirmFinalize' });
    await syncAll(t.all, t.a.view.revision);
    await t.b.ok({ type: 'confirmFinalize' });
    const resultId = t.b.view.resultId!;
    expect(t.b.view.status).toBe('finalized');
    expect((await req(`/api/results/${resultId}`)).status).toBe(404);
    expect((await dump(t.room.roomId)).room!.result).toMatchObject({ pending: true, attempts: 1 });
    await advanceClock(t.room.roomId, 31_000);
    await runDurableObjectAlarm(stub(t.room.roomId));
    expect((await dump(t.room.roomId)).room!.result).toMatchObject({ pending: true, attempts: 2 });
    await advanceClock(t.room.roomId, 61_000);
    await runDurableObjectAlarm(stub(t.room.roomId));
    expect((await dump(t.room.roomId)).room!.result.pending).toBe(false);
    const r = await req(`/api/results/${resultId}`);
    expect(r.status).toBe(200);
    expect(r.body.resultId).toBe(resultId);
  });

  it('the purge removes stale index rows and lapsed creator blocks, not live rows', async () => {
    const room = await createRoom();
    await env.DB.prepare('INSERT INTO rooms (id, created_at, updated_at, status, expires_at) VALUES (?, 0, 0, ?, ?)').bind('stale-room', 'lobby', 1).run();
    await env.DB.prepare('INSERT INTO creator_blocks (ip_hash, until) VALUES (?, ?)').bind('lapsed', 1).run();
    await purgeExpired(env.DB, Date.now());
    expect(await indexRow('stale-room')).toBeNull();
    expect(await env.DB.prepare('SELECT * FROM creator_blocks WHERE ip_hash = ?').bind('lapsed').first()).toBeNull();
    expect(await indexRow(room.roomId)).not.toBeNull();
  });
});
