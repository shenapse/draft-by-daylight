import { env } from 'cloudflare:test';
import { afterEach, describe, expect, it } from 'vitest';
import type { CreateSavedResponse, KillerPool, SavedDoc } from '@pb/core';
import { hmacHex } from '../src/auth';
import { purgeExpired } from '../src/db';
import { authFailBlocklist, clock } from '../src/index';
import { config, createRoom, req, simpleRuleset } from './helpers';

const D = 24 * 3600_000;
const pool: KillerPool = { kind: 'killerPool', schemaVersion: 1, name: 'Tier list', killers: ['the-nurse', 'the-blight'] };
const tokenOf = (link: string) => link.split('#t=')[1]!;

async function save(content: unknown, ip = '198.51.100.7') {
  return req<CreateSavedResponse>('/api/saved', { method: 'POST', json: { content, turnstileToken: 'ok' }, ip });
}

afterEach(() => {
  clock.now = () => Date.now();
  authFailBlocklist.clear();
});

describe('server-saved configurations', () => {
  it('creates a ruleset with a management link and a read-only copy link', async () => {
    const r = await save({ kind: 'ruleset', ruleset: { ...simpleRuleset, name: '  Weekly cup  ' }, editor: { seq: 'custom', simple: { bansPerTeam: 3, setCount: 2, order: 'alternating' } } });
    expect(r.status).toBe(201);
    const { id, links, expiresAt } = r.body;
    expect(links.manage).toMatch(new RegExp(`^https://pb\\.test/saved/${id}#t=[0-9a-f]{64}$`));
    expect(links.copy).toMatch(new RegExp(`^https://pb\\.test/saved/${id}#t=[0-9a-f]{64}$`));
    expect(links.manage).not.toBe(links.copy);
    expect(expiresAt - Date.now()).toBeGreaterThan(6 * D);
    expect(expiresAt - Date.now()).toBeLessThanOrEqual(7 * D);

    const row = await env.DB.prepare('SELECT * FROM saved_configs WHERE id = ?').bind(id).first<any>();
    expect(row).toMatchObject({ kind: 'ruleset', name: 'Weekly cup', creator_ip_hash: await hmacHex('test-ip-hash-salt', '198.51.100.7') });
    // The management secret is stored only as a hash.
    expect(JSON.stringify(row)).not.toContain(tokenOf(links.manage));

    const m = await req<SavedDoc>(`/api/saved/${id}`, { token: tokenOf(links.manage) });
    expect(m.status).toBe(200);
    expect(m.body).toMatchObject({ id, access: 'manage', content: { kind: 'ruleset', ruleset: { name: 'Weekly cup' }, editor: { seq: 'custom' } } });
    expect(m.body.links).toEqual(links);

    const cp = await req<SavedDoc>(`/api/saved/${id}`, { token: tokenOf(links.copy) });
    expect(cp.body).toMatchObject({ access: 'copy', links: null, content: { kind: 'ruleset' } });
    expect(JSON.stringify(cp.body)).not.toContain(tokenOf(links.manage));
  });

  it('only the management link can update, replace the copy link or delete', async () => {
    const { body } = await save({ kind: 'pool', pool });
    const manage = tokenOf(body.links.manage);
    const copy = tokenOf(body.links.copy);
    const url = `/api/saved/${body.id}`;
    const next = { content: { kind: 'pool', pool: { ...pool, name: 'Renamed', killers: ['the-oni'] } } };

    expect((await req(url, { method: 'PUT', json: next, token: copy })).status).toBe(403);
    expect((await req(url, { method: 'DELETE', token: copy })).status).toBe(403);
    expect((await req(`${url}/copy-link`, { method: 'POST', token: copy })).status).toBe(403);

    // The kind cannot change.
    expect((await req(url, { method: 'PUT', json: { content: { kind: 'ruleset', ruleset: simpleRuleset } }, token: manage })).status).toBe(400);
    const up = await req<SavedDoc>(url, { method: 'PUT', json: next, token: manage });
    expect(up.status).toBe(200);
    expect(up.body.content).toEqual(next.content);
    expect((await req<SavedDoc>(url, { token: copy })).body.content).toEqual(next.content);

    const re = await req<SavedDoc>(`${url}/copy-link`, { method: 'POST', token: manage });
    expect(re.status).toBe(200);
    expect(re.body.links!.copy).not.toBe(body.links.copy);
    expect((await req(url, { token: copy })).status).toBe(401);
    expect((await req(url, { token: tokenOf(re.body.links!.copy) })).status).toBe(200);

    expect((await req(url, { method: 'DELETE', token: manage })).status).toBe(200);
    expect((await req(url, { token: manage })).status).toBe(404);
  });

  it('refuses bad bodies, wrong secrets, failed Turnstile and blocked creators', async () => {
    expect((await save({ kind: 'nope' })).status).toBe(400);
    expect((await req('/api/saved', { method: 'POST', json: { content: { kind: 'pool', pool }, turnstileToken: 'fail' } })).body).toEqual({ error: 'turnstile_failed' });
    const big = await req('/api/saved', { method: 'POST', body: 'x'.repeat(70 * 1024), headers: { 'Content-Type': 'application/json' } });
    expect(big.status).toBe(413);

    const { body } = await save({ kind: 'pool', pool });
    expect((await req(`/api/saved/${body.id}`)).status).toBe(401);
    expect((await req(`/api/saved/${body.id}`, { token: 'f'.repeat(64) })).status).toBe(401);
    expect((await req(`/api/saved/${'A'.repeat(22)}`, { token: 'f'.repeat(64) })).status).toBe(404);
    expect((await req('/api/saved/short', { token: 'f'.repeat(64) })).status).toBe(404);

    const ipHash = await hmacHex('test-ip-hash-salt', '198.51.100.99');
    await env.DB.prepare('INSERT INTO creator_blocks (ip_hash, until, reason) VALUES (?, ?, ?)').bind(ipHash, Date.now() + D, 'spam').run();
    expect((await save({ kind: 'pool', pool }, '198.51.100.99')).body).toEqual({ error: 'creation_blocked' });
  });

  it('a saved ruleset may be unfinished; it is validated only when a room is created', async () => {
    const unfinished = { ...simpleRuleset, setCount: 3, sides: [{ type: 'picker' }, { type: 'picker' }, { type: 'picker' }] };
    const r = await save({ kind: 'ruleset', ruleset: unfinished });
    expect(r.status).toBe(201);
    const room = await req('/api/rooms', { method: 'POST', json: { config: config(), ruleset: unfinished, turnstileToken: 'ok' } });
    expect(room.body.error).toBe('invalid_ruleset');
  });

  it('lives 7 days since last use: opening it extends the lifetime, then the cron purges it', async () => {
    const t0 = Date.now();
    const { body } = await save({ kind: 'pool', pool });
    const copy = tokenOf(body.links.copy);
    const url = `/api/saved/${body.id}`;

    clock.now = () => t0 + 6 * D;
    const opened = await req<SavedDoc>(url, { token: copy });
    expect(opened.status).toBe(200);
    expect(opened.body.expiresAt).toBe(t0 + 13 * D);

    clock.now = () => t0 + 12 * D;
    expect((await req(url, { token: copy })).status).toBe(200);
    clock.now = () => t0 + 12 * D + 7 * D;
    expect((await req(url, { token: copy })).body).toEqual({ error: 'expired' });
    expect((await purgeExpired(env.DB, clock.now())).saved).toBeGreaterThanOrEqual(1);
    expect((await req(url, { token: copy })).status).toBe(404);
  });

  it('counts created rooms and saved configurations per day', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const before = (await env.DB.prepare('SELECT rooms, saved FROM usage_daily WHERE day = ?').bind(day).first<any>()) ?? { rooms: 0, saved: 0 };
    await createRoom();
    await save({ kind: 'pool', pool });
    const after = await env.DB.prepare('SELECT rooms, saved FROM usage_daily WHERE day = ?').bind(day).first<any>();
    expect(after).toEqual({ rooms: before.rooms + 1, saved: before.saved + 1 });
  });
});
