import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { communityCupGroup, type LinkInfo } from '@pb/core';
import { hmacHex } from '../src/auth';
import { config, createRoom, dump, join, req, simpleRuleset } from './helpers';

const create = (body: unknown, ip?: string) => req('/api/rooms', { method: 'POST', json: body, ip });

describe('HTTP API', () => {
  it('GET /api/config returns the Turnstile site key with no-store and no-referrer', async () => {
    const r = await req('/api/config');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ turnstileSiteKey: '1x00000000000000000000AA' });
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(r.headers.get('Referrer-Policy')).toBe('no-referrer');
  });

  it('creates a per-team room: links, D1 index row, roster snapshot', async () => {
    const r = await create({ config: config(), ruleset: communityCupGroup, turnstileToken: 'ok' }, '203.0.113.9');
    expect(r.status).toBe(201);
    const { roomId, links } = r.body;
    expect(roomId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    for (const k of ['manage', 'team1', 'team2'] as const) {
      expect(links[k]).toMatch(new RegExp(`^https://pb\\.test/r/${roomId}/join#t=[0-9a-f]{64}$`));
    }
    expect(links.open).toBeUndefined();
    expect(new Set([links.manage, links.team1, links.team2]).size).toBe(3);

    const row = await env.DB.prepare('SELECT * FROM rooms WHERE id = ?').bind(roomId).first<any>();
    expect(row).toMatchObject({ status: 'lobby', creator_ip_hash: await hmacHex('test-ip-hash-salt', '203.0.113.9') });
    expect(row.expires_at - row.created_at).toBe(24 * 3600_000);

    const d = await dump(roomId);
    expect(d.room!.roster.killers.map((k) => k.id).sort()).toEqual([...communityCupGroup.pool].sort());
    // Invitation secrets are stored, session secrets only as hashes.
    expect(d.invites).toHaveLength(3);
  });

  it('open rooms get one participant link; self-service forces auto start', async () => {
    const r = await create({ config: config({ joinMode: 'open', startMode: 'staff' }), ruleset: simpleRuleset, turnstileToken: 'ok' });
    expect(r.status).toBe(201);
    expect(Object.keys(r.body.links).sort()).toEqual(['manage', 'open']);
    expect((await dump(r.body.roomId)).room!.config.startMode).toBe('auto');
  });

  it('rejects bad bodies, invalid rulesets, failed Turnstile and blocked creators', async () => {
    expect((await create({ nope: 1 })).body).toEqual({ error: 'bad_request' });
    const big = await req('/api/rooms', { method: 'POST', body: 'x'.repeat(130 * 1024), headers: { 'Content-Type': 'application/json' } });
    expect(big.status).toBe(413);
    const notJson = await req('/api/rooms', { method: 'POST', body: '{', headers: { 'Content-Type': 'application/json' } });
    expect(notJson.status).toBe(400);

    const invalid = await create({ config: config(), ruleset: { ...simpleRuleset, setCount: 3, sides: [{ type: 'picker' }, { type: 'picker' }, { type: 'picker' }] }, turnstileToken: 'ok' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error).toBe('invalid_ruleset');
    expect(invalid.body.issues.length).toBeGreaterThan(0);
    const unknownKiller = await create({ config: config(), ruleset: { ...simpleRuleset, pool: [...simpleRuleset.pool.slice(1), 'the-nobody'] }, turnstileToken: 'ok' });
    expect(unknownKiller.body.error).toBe('invalid_ruleset');

    const ts = await create({ config: config(), ruleset: simpleRuleset, turnstileToken: 'fail' });
    expect(ts.status).toBe(403);
    expect(ts.body).toEqual({ error: 'turnstile_failed' });

    const ip = '198.51.100.77';
    await env.DB.prepare('INSERT INTO creator_blocks (ip_hash, until, reason) VALUES (?, ?, ?)')
      .bind(await hmacHex('test-ip-hash-salt', ip), Date.now() + 3600_000, 'spam')
      .run();
    const blocked = await create({ config: config(), ruleset: simpleRuleset, turnstileToken: 'ok' }, ip);
    expect(blocked.status).toBe(403);
    expect(blocked.body).toEqual({ error: 'creation_blocked' });
    // A lapsed block no longer applies.
    const ip2 = '198.51.100.78';
    await env.DB.prepare('INSERT INTO creator_blocks (ip_hash, until) VALUES (?, ?)')
      .bind(await hmacHex('test-ip-hash-salt', ip2), Date.now() - 1)
      .run();
    expect((await create({ config: config(), ruleset: simpleRuleset, turnstileToken: 'ok' }, ip2)).status).toBe(201);
  });

  it('GET link describes each token; bad tokens are 401, unknown rooms 404', async () => {
    const room = await createRoom({ mode: 'staffed', startMode: 'staff' });
    for (const kind of ['team1', 'team2', 'manage'] as const) {
      const r = await req<LinkInfo>(`/api/rooms/${room.roomId}/link`, { token: room.tokens[kind] });
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ kind, roomTitle: 'Test Cup', teamNames: ['Alpha', 'Bravo'], sideNames: 'fixed', mode: 'staffed', status: 'lobby' });
    }
    expect((await req(`/api/rooms/${room.roomId}/link`, { token: 'a'.repeat(64) })).status).toBe(401);
    expect((await req(`/api/rooms/${room.roomId}/link`)).status).toBe(401);
    const missing = await req(`/api/rooms/${'x'.repeat(22)}/link`, { token: room.tokens.manage });
    expect(missing).toMatchObject({ status: 404, body: { error: 'not_found' } });
    expect((await req('/api/rooms/short/link', { token: room.tokens.manage })).status).toBe(404);
  });

  it('join: roles per token kind, member and staff limits, bad tokens', async () => {
    const room = await createRoom({ mode: 'staffed', startMode: 'staff' });
    const j = await join(room.roomId, room.tokens.team1!, 'Alice');
    expect(j.participantId).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(j.session).toMatch(/^[0-9a-f]{64}$/);
    const d = await dump(room.roomId);
    const row = d.participants.find((p: any) => p.id === j.participantId) as any;
    expect(row).toMatchObject({ name: 'Alice', role: 'member', team: 'team1' });
    expect(row.session_hash).not.toBe(j.session);
    expect(JSON.stringify(d)).not.toContain(j.session);

    for (let i = 0; i < 4; i++) await join(room.roomId, room.tokens.manage, `S${i}`);
    const fifth = await req(`/api/rooms/${room.roomId}/join`, { method: 'POST', json: { token: room.tokens.manage, name: 'S5' } });
    expect(fifth.body).toEqual({ error: 'room_full' });
    for (let i = 1; i < 16; i++) await join(room.roomId, i % 2 ? room.tokens.team2! : room.tokens.team1!, `M${i}`);
    const seventeenth = await req(`/api/rooms/${room.roomId}/join`, { method: 'POST', json: { token: room.tokens.team1, name: 'M17' } });
    expect(seventeenth).toMatchObject({ status: 409, body: { error: 'room_full' } });

    const bad = await req(`/api/rooms/${room.roomId}/join`, { method: 'POST', json: { token: 'b'.repeat(64), name: 'X' } });
    expect(bad).toMatchObject({ status: 401, body: { error: 'unauthorized' } });
    const malformed = await req(`/api/rooms/${room.roomId}/join`, { method: 'POST', json: { token: 'nothex', name: 'X' } });
    expect(malformed.status).toBe(401);
    const noName = await req(`/api/rooms/${room.roomId}/join`, { method: 'POST', json: { token: room.tokens.team1, name: '' } });
    expect(noName).toMatchObject({ status: 400, body: { error: 'bad_request' } });
  });

  it('self-service manage link joins as organizer', async () => {
    const room = await createRoom();
    const j = await join(room.roomId, room.tokens.manage, 'Org');
    const d = await dump(room.roomId);
    expect(d.participants.find((p: any) => p.id === j.participantId)).toMatchObject({ role: 'organizer', team: null });
  });

  it('ws endpoint requires an upgrade; results 404 for unknown ids; unknown API paths 404', async () => {
    const room = await createRoom();
    expect((await req(`/api/rooms/${room.roomId}/ws`)).status).toBe(426);
    expect(await req(`/api/results/${'y'.repeat(22)}`)).toMatchObject({ status: 404, body: { error: 'not_found' } });
    expect((await req('/api/results/bad')).status).toBe(404);
    expect((await req('/api/nothing')).body).toEqual({ error: 'not_found' });
  });
});
