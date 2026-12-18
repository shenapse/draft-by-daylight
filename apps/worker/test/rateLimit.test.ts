import { runDurableObjectAlarm } from 'cloudflare:test';
import { describe, afterEach, expect, it } from 'vitest';
import { authFailBlocklist, rateLimiters } from '../src/index';
import type { Limiter } from '../src/rateLimit';
import { WS_MAX_MSGS_PER_SEC } from '../src/draftRoom';
import { Client, advanceClock, config, createRoom, enter, openSocket, req, simpleRuleset, stub } from './helpers';

/** Fixed-window fake of the Workers RateLimit binding: `limit` calls per key, then denied. */
function fakeLimiter(limit: number): Limiter & { calls: string[] } {
  const counts = new Map<string, number>();
  const calls: string[] = [];
  return {
    calls,
    async limit({ key }) {
      calls.push(key);
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return { success: n <= limit };
    },
  };
}

afterEach(() => {
  delete rateLimiters.create;
  delete rateLimiters.join;
  delete rateLimiters.authFail;
  authFailBlocklist.clear();
});

const body = { config: config(), ruleset: simpleRuleset, turnstileToken: 'ok' };

describe('rate limits', () => {
  it('room creation is limited per IP', async () => {
    rateLimiters.create = fakeLimiter(2);
    for (let i = 0; i < 2; i++) expect((await req('/api/rooms', { method: 'POST', json: body, ip: '192.0.2.1' })).status).toBe(201);
    const r = await req('/api/rooms', { method: 'POST', json: body, ip: '192.0.2.1' });
    expect(r).toMatchObject({ status: 429, body: { error: 'rate_limited' } });
    expect(r.headers.get('Retry-After')).toBe('60');
    expect((await req('/api/rooms', { method: 'POST', json: body, ip: '192.0.2.2' })).status).toBe(201);
  });

  it('joining is limited per IP', async () => {
    const room = await createRoom();
    rateLimiters.join = fakeLimiter(1);
    const j = (ip: string) => req(`/api/rooms/${room.roomId}/join`, { method: 'POST', json: { token: room.tokens.team1, name: 'x' }, ip });
    expect((await j('192.0.2.5')).status).toBe(200);
    expect((await j('192.0.2.5')).status).toBe(429);
    expect((await j('192.0.2.6')).status).toBe(200);
  });

  it('failed invitation auth is counted; past the limit failing requests get 429, valid ones still pass', async () => {
    const room = await createRoom();
    const lim = fakeLimiter(3);
    rateLimiters.authFail = lim;
    const bad = () => req(`/api/rooms/${room.roomId}/link`, { token: 'c'.repeat(64), ip: '192.0.2.9' });
    for (let i = 0; i < 3; i++) expect((await bad()).status).toBe(401);
    expect((await bad()).status).toBe(429);
    expect((await bad()).status).toBe(429); // blocklisted
    const good = await req(`/api/rooms/${room.roomId}/link`, { token: room.tokens.team1, ip: '192.0.2.9' });
    expect(good.status).toBe(200);
    expect(lim.calls.every((k) => k === '192.0.2.9')).toBe(true);
  });

  it('a socket that floods messages is closed with 4008', async () => {
    const room = await createRoom();
    const c = await enter(room.roomId, room.tokens.team1!, 'Flood');
    for (let i = 0; i < WS_MAX_MSGS_PER_SEC + 5; i++) c.send({ type: 'cmd', commandId: `flood-${i}-x`, cmd: { type: 'claimCaptain' } });
    expect((await c.closed).code).toBe(4008);
  });

  it('a socket that never authenticates is refused commands; a bad session is closed with 4001', async () => {
    const room = await createRoom();
    const s = new Client(await openSocket(room.roomId), 'anon', '', '');
    s.send({ type: 'cmd', commandId: 'anon-0001', cmd: { type: 'claimCaptain' } });
    expect((await s.closed).code).toBe(4001);
    const s2 = new Client(await openSocket(room.roomId), 'anon2', '', '');
    s2.send({ type: 'auth', session: 'd'.repeat(64) });
    expect((await s2.closed).code).toBe(4001);
  });

  it('a socket that does not authenticate within 10 s is closed by the alarm', async () => {
    const room = await createRoom();
    const s = new Client(await openSocket(room.roomId), 'idle', '', '');
    await advanceClock(room.roomId, 11_000);
    await runDurableObjectAlarm(stub(room.roomId));
    expect((await s.closed).code).toBe(4001);
  });
});
