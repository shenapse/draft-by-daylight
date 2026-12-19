// Service administrator console: plain server-rendered HTML pages with forms, in English. It runs
// in its own Worker (admin/worker.ts) on its own workers.dev address, protected as a whole by
// Cloudflare Access; see access.ts. It offers a usage overview, closing or deleting rooms and
// blocking creators. There is deliberately no switch that pauses the service.
//
// Separate from room staff: nothing here grants or uses any room's links or staff powers.
import { Hono, type Context } from 'hono';
import { html, raw } from 'hono/html';
import type { HtmlEscapedString } from 'hono/utils/html';
import { ID_RE, type RoomStatus, type SideNames } from '@pb/core';
import { clock } from '../http';
import { adminIdentity } from './access';
import {
  blockCreator,
  deleteRoomRow,
  eraseRoomRows,
  getRoom,
  listBlocks,
  listRooms,
  resultsOfRoom,
  topCreators,
  unblockCreator,
  usage,
} from './queries';

type AdminEnv = { Bindings: Env; Variables: { admin: string; base: string } };
type AC = Context<AdminEnv>;
type Html = HtmlEscapedString | Promise<HtmlEscapedString>;

const DAY = 24 * 3600_000;
const STATUSES: RoomStatus[] = ['lobby', 'drafting', 'complete', 'finalized', 'abandoned'];
const HASH_RE = /^[0-9a-f]{64}$/;
/** Where the main Worker serves this console in local development (see index.ts). */
export const DEV_BASE = '/api/dev-admin';
export const BLOCK_DAYS = [1, 7, 30, 365] as const;

const roomFor = (env: Env, roomId: string) => env.DRAFT_ROOM.get(env.DRAFT_ROOM.idFromName(roomId));

const fmt = (ms: number | null | undefined) => (ms ? new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '—');
const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
/** A side's name, or a placeholder while it has none. */
const sideName = (info: { teamNames: readonly string[]; sideNames: SideNames }, i: 0 | 1) =>
  info.teamNames[i] || `${info.sideNames === 'player' ? 'Player' : 'Team'} ${i + 1}`;
const short = (hash: string | null) => (hash ? hash.slice(0, 12) : '—');

/** A room id from an id, a room link or a result-less join link. */
export function roomIdFrom(q: string): string | null {
  const s = q.trim();
  if (ID_RE.test(s)) return s;
  const m = /\/r\/([A-Za-z0-9_-]{22})(?:[/?#]|$)/.exec(s);
  return m ? m[1]! : null;
}

const CSS = `
:root{color-scheme:dark;--bg:#0d0f12;--s:#15181d;--b:#2a2f37;--fg:#e6e8eb;--m:#9aa3ad;--warn:#e0a030;--bad:#e05a4f;--ok:#4fbf7f}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,sans-serif}
header{display:flex;gap:16px;align-items:center;flex-wrap:wrap;padding:10px 20px;border-bottom:1px solid var(--b);background:var(--s)}
header strong{margin-right:8px}header nav{display:flex;gap:12px}header .who{margin-left:auto;color:var(--m);font-size:12px}
a{color:#8cb4ff}main{max-width:1100px;margin:0 auto;padding:20px}h1{font-size:20px;margin:0 0 12px}h2{font-size:15px;margin:24px 0 8px}
table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;padding:5px 8px;border-bottom:1px solid var(--b);vertical-align:top}
th{color:var(--m);font-weight:600}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}code{font-size:12px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}.card{background:var(--s);border:1px solid var(--b);border-radius:6px;padding:10px}
.card b{display:block;font-size:22px}.card span{color:var(--m);font-size:12px}
form.inline{display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;margin:0}
input,select,button{font:inherit;color:inherit;background:#1d2128;border:1px solid var(--b);border-radius:4px;padding:4px 8px}
button{cursor:pointer}button.danger{border-color:var(--bad);color:#ffb3ad}button.warn{border-color:var(--warn)}
.msg{padding:8px 12px;border:1px solid var(--ok);border-radius:6px;margin-bottom:16px}.msg.error{border-color:var(--bad)}
.muted{color:var(--m)}.tag{display:inline-block;padding:0 6px;border:1px solid var(--b);border-radius:10px;font-size:12px}
.box{background:var(--s);border:1px solid var(--b);border-radius:6px;padding:12px;margin:8px 0}
`;

function page(c: AC, title: string, body: Html): Response | Promise<Response> {
  const b = c.get('base');
  const msg = c.req.query('msg');
  const error = c.req.query('error');
  return c.html(html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, nofollow" />
        <title>${title} · Draft by Daylight administration</title>
        <style>
          ${raw(CSS)}
        </style>
      </head>
      <body>
        <header>
          <strong>Draft by Daylight · Service administration</strong>
          <nav><a href="${at(b, '/')}">Overview</a><a href="${b}/rooms">Rooms</a><a href="${b}/blocks">Blocked creators</a></nav>
          <span class="who">Signed in as ${c.get('admin')}</span>
        </header>
        <main>
          ${msg ? html`<p class="msg" role="status">${msg}</p>` : ''} ${error ? html`<p class="msg error" role="alert">${error}</p>` : ''}
          <h1>${title}</h1>
          ${body}
        </main>
      </body>
    </html>`);
}

/** A console path under its base ('' on its own Worker; the root is then '/'). */
const at = (base: string, path: string) => (path === '/' ? base || '/' : `${base}${path}`);

const back = (c: AC, to: string, msg: string, kind: 'msg' | 'error' = 'msg') =>
  c.redirect(`${at(c.get('base'), to)}${to.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(msg)}`, 303);

const blockForm = (b: string, ipHash: string, returnTo: string) => html`<form class="inline" method="post" action="${b}/blocks">
  <input type="hidden" name="ipHash" value="${ipHash}" />
  <input type="hidden" name="returnTo" value="${returnTo}" />
  <select name="days" aria-label="Block for">
    ${BLOCK_DAYS.map((d) => html`<option value="${d}" ${d === 30 ? 'selected' : ''}>${d === 365 ? '1 year' : `${d} day${d > 1 ? 's' : ''}`}</option>`)}
  </select>
  <input name="reason" maxlength="200" placeholder="Reason (optional)" aria-label="Reason" />
  <button class="warn" type="submit">Block</button>
</form>`;

export const adminApp = new Hono<AdminEnv>();

adminApp.onError((e, c) => {
  console.error('admin error', e);
  return c.text('Internal error', 500);
});

// Every page: Access identity required; never cached, framed or indexed; no scripts at all.
adminApp.use('*', async (c, next) => {
  const who = await adminIdentity(c.req.raw, c.env, clock.now());
  if (!who) return c.text('Forbidden: sign in through Cloudflare Access.', 403);
  c.set('admin', who.email);
  // Served at the root of its own Worker; in local development also under the main Worker's API.
  c.set('base', c.req.path.startsWith(DEV_BASE) ? DEV_BASE : '');
  // Forms post only from this console (Access cookies are also SameSite, this is a second check).
  // Browsers mark same-origin requests with Sec-Fetch-Site; the Origin comparison covers the rest.
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    const sameOrigin = c.req.header('Sec-Fetch-Site') === 'same-origin' || c.req.header('Origin') === new URL(c.req.url).origin;
    if (!sameOrigin) return c.text('Forbidden: cross-site request.', 403);
  }
  await next();
  c.res.headers.set('Cache-Control', 'no-store');
  c.res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  c.res.headers.set('Referrer-Policy', 'no-referrer');
  c.res.headers.set('X-Content-Type-Options', 'nosniff');
  c.res.headers.set(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  );
});

// ----------------------------------------------------------------------------- overview

adminApp.get('/', async (c) => {
  const b = c.get('base');
  const now = clock.now();
  const [u, creators] = await Promise.all([usage(c.env.DB, now), topCreators(c.env.DB, now - 7 * DAY, now)]);
  const live = STATUSES.reduce((a, s) => a + u.liveRooms[s], 0);
  return page(
    c,
    'Usage overview',
    html`<div class="cards">
        <div class="card"><b>${live}</b><span>Live rooms</span></div>
        ${STATUSES.map((s) => html`<div class="card"><b>${u.liveRooms[s]}</b><span>Live · ${s}</span></div>`)}
        <div class="card"><b>${u.totals.rooms7}</b><span>Rooms created, 7 days</span></div>
        <div class="card"><b>${u.totals.rooms30}</b><span>Rooms created, 30 days</span></div>
        <div class="card"><b>${u.totals.results30}</b><span>Drafts finalized, 30 days</span></div>
        <div class="card"><b>${u.liveResults}</b><span>Shared results kept</span></div>
        <div class="card"><b>${u.liveSaved}</b><span>Server-saved configurations</span></div>
        <div class="card"><b>${u.activeBlocks}</b><span>Blocked creators</span></div>
      </div>
      <p class="muted">
        Cloudflare's own usage and billing figures (requests, Durable Object duration, D1 reads) are in the Cloudflare dashboard.
      </p>

      <h2>Last 14 days (UTC)</h2>
      <table>
        <thead>
          <tr>
            <th>Day</th>
            <th class="n">Rooms created</th>
            <th class="n">Drafts finalized</th>
            <th class="n">Configurations saved</th>
          </tr>
        </thead>
        <tbody>
          ${u.days.map(
            (d) => html`<tr>
              <td>${d.day}</td>
              <td class="n">${d.rooms}</td>
              <td class="n">${d.results}</td>
              <td class="n">${d.saved}</td>
            </tr>`,
          )}
        </tbody>
      </table>

      <h2>Most active creators, last 7 days</h2>
      <p class="muted">Creators are identified by a keyed hash of their IP address. Counts cover rooms still in the room index.</p>
      ${creators.length === 0
        ? html`<p class="muted">No rooms or saved configurations created in the last 7 days.</p>`
        : html`<table>
            <thead>
              <tr>
                <th>Creator</th>
                <th class="n">Rooms</th>
                <th class="n">Saved</th>
                <th>Last created</th>
                <th>Block</th>
              </tr>
            </thead>
            <tbody>
              ${creators.map(
                (r) => html`<tr>
                  <td><a href="${b}/rooms?creator=${r.ipHash}"><code>${short(r.ipHash)}</code></a></td>
                  <td class="n">${r.rooms}</td>
                  <td class="n">${r.saved}</td>
                  <td>${fmt(r.lastAt)}</td>
                  <td>${r.blockedUntil ? html`<span class="tag">blocked until ${fmt(r.blockedUntil)}</span>` : blockForm(b, r.ipHash, '/')}</td>
                </tr>`,
              )}
            </tbody>
          </table>`}`,
  );
});

// ----------------------------------------------------------------------------- rooms

adminApp.get('/rooms', async (c) => {
  const b = c.get('base');
  const q = c.req.query('q');
  if (q !== undefined && q.trim()) {
    const id = roomIdFrom(q);
    return id ? c.redirect(`${c.get('base')}/rooms/${id}`, 303) : back(c, '/rooms', 'That is not a room id or room link.', 'error');
  }
  const status = STATUSES.find((s) => s === c.req.query('status'));
  const creator = c.req.query('creator');
  const rooms = await listRooms(c.env.DB, { status, creator: creator && HASH_RE.test(creator) ? creator : undefined, limit: 200 });
  return page(
    c,
    'Rooms',
    html`<form class="inline" method="get" action="${b}/rooms">
        <input name="q" size="50" placeholder="Room id or any link to the room" aria-label="Find a room" />
        <button type="submit">Open</button>
      </form>
      <p>
        Filter: <a href="${b}/rooms">all</a> ${STATUSES.map((s) => html` · <a href="${b}/rooms?status=${s}">${s}</a>`)}
        ${creator ? html` · creator <code>${short(creator)}</code> (<a href="${b}/rooms">clear</a>)` : ''}
      </p>
      <p class="muted">The 200 most recently created rooms in the room index${status ? html` with status ${status}` : ''}.</p>
      ${rooms.length === 0
        ? html`<p class="muted">No rooms.</p>`
        : html`<table>
            <thead>
              <tr>
                <th>Room</th>
                <th>Status</th>
                <th>Created</th>
                <th>Last change</th>
                <th>Expires</th>
                <th>Creator</th>
              </tr>
            </thead>
            <tbody>
              ${rooms.map(
                (r) => html`<tr>
                  <td><a href="${b}/rooms/${r.id}"><code>${r.id}</code></a></td>
                  <td>${r.status}</td>
                  <td>${fmt(r.createdAt)}</td>
                  <td>${fmt(r.updatedAt)}</td>
                  <td>${fmt(r.expiresAt)}</td>
                  <td>${r.creatorIpHash ? html`<a href="${b}/rooms?creator=${r.creatorIpHash}"><code>${short(r.creatorIpHash)}</code></a>` : '—'}</td>
                </tr>`,
              )}
            </tbody>
          </table>`}`,
  );
});

adminApp.get('/rooms/:id', async (c) => {
  const b = c.get('base');
  const id = c.req.param('id');
  if (!ID_RE.test(id)) return back(c, '/rooms', 'That is not a room id.', 'error');
  const now = clock.now();
  const [row, results, info, blocks] = await Promise.all([
    getRoom(c.env.DB, id),
    resultsOfRoom(c.env.DB, id),
    roomFor(c.env, id).adminInfo(),
    listBlocks(c.env.DB, now),
  ]);
  if (!row && !info && results.length === 0) return back(c, '/rooms', `Room ${id} does not exist or has expired.`, 'error');
  const blocked = row?.creatorIpHash ? blocks.find((b) => b.ipHash === row.creatorIpHash) : undefined;
  return page(
    c,
    info ? `Room: ${info.title}` : `Room ${id}`,
    html`<table>
        <tbody>
          <tr><th>Room id</th><td><code>${id}</code></td></tr>
          ${info
            ? html`<tr><th>Teams</th><td>${sideName(info, 0)} vs ${sideName(info, 1)}</td></tr>
                <tr><th>Mode</th><td>${info.mode === 'staffed' ? 'Staffed' : 'Self-service'}</td></tr>
                <tr><th>Status</th><td>${info.status}</td></tr>
                <tr><th>People</th><td>${plural(info.members, 'team member')}, ${info.connected} connected now</td></tr>`
            : html`<tr><th>State</th><td>The room itself no longer exists (expired or closed).</td></tr>`}
          ${row
            ? html`<tr><th>Created</th><td>${fmt(row.createdAt)}</td></tr>
                <tr><th>Expires</th><td>${fmt(row.expiresAt)}</td></tr>
                <tr>
                  <th>Creator</th>
                  <td>
                    <a href="${b}/rooms?creator=${row.creatorIpHash ?? ''}"><code>${short(row.creatorIpHash)}</code></a>
                    ${blocked ? html` <span class="tag">blocked until ${fmt(blocked.until)}</span>` : row.creatorIpHash ? html` ${blockForm(b, row.creatorIpHash, `/rooms/${id}`)}` : ''}
                  </td>
                </tr>`
            : ''}
          <tr>
            <th>Shared result</th>
            <td>${results.length ? results.map((r) => html`<code>${r.id}</code> (kept until ${fmt(r.expiresAt)}) `) : 'None'}</td>
          </tr>
        </tbody>
      </table>

      <h2>Close</h2>
      <div class="box">
        <p>
          Ends the room now, as if it had expired. Connected participants are told that the service closed it, and its live state is deleted. A
          shared result that already exists is kept.
        </p>
        <form class="inline" method="post" action="${b}/rooms/${id}/close">
          <button class="warn" type="submit" ${info ? '' : 'disabled'}>Close room</button>
        </form>
      </div>

      <h2>Delete</h2>
      <div class="box">
        <p>Closes the room and also deletes its shared result. This cannot be undone. Type <code>DELETE</code> to confirm.</p>
        <form class="inline" method="post" action="${b}/rooms/${id}/delete">
          <input name="confirm" autocomplete="off" aria-label="Type DELETE to confirm" />
          <button class="danger" type="submit">Delete room and result</button>
        </form>
      </div>`,
  );
});

adminApp.post('/rooms/:id/close', async (c) => {
  const id = c.req.param('id');
  if (!ID_RE.test(id)) return back(c, '/rooms', 'That is not a room id.', 'error');
  const r = await roomFor(c.env, id).adminClose(false);
  if (!r.ok && r.error === 'not_found') {
    await deleteRoomRow(c.env.DB, id);
    return back(c, `/rooms/${id}`, 'The room no longer existed. Its index entry was removed.');
  }
  if (!r.ok) return back(c, `/rooms/${id}`, 'Its result could not be saved yet, so the room stays open. Try again in a minute.', 'error');
  console.log('admin closed room', id, c.get('admin'));
  return back(c, '/rooms', `Room ${id} was closed.`);
});

adminApp.post('/rooms/:id/delete', async (c) => {
  const id = c.req.param('id');
  if (!ID_RE.test(id)) return back(c, '/rooms', 'That is not a room id.', 'error');
  const form = await c.req.parseBody();
  if (form.confirm !== 'DELETE') return back(c, `/rooms/${id}`, 'Type DELETE to confirm.', 'error');
  await roomFor(c.env, id).adminClose(true);
  await eraseRoomRows(c.env.DB, id);
  console.log('admin deleted room', id, c.get('admin'));
  return back(c, '/rooms', `Room ${id} and its shared result were deleted.`);
});

// ----------------------------------------------------------------------------- creator blocks

adminApp.get('/blocks', async (c) => {
  const b = c.get('base');
  const blocks = await listBlocks(c.env.DB, clock.now());
  return page(
    c,
    'Blocked creators',
    html`<p class="muted">A blocked creator cannot create rooms or save configurations on the server. Rooms they already created keep working.</p>
      ${blocks.length === 0
        ? html`<p class="muted">Nobody is blocked.</p>`
        : html`<table>
            <thead>
              <tr>
                <th>Creator</th>
                <th>Blocked until</th>
                <th>Reason</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${blocks.map(
                (b) => html`<tr>
                  <td><a href="${b}/rooms?creator=${b.ipHash}"><code>${short(b.ipHash)}</code></a></td>
                  <td>${fmt(b.until)}</td>
                  <td>${b.reason ?? ''}</td>
                  <td>
                    <form class="inline" method="post" action="${b}/blocks/${b.ipHash}/delete"><button type="submit">Unblock</button></form>
                  </td>
                </tr>`,
              )}
            </tbody>
          </table>`}
      <h2>Block a creator</h2>
      <p class="muted">Paste a full creator hash (64 characters), as linked from the overview or a room.</p>
      <form class="inline" method="post" action="${b}/blocks">
        <input name="ipHash" size="70" pattern="[0-9a-f]{64}" required aria-label="Creator hash" />
        <select name="days" aria-label="Block for">
          ${BLOCK_DAYS.map((d) => html`<option value="${d}" ${d === 30 ? 'selected' : ''}>${d === 365 ? '1 year' : `${d} day${d > 1 ? 's' : ''}`}</option>`)}
        </select>
        <input name="reason" maxlength="200" placeholder="Reason (optional)" aria-label="Reason" />
        <button class="warn" type="submit">Block</button>
      </form>`,
  );
});

adminApp.post('/blocks', async (c) => {
  const form = await c.req.parseBody();
  const returnTo = typeof form.returnTo === 'string' && /^\/[A-Za-z0-9/_-]*$/.test(form.returnTo) ? form.returnTo : '/blocks';
  const ipHash = typeof form.ipHash === 'string' ? form.ipHash.trim() : '';
  const days = Number(form.days);
  if (!HASH_RE.test(ipHash)) return back(c, returnTo, 'That is not a creator hash.', 'error');
  if (!BLOCK_DAYS.includes(days as (typeof BLOCK_DAYS)[number])) return back(c, returnTo, 'Choose how long to block.', 'error');
  const reason = typeof form.reason === 'string' && form.reason.trim() ? form.reason.trim().slice(0, 200) : null;
  await blockCreator(c.env.DB, ipHash, clock.now() + days * DAY, reason);
  console.log('admin blocked creator', short(ipHash), days, c.get('admin'));
  return back(c, returnTo, `Creator ${short(ipHash)} is blocked for ${days === 365 ? '1 year' : `${days} day${days > 1 ? 's' : ''}`}.`);
});

adminApp.post('/blocks/:hash/delete', async (c) => {
  const ipHash = c.req.param('hash');
  if (!HASH_RE.test(ipHash)) return back(c, '/blocks', 'That is not a creator hash.', 'error');
  await unblockCreator(c.env.DB, ipHash);
  console.log('admin unblocked creator', short(ipHash), c.get('admin'));
  return back(c, '/blocks', `Creator ${short(ipHash)} is no longer blocked.`);
});

adminApp.all('*', (c) => c.text('Not found', 404));
