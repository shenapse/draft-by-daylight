import { env } from 'cloudflare:test';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { hmacHex } from '../src/auth';
import { access, clearJwksCache, teamOrigin, verifyAccessJwt, type Jwk } from '../src/admin/access';
import { adminApp, roomIdFrom } from '../src/admin/app';
import { config, createRoom, dump, playOut, readyBoth, req, setupTeams, simpleRuleset, syncAll } from './helpers';

const TEAM = 'https://pbteam.cloudflareaccess.com';
const AUD = 'test-aud-tag';
const ADMIN = 'https://admin.pb.test';
const adminEnv = { ...env, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ADMIN_DEV_NO_ACCESS: undefined } as Env;

const enc = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let keys: CryptoKeyPair;
let jwk: Jwk;
let jwksFetches = 0;

async function sign(payload: Record<string, unknown>, kid = 'k1', key = keys.privateKey): Promise<string> {
  const head = enc({ alg: 'RS256', kid, typ: 'JWT' });
  const body = enc(payload);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

const now = () => Math.floor(Date.now() / 1000);
const goodClaims = () => ({ aud: [AUD], iss: TEAM, email: 'ops@example.com', exp: now() + 600, iat: now(), sub: 'u1' });

async function admin(path: string, init: RequestInit & { jwt?: string | null; form?: Record<string, string> } = {}) {
  const headers = new Headers(init.headers);
  const jwt = init.jwt === undefined ? await sign(goodClaims()) : init.jwt;
  if (jwt) headers.set('Cf-Access-Jwt-Assertion', jwt);
  let body = init.body;
  if (init.form) {
    body = new URLSearchParams(init.form).toString();
    headers.set('Content-Type', 'application/x-www-form-urlencoded');
    if (!headers.has('Origin')) headers.set('Origin', ADMIN);
  }
  const res = await adminApp.fetch(new Request(`${ADMIN}${path}`, { ...init, headers, body, redirect: 'manual' }), adminEnv);
  return { status: res.status, text: await res.text(), headers: res.headers };
}

beforeAll(async () => {
  keys = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const pub = (await crypto.subtle.exportKey('jwk', keys.publicKey)) as { n: string; e: string };
  jwk = { kid: 'k1', kty: 'RSA', alg: 'RS256', n: pub.n, e: pub.e };
  access.fetchJwks = async (domain) => {
    jwksFetches++;
    if (domain !== TEAM) throw new Error(`unexpected team ${domain}`);
    return [jwk];
  };
});

afterEach(() => clearJwksCache());

describe('Cloudflare Access verification', () => {
  it('accepts a valid token and refuses anything else', async () => {
    const t = Date.now();
    expect(await verifyAccessJwt(await sign(goodClaims()), TEAM, AUD, t)).toEqual({ email: 'ops@example.com' });
    expect(await verifyAccessJwt(await sign({ ...goodClaims(), aud: ['other'] }), TEAM, AUD, t)).toBeNull();
    expect(await verifyAccessJwt(await sign({ ...goodClaims(), iss: 'https://evil.cloudflareaccess.com' }), TEAM, AUD, t)).toBeNull();
    expect(await verifyAccessJwt(await sign({ ...goodClaims(), exp: now() - 3600 }), TEAM, AUD, t)).toBeNull();
    expect(await verifyAccessJwt(await sign({ ...goodClaims(), nbf: now() + 3600 }), TEAM, AUD, t)).toBeNull();
    expect(await verifyAccessJwt(await sign(goodClaims(), 'unknown-kid'), TEAM, AUD, t)).toBeNull();
    const other = (await crypto.subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    expect(await verifyAccessJwt(await sign(goodClaims(), 'k1', other.privateKey), TEAM, AUD, t)).toBeNull();
    const [h, p] = (await sign(goodClaims())).split('.');
    expect(await verifyAccessJwt(`${h}.${p}.`, TEAM, AUD, t)).toBeNull();
    expect(await verifyAccessJwt('not-a-jwt', TEAM, AUD, t)).toBeNull();
  });

  it('caches signing keys and refetches them for an unknown key id', async () => {
    jwksFetches = 0;
    for (let i = 0; i < 3; i++) await verifyAccessJwt(await sign(goodClaims()), TEAM, AUD, Date.now());
    expect(jwksFetches).toBe(1);
    await verifyAccessJwt(await sign(goodClaims(), 'rotated'), TEAM, AUD, Date.now());
    expect(jwksFetches).toBe(2);
  });

  it('normalizes the team domain', () => {
    expect(teamOrigin('pbteam')).toBe(TEAM);
    expect(teamOrigin('pbteam.cloudflareaccess.com')).toBe(TEAM);
    expect(teamOrigin(`${TEAM}/`)).toBe(TEAM);
  });

  it('the console refuses requests without a valid token, and fails closed when unconfigured', async () => {
    expect((await admin('/', { jwt: null })).status).toBe(403);
    expect((await admin('/', { jwt: await sign({ ...goodClaims(), aud: 'x' }) })).status).toBe(403);
    const ok = await admin('/');
    expect(ok.status).toBe(200);
    expect(ok.text).toContain('Signed in as ops@example.com');
    expect(ok.headers.get('Cache-Control')).toBe('no-store');
    expect(ok.headers.get('Content-Security-Policy')).toContain("default-src 'none'");

    const unconfigured = { ...adminEnv, ACCESS_AUD: '' } as Env;
    const r = await adminApp.fetch(new Request(`${ADMIN}/`, { headers: { 'Cf-Access-Jwt-Assertion': await sign(goodClaims()) } }), unconfigured);
    expect(r.status).toBe(403);
    // The local-development bypass works only on localhost.
    const bypass = { ...adminEnv, ADMIN_DEV_NO_ACCESS: '1' } as Env;
    expect((await adminApp.fetch(new Request(`${ADMIN}/`), bypass)).status).toBe(403);
    expect((await adminApp.fetch(new Request('http://localhost/'), bypass)).status).toBe(200);
  });

  it('refuses cross-site form posts', async () => {
    const r = await admin('/blocks', { method: 'POST', form: { ipHash: 'a'.repeat(64), days: '1' }, headers: { Origin: 'https://evil.test' } });
    expect(r.status).toBe(403);
    const r2 = await admin('/blocks', {
      method: 'POST',
      form: { ipHash: 'a'.repeat(64), days: '1' },
      headers: { Origin: 'https://evil.test', 'Sec-Fetch-Site': 'cross-site' },
    });
    expect(r2.status).toBe(403);
    // A browser's same-origin post is accepted even when a proxy changed the URL the Worker sees.
    const ok = await admin('/blocks', {
      method: 'POST',
      form: { ipHash: 'b'.repeat(64), days: '1' },
      headers: { Origin: 'http://localhost:5199', 'Sec-Fetch-Site': 'same-origin' },
    });
    expect(ok.status).toBe(303);
    expect(await env.DB.prepare('SELECT 1 FROM creator_blocks WHERE ip_hash = ?').bind('a'.repeat(64)).first()).toBeNull();
  });

  it('the main Worker serves the console only on localhost with the development flag', async () => {
    // Tests run on https://pb.test: the development mount does not exist there.
    expect((await req('/api/dev-admin')).status).toBe(404);
    expect((await req('/api/dev-admin/rooms')).status).toBe(404);
  });
});

describe('administrator console', () => {
  it('shows usage and the most active creators', async () => {
    await createRoom({}, undefined, '203.0.113.50');
    await createRoom({}, undefined, '203.0.113.50');
    const r = await admin('/');
    expect(r.status).toBe(200);
    expect(r.text).toContain('Live rooms');
    expect(r.text).toContain((await hmacHex('test-ip-hash-salt', '203.0.113.50')).slice(0, 12));
  });

  it('closing a room ends it for connected participants and keeps no state', async () => {
    const t = await setupTeams();
    const id = t.room.roomId;
    const page = await admin(`/rooms/${id}`);
    expect(page.text).toContain('Test Cup');
    expect(page.text).toContain('2 team members');
    // No secrets or participant names on the page.
    expect(page.text).not.toContain(t.room.tokens.manage);

    const r = await admin(`/rooms/${id}/close`, { method: 'POST', form: {} });
    expect(r.status).toBe(303);
    expect(r.headers.get('Location')).toMatch(/^\/rooms\?msg=/);
    expect(await t.a.closed).toMatchObject({ code: 4005 });
    expect(t.a.messages).toContainEqual({ type: 'error', error: 'closed' });
    expect((await dump(id)).room).toBeNull();
    expect(await env.DB.prepare('SELECT 1 FROM rooms WHERE id = ?').bind(id).first()).toBeNull();
    expect((await req(`/api/rooms/${id}/link`, { token: t.room.tokens.team1 })).status).toBe(404);
  });

  it('shows placeholders for sides without a name', async () => {
    const captains = await createRoom({ sideNames: 'captain', teamNames: ['', 'Crows'] });
    expect((await admin(`/rooms/${captains.roomId}`)).text).toContain('Team 1 vs Crows');
    const players = await createRoom({ sideNames: 'player', teamNames: ['', ''], joinMode: 'open', maxTeamMembers: 1 });
    expect((await admin(`/rooms/${players.roomId}`)).text).toContain('Player 1 vs Player 2');
  });

  it('closing keeps a shared result; deleting erases it', async () => {
    async function finalizedRoom() {
      const t = await setupTeams();
      await readyBoth(t);
      await playOut(t);
      await t.a.ok({ type: 'confirmFinalize' });
      await syncAll(t.all, t.a.view.revision);
      await t.b.ok({ type: 'confirmFinalize' });
      await syncAll(t.all, t.b.view.revision);
      return { t, resultId: t.a.view.resultId! };
    }
    const kept = await finalizedRoom();
    await admin(`/rooms/${kept.t.room.roomId}/close`, { method: 'POST', form: {} });
    expect((await req(`/api/results/${kept.resultId}`)).status).toBe(200);

    const gone = await finalizedRoom();
    const id = gone.t.room.roomId;
    expect((await req(`/api/results/${gone.resultId}`)).status).toBe(200);
    const unconfirmed = await admin(`/rooms/${id}/delete`, { method: 'POST', form: { confirm: 'delete' } });
    expect(unconfirmed.headers.get('Location')).toContain('error=');
    expect((await dump(id)).room).not.toBeNull();

    await admin(`/rooms/${id}/delete`, { method: 'POST', form: { confirm: 'DELETE' } });
    expect((await dump(id)).room).toBeNull();
    expect((await req(`/api/results/${gone.resultId}`)).status).toBe(404);
  });

  it('blocks and unblocks creators', async () => {
    const ip = '203.0.113.77';
    const hash = await hmacHex('test-ip-hash-salt', ip);
    await createRoom({}, undefined, ip);
    const r = await admin('/blocks', { method: 'POST', form: { ipHash: hash, days: '7', reason: 'spam <script>' } });
    expect(r.status).toBe(303);
    const list = await admin('/blocks');
    expect(list.text).toContain(hash.slice(0, 12));
    expect(list.text).toContain('spam &lt;script&gt;');
    expect((await req('/api/rooms', { method: 'POST', json: { config: {}, ruleset: {}, turnstileToken: 'ok' }, ip })).status).toBe(400);
    const blocked = await req('/api/rooms', { method: 'POST', json: { config: config(), ruleset: simpleRuleset, turnstileToken: 'ok' }, ip });
    expect(blocked.body).toEqual({ error: 'creation_blocked' });

    expect((await admin('/blocks', { method: 'POST', form: { ipHash: 'nope', days: '7' } })).headers.get('Location')).toContain('error=');
    expect((await admin('/blocks', { method: 'POST', form: { ipHash: hash, days: '3' } })).headers.get('Location')).toContain('error=');

    await admin(`/blocks/${hash}/delete`, { method: 'POST', form: {} });
    const again = await req('/api/rooms', { method: 'POST', json: { config: config(), ruleset: simpleRuleset, turnstileToken: 'ok' }, ip });
    expect(again.status).toBe(201);
  });

  it('finds a room from its id or any of its links', () => {
    const id = 'A'.repeat(22);
    expect(roomIdFrom(id)).toBe(id);
    expect(roomIdFrom(`https://x.workers.dev/r/${id}/join#t=${'a'.repeat(64)}`)).toBe(id);
    expect(roomIdFrom(`https://x.workers.dev/r/${id}`)).toBe(id);
    expect(roomIdFrom('hello')).toBeNull();
  });
});
