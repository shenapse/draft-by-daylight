// Server-saved rulesets, killer pools and room templates (D1), reached through secret links.
//
//   POST   /api/saved                  create (Turnstile) → id, management and copy links
//   GET    /api/saved/:id              open with either secret (counts as a use)
//   PUT    /api/saved/:id              replace the content (management secret)
//   DELETE /api/saved/:id              delete (management secret)
//   POST   /api/saved/:id/copy-link    replace the copy link; the old one stops working (management secret)
//
// Rulesets and killer pools live 7 days since their last use, room templates 30 days. A room only ever
// gets a copy.
import { Hono } from 'hono';
import {
  CreateSavedRequestSchema,
  ID_RE,
  UpdateSavedRequestSchema,
  hasErrors,
  savedLifetimeMs,
  savedName,
  validateRuleset,
  type CreateSavedResponse,
  type SavedAccess,
  type SavedContent,
  type SavedDoc,
  type SavedKind,
  type SavedLinks,
} from '@pb/core';
import { digestEqual, hmacHex, linkToken, newId, newToken, sha256Hex } from './auth';
import {
  countUsage,
  deleteSaved,
  insertSaved,
  isCreatorBlocked,
  readSaved,
  replaceSavedCopyToken,
  touchSaved,
  updateSavedContent,
  type SavedRow,
} from './db';
import { FULL_ROSTER } from './draftRoom';
import { clock, err, jsonBody, rateLimited, type C } from './http';
import { allow, clientIp, rateLimiters } from './rateLimit';
import { verifyTurnstile } from './turnstile';

export const SAVED_MAX_BODY = 128 * 1024;
/** Opening a saved item more often than this does not rewrite its last-use time. */
const TOUCH_INTERVAL_MS = 3600_000;

const linkFor = (origin: string, id: string, token: string) => `${origin}/saved/${id}#t=${token}`;

const links = (origin: string, id: string, manageToken: string, copyToken: string): SavedLinks => ({
  manage: linkFor(origin, id, manageToken),
  copy: linkFor(origin, id, copyToken),
});

const expiresAt = (kind: SavedKind, lastUsedAt: number) => lastUsedAt + savedLifetimeMs(kind);

/** Names come from the content; trim them the way the room editor does. */
function normalize(content: SavedContent): SavedContent {
  switch (content.kind) {
    case 'ruleset':
      return { ...content, ruleset: { ...content.ruleset, name: content.ruleset.name.trim() } };
    case 'pool':
      return { ...content, pool: { ...content.pool, name: content.pool.name.trim() } };
    case 'template':
      return content; // the schema already trims the template's name
  }
}

/**
 * A template creates a room in one click, so its rules must be ready to play: refused otherwise. A
 * ruleset may be saved unfinished; it is validated when a room is created from it.
 */
function refuseInvalidTemplate(c: C, content: SavedContent): Response | null {
  if (content.kind !== 'template') return null;
  const issues = validateRuleset(content.template.ruleset, FULL_ROSTER);
  return hasErrors(issues) ? err(c, 'invalid_ruleset', 400, { issues }) : null;
}

type Authed = { row: SavedRow; access: SavedAccess; token: string } | { res: Response };

/** The saved item and the access its bearer secret grants, or the error response. */
async function authorize(c: C): Promise<Authed> {
  const id = c.req.param('id') ?? '';
  if (!ID_RE.test(id)) return { res: err(c, 'not_found', 404) };
  const token = linkToken(c.req.raw);
  if (!token) return { res: err(c, 'unauthorized', 401) };
  const row = await readSaved(c.env.DB, id);
  if (!row) return { res: err(c, 'not_found', 404) };
  const hash = await sha256Hex(token);
  const access: SavedAccess | null = digestEqual(hash, row.manageHash) ? 'manage' : digestEqual(hash, row.copyHash) ? 'copy' : null;
  if (!access) return { res: err(c, 'unauthorized', 401) };
  // The hourly cron deletes it soon; until then it is already gone for its holders.
  if (expiresAt(row.kind, row.lastUsedAt) <= clock.now()) return { res: err(c, 'expired', 410) };
  return { row, access, token };
}

function docOf(c: C, row: SavedRow, access: SavedAccess, token: string): SavedDoc {
  const origin = new URL(c.req.url).origin;
  return {
    id: row.id,
    access,
    content: row.content,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    expiresAt: expiresAt(row.kind, row.lastUsedAt),
    links: access === 'manage' ? links(origin, row.id, token, row.copyToken) : null,
  };
}

export const savedApi = new Hono<{ Bindings: Env }>();

savedApi.post('/', async (c) => {
  const ip = clientIp(c.req.raw);
  if (!(await allow(rateLimiters.save ?? c.env.SAVE_RATE_LIMITER, ip))) return rateLimited(c);
  const body = await jsonBody(c, SAVED_MAX_BODY);
  if ('res' in body) return body.res;
  const p = CreateSavedRequestSchema.safeParse(body.value);
  if (!p.success) return err(c, 'bad_request', 400);
  const now = clock.now();

  if (!c.env.IP_HASH_SALT) {
    console.error('IP_HASH_SALT is not set: saving disabled');
    return c.json({ error: 'internal_error' }, 500);
  }
  const ipHash = await hmacHex(c.env.IP_HASH_SALT, ip);
  if (await isCreatorBlocked(c.env.DB, ipHash, now)) return err(c, 'creation_blocked', 403);
  // Before Turnstile, so a mistake in the rules does not burn the (single-use) token.
  const refused = refuseInvalidTemplate(c, p.data.content);
  if (refused) return refused;
  if (!(await verifyTurnstile(c.env, p.data.turnstileToken, c.req.header('CF-Connecting-IP') ?? null))) {
    return err(c, 'turnstile_failed', 403);
  }

  const content = normalize(p.data.content);
  const id = newId();
  const manageToken = newToken();
  const copyToken = newToken();
  await insertSaved(c.env.DB, {
    id,
    kind: content.kind,
    name: savedName(content),
    content,
    manageHash: await sha256Hex(manageToken),
    copyToken,
    copyHash: await sha256Hex(copyToken),
    createdAt: now,
    updatedAt: now,
    lastUsedAt: now,
    creatorIpHash: ipHash,
  });
  await countUsage(c.env.DB, 'saved', now);
  const origin = new URL(c.req.url).origin;
  return c.json({ id, links: links(origin, id, manageToken, copyToken), expiresAt: expiresAt(content.kind, now) } satisfies CreateSavedResponse, 201);
});

savedApi.get('/:id', async (c) => {
  const a = await authorize(c);
  if ('res' in a) return a.res;
  const now = clock.now();
  let row = a.row;
  if (now - row.lastUsedAt >= TOUCH_INTERVAL_MS) {
    await touchSaved(c.env.DB, row.id, now);
    row = { ...row, lastUsedAt: now };
  }
  return c.json(docOf(c, row, a.access, a.token));
});

savedApi.put('/:id', async (c) => {
  if (!(await allow(rateLimiters.save ?? c.env.SAVE_RATE_LIMITER, clientIp(c.req.raw)))) return rateLimited(c);
  const a = await authorize(c);
  if ('res' in a) return a.res;
  if (a.access !== 'manage') return err(c, 'forbidden', 403);
  const body = await jsonBody(c, SAVED_MAX_BODY);
  if ('res' in body) return body.res;
  const p = UpdateSavedRequestSchema.safeParse(body.value);
  if (!p.success || p.data.content.kind !== a.row.kind) return err(c, 'bad_request', 400);
  const refused = refuseInvalidTemplate(c, p.data.content);
  if (refused) return refused;
  const content = normalize(p.data.content);
  const now = clock.now();
  await updateSavedContent(c.env.DB, a.row.id, content, savedName(content), now);
  return c.json(docOf(c, { ...a.row, content, name: savedName(content), updatedAt: now, lastUsedAt: now }, 'manage', a.token));
});

savedApi.delete('/:id', async (c) => {
  const a = await authorize(c);
  if ('res' in a) return a.res;
  if (a.access !== 'manage') return err(c, 'forbidden', 403);
  await deleteSaved(c.env.DB, a.row.id);
  return c.json({ ok: true });
});

savedApi.post('/:id/copy-link', async (c) => {
  if (!(await allow(rateLimiters.save ?? c.env.SAVE_RATE_LIMITER, clientIp(c.req.raw)))) return rateLimited(c);
  const a = await authorize(c);
  if ('res' in a) return a.res;
  if (a.access !== 'manage') return err(c, 'forbidden', 403);
  const copyToken = newToken();
  const now = clock.now();
  await replaceSavedCopyToken(c.env.DB, a.row.id, copyToken, await sha256Hex(copyToken), now);
  return c.json(docOf(c, { ...a.row, copyToken, lastUsedAt: now }, 'manage', a.token));
});
