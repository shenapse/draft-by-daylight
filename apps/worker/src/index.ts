// Cloudflare Worker for Draft by Daylight: HTTP API (Hono) → DraftRoom Durable Objects, D1 results.
import { Hono } from 'hono';
import {
  CreateRoomRequestSchema,
  ID_RE,
  JoinRequestSchema,
  LIFETIME_MS,
  hasErrors,
  validateRuleset,
  type CreateRoomResponse,
} from '@pb/core';
import { hmacHex, linkToken, newId } from './auth';
import { countUsage, insertRoomIndex, isCreatorBlocked, purgeExpired, readResult } from './db';
import { FULL_ROSTER, type RpcResult } from './draftRoom';
import { RATE_LIMIT_RETRY_S, clock, err, jsonBody, rateLimited, type C } from './http';
import { Blocklist, allow, clientIp, rateLimiters } from './rateLimit';
import { DEV_BASE, adminApp } from './admin/app';
import { savedApi } from './saved';
import { verifyTurnstile } from './turnstile';

export { DraftRoom } from './draftRoom';
export { clock } from './http';
export { rateLimiters } from './rateLimit';

export const CREATE_MAX_BODY = 128 * 1024;
const JOIN_MAX_BODY = 4 * 1024;

/** IPs that exceeded the failed-auth limit recently (per isolate): refused before any work. */
export const authFailBlocklist = new Blocklist();

const roomFor = (env: Env, roomId: string) => env.DRAFT_ROOM.get(env.DRAFT_ROOM.idFromName(roomId));

function rpc<T>(c: C, r: RpcResult<T>): Response {
  return r.ok ? c.json(r.value as object) : err(c, r.error, r.status);
}

const app = new Hono<{ Bindings: Env }>();

app.onError((e, c) => {
  console.error('worker error', e);
  return c.json({ error: 'internal_error' }, 500);
});

// Every API response: never cached, no referrer (WebSocket upgrades excepted).
app.use('/api/*', async (c, next) => {
  await next();
  if (c.res.status === 101) return;
  const res = new Response(c.res.body, c.res);
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('Referrer-Policy', 'no-referrer');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  c.res = res;
});

app.get('/api/config', (c) => c.json({ turnstileSiteKey: c.env.TURNSTILE_SITE_KEY }));

app.post('/api/rooms', async (c) => {
  const ip = clientIp(c.req.raw);
  if (!(await allow(rateLimiters.create ?? c.env.CREATE_RATE_LIMITER, ip))) return rateLimited(c);
  const body = await jsonBody(c, CREATE_MAX_BODY);
  if ('res' in body) return body.res;
  const p = CreateRoomRequestSchema.safeParse(body.value);
  if (!p.success) return err(c, 'bad_request', 400);
  const now = clock.now();

  // Without a salt the stored hashes could be reversed by brute force: refuse rather than store them.
  if (!c.env.IP_HASH_SALT) {
    console.error('IP_HASH_SALT is not set: room creation disabled');
    return c.json({ error: 'internal_error' }, 500);
  }
  const ipHash = await hmacHex(c.env.IP_HASH_SALT, ip);
  if (await isCreatorBlocked(c.env.DB, ipHash, now)) return err(c, 'creation_blocked', 403);

  // Validated before Turnstile, so a ruleset mistake does not burn the (single-use) token.
  const issues = validateRuleset(p.data.ruleset, FULL_ROSTER);
  if (hasErrors(issues)) return err(c, 'invalid_ruleset', 400, { issues });

  if (!(await verifyTurnstile(c.env, p.data.turnstileToken, c.req.header('CF-Connecting-IP') ?? null))) {
    return err(c, 'turnstile_failed', 403);
  }

  const config = p.data.config.mode === 'selfService' ? { ...p.data.config, startMode: 'auto' as const } : p.data.config;
  const roomId = newId();
  const origin = new URL(c.req.url).origin;
  const r = await roomFor(c.env, roomId).init({ roomId, origin, config, ruleset: p.data.ruleset });
  if (!r.ok) return err(c, r.error, r.status);
  await insertRoomIndex(c.env.DB, {
    id: roomId,
    createdAt: now,
    status: 'lobby',
    expiresAt: now + LIFETIME_MS.unstarted,
    creatorIpHash: ipHash,
  });
  await countUsage(c.env.DB, 'rooms', now);
  return c.json({ roomId, links: r.value.links } satisfies CreateRoomResponse, 201);
});

// Failed link auth (401) and unknown ids (404, i.e. id probing) are counted per IP; past the limit,
// that IP's *failing* requests get 429 for a while. Requests with a valid secret are never refused
// (teams often share one IP).
const countAuthFailures = async (c: C, next: () => Promise<void>) => {
  const ip = clientIp(c.req.raw);
  await next();
  if (c.res.status !== 401 && c.res.status !== 404) return;
  const blocked = authFailBlocklist.blockedFor(ip, Date.now());
  if (blocked > 0) {
    c.res = rateLimited(c, blocked);
    return;
  }
  if (!(await allow(rateLimiters.authFail ?? c.env.AUTH_FAIL_RATE_LIMITER, ip))) {
    authFailBlocklist.block(ip, Date.now() + RATE_LIMIT_RETRY_S * 1000);
    c.res = rateLimited(c);
  }
};
app.use('/api/rooms/:id/*', countAuthFailures);
app.use('/api/saved/:id', countAuthFailures);
app.use('/api/saved/:id/*', countAuthFailures);

app.use('/api/rooms/:id/*', async (c, next) => {
  if (!ID_RE.test(c.req.param('id'))) return err(c, 'not_found', 404);
  await next();
});

app.get('/api/rooms/:id/link', async (c) => {
  const token = linkToken(c.req.raw);
  if (!token) return err(c, 'unauthorized', 401);
  return rpc(c, await roomFor(c.env, c.req.param('id')).linkInfo(token));
});

app.post('/api/rooms/:id/join', async (c) => {
  if (!(await allow(rateLimiters.join ?? c.env.JOIN_RATE_LIMITER, clientIp(c.req.raw)))) return rateLimited(c);
  const body = await jsonBody(c, JOIN_MAX_BODY);
  if ('res' in body) return body.res;
  const p = JoinRequestSchema.safeParse(body.value);
  if (!p.success) {
    // A malformed secret is an authentication failure (counted), anything else a bad request.
    const tok = (body.value as { token?: unknown } | null)?.token;
    return typeof tok === 'string' && p.error.issues.some((i) => i.path[0] === 'token') ? err(c, 'unauthorized', 401) : err(c, 'bad_request', 400);
  }
  return rpc(c, await roomFor(c.env, c.req.param('id')).join(p.data.token, p.data.name));
});

app.get('/api/rooms/:id/ws', async (c) => {
  if (c.req.header('Upgrade')?.toLowerCase() !== 'websocket') return err(c, 'bad_request', 426);
  // Reconnects are rare per person; this only stops one address from opening sockets in a loop.
  if (!(await allow(rateLimiters.ws ?? c.env.WS_RATE_LIMITER, clientIp(c.req.raw)))) return rateLimited(c);
  return roomFor(c.env, c.req.param('id')).fetch(c.req.raw);
});

app.get('/api/results/:id', async (c) => {
  const id = c.req.param('id');
  if (!ID_RE.test(id)) return err(c, 'not_found', 404);
  const row = await readResult(c.env.DB, id);
  if (!row) return err(c, 'not_found', 404);
  if (row.expiresAt <= clock.now()) return err(c, 'expired', 410);
  return new Response(row.json, {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' },
  });
});

app.route('/api/saved', savedApi);

// Local development only: the admin console (normally its own Worker behind Cloudflare Access) on
// localhost, sharing this dev session's rooms and D1. Anywhere else it does not exist.
const devAdminOnly = async (c: C, next: () => Promise<void>) => {
  const host = new URL(c.req.url).hostname;
  if (c.env.ADMIN_DEV_NO_ACCESS !== '1' || (host !== 'localhost' && host !== '127.0.0.1')) return err(c, 'not_found', 404);
  await next();
};
app.use(DEV_BASE, devAdminOnly);
app.use(`${DEV_BASE}/*`, devAdminOnly);
app.route(DEV_BASE, adminApp);

app.all('/api/*', (c) => err(c, 'not_found', 404));

// Non-API paths normally never reach the worker (assets + SPA fallback); handle them if they do.
app.all('*', async (c) => {
  if (!c.env.ASSETS) return err(c, 'not_found', 404);
  const asset = await c.env.ASSETS.fetch(c.req.raw);
  const res = new Response(asset.body, asset);
  res.headers.set('Referrer-Policy', 'no-referrer');
  return res;
});

const scheduled: ExportedHandlerScheduledHandler<Env> = async (controller, env) => {
  const n = await purgeExpired(env.DB, controller.scheduledTime);
  if (n.results || n.rooms || n.blocks || n.saved) console.log('purged', n);
};

export default { fetch: app.fetch, scheduled } satisfies ExportedHandler<Env>;
