#!/usr/bin/env node
// Load test: N concurrent rooms × M participants run a short draft against a deployment.
//
//   node scripts/load-test.mjs --base https://<preview>.workers.dev [--rooms 100] [--members 16]
//                              [--think-ms 800] [--turnstile XXXX.DUMMY.TOKEN.XXXX]
//
// Measures propagation: time from a captain sending an action to every other socket in the room
// receiving the new revision. Target (spec): ≤ 500 ms under normal conditions.
// The target must accept the Turnstile token given (use Cloudflare's test secret on a preview).
// It uses real quota: every WebSocket message and every saved command counts toward the
// account's daily Durable Object limits. Ask before running it against a shared account.
import { parseArgs } from 'node:util';

const { values: args } = parseArgs({
  options: {
    base: { type: 'string' },
    rooms: { type: 'string', default: '100' },
    members: { type: 'string', default: '16' },
    'think-ms': { type: 'string', default: '800' },
    turnstile: { type: 'string', default: 'XXXX.DUMMY.TOKEN.XXXX' },
    'timeout-s': { type: 'string', default: '300' },
  },
});
if (!args.base) {
  console.error('usage: node scripts/load-test.mjs --base <url> [--rooms 100] [--members 16]');
  process.exit(2);
}
const BASE = args.base.replace(/\/$/, '');
const ROOMS = Number(args.rooms);
const MEMBERS = Number(args.members);
const THINK_MS = Number(args['think-ms']);

const POOL = [
  'the-blight', 'the-cenobite', 'the-dark-lord', 'the-demogorgon', 'the-doctor', 'the-ghoul',
  'the-good-guy', 'the-hillbilly', 'the-mastermind', 'the-nightmare', 'the-nurse', 'the-oni',
];
// Simple-preset shape: coin toss decides First; 3 bans each (alternating), then 2 picks.
const RULESET = {
  schemaVersion: 1,
  name: 'load test',
  pool: POOL,
  killerMaps: {},
  setCount: 2,
  sides: [{ type: 'picker' }, { type: 'picker' }],
  timer: { defaultSec: null },
  blocks: [
    {
      type: 'phase',
      id: 'draft',
      first: { type: 'toss' },
      steps: [
        ...['first', 'second', 'first', 'second', 'first', 'second'].map((actor) => ({ type: 'ban', actor })),
        { type: 'pick', actor: 'first' },
        { type: 'pick', actor: 'second' },
      ],
    },
  ],
};

const stats = { latencies: [], httpRequests: 0, wsSent: 0, wsReceived: 0, errors: [], roomsDone: 0 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tokenOf = (link) => new URL(link).hash.replace(/^#t=/, '');

async function http(path, body) {
  stats.httpRequests++;
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${path} → ${res.status} ${json?.error ?? ''}`);
  return json;
}

/** One connected participant. Resolves `ready` once authenticated and the first state arrived. */
function connect(roomId, session, onView) {
  const ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/api/rooms/${roomId}/ws`);
  const pending = new Map();
  const client = { ws, view: null, pending };
  client.ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({ type: 'auth', session }));
      stats.wsSent++;
    });
    ws.addEventListener('message', (ev) => {
      stats.wsReceived++;
      const msg = JSON.parse(String(ev.data));
      if (msg.type === 'state') {
        client.view = msg.view;
        onView(client, msg.view);
        resolve();
      } else if (msg.type === 'ack') {
        pending.get(msg.commandId)?.(msg);
        pending.delete(msg.commandId);
      }
    });
    ws.addEventListener('error', () => reject(new Error('ws error')));
    ws.addEventListener('close', (ev) => {
      if (ev.code !== 1000) stats.errors.push(`ws closed ${ev.code}`);
    });
  });
  client.send = (cmd, expectedRevision) =>
    new Promise((resolve) => {
      const commandId = crypto.randomUUID();
      pending.set(commandId, resolve);
      ws.send(JSON.stringify({ type: 'cmd', commandId, expectedRevision, cmd }));
      stats.wsSent++;
    });
  return client;
}

async function runRoom(i) {
  const created = await http('/api/rooms', {
    config: {
      title: `Load ${i}`,
      teamNames: ['Alpha', 'Bravo'],
      mode: 'selfService',
      startMode: 'auto',
      joinMode: 'perTeam',
      captainGraceSec: 60,
    },
    ruleset: RULESET,
    turnstileToken: args.turnstile,
  });
  const { roomId, links } = created;
  const sentAt = new Map(); // revision expected after an action → send time
  const seen = new Map(); // revision → number of sockets that saw it
  const clients = [];
  const onView = (_c, view) => {
    const t = sentAt.get(view.revision);
    if (t === undefined) return;
    const n = (seen.get(view.revision) ?? 0) + 1;
    seen.set(view.revision, n);
    stats.latencies.push(performance.now() - t);
  };
  for (let m = 0; m < MEMBERS; m++) {
    const team = m % 2 === 0 ? 'team1' : 'team2';
    const joined = await http(`/api/rooms/${roomId}/join`, { token: tokenOf(links[team]), name: `p${m}` });
    const c = connect(roomId, joined.session, onView);
    c.team = team;
    clients.push(c);
  }
  await Promise.all(clients.map((c) => c.ready));
  const captains = { team1: clients[0], team2: clients[1] };
  for (const c of Object.values(captains)) await c.send({ type: 'claimCaptain' });
  for (const c of Object.values(captains)) await c.send({ type: 'setReady', ready: true });

  const deadline = Date.now() + Number(args['timeout-s']) * 1000;
  for (;;) {
    if (Date.now() > deadline) throw new Error(`room ${i}: timed out`);
    const view = captains.team1.view;
    if (view.status === 'complete' || view.status === 'finalized') break;
    const p = view.draft?.pending;
    if (p?.type === 'confirmToss') {
      // Both captains confirm the coin toss result before the draft goes on.
      for (const team of ['team1', 'team2']) {
        if (p.confirmed[team]) continue;
        const ack = await captains[team].send({ type: 'confirmToss', key: p.key });
        if (!ack.ok) stats.errors.push(`room ${i}: ${ack.error}`);
      }
      while (captains.team1.view.draft?.pending?.type === 'confirmToss') await sleep(20);
      continue;
    }
    if (!p || p.type !== 'select') {
      await sleep(100);
      continue;
    }
    await sleep(THINK_MS);
    const cap = captains[p.team];
    const fresh = cap.view;
    const killer = fresh.draft.available[0];
    sentAt.set(fresh.revision + 1, performance.now());
    const ack = await cap.send({ type: 'act', action: { kind: 'select', killer } }, fresh.revision);
    if (!ack.ok) stats.errors.push(`room ${i}: ${ack.error}`);
    // Wait until this captain sees the new state before the next turn.
    while (cap.view.revision <= fresh.revision) await sleep(20);
  }
  for (const c of clients) c.ws.close(1000);
  stats.roomsDone++;
}

const pct = (xs, p) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};

const t0 = performance.now();
const results = await Promise.allSettled(Array.from({ length: ROOMS }, (_, i) => sleep(i * 50).then(() => runRoom(i))));
for (const r of results) if (r.status === 'rejected') stats.errors.push(String(r.reason?.message ?? r.reason));
const L = stats.latencies;
console.log(
  JSON.stringify(
    {
      rooms: ROOMS,
      membersPerRoom: MEMBERS,
      roomsCompleted: stats.roomsDone,
      seconds: Math.round((performance.now() - t0) / 1000),
      propagationMs: {
        samples: L.length,
        p50: Math.round(pct(L, 50)),
        p95: Math.round(pct(L, 95)),
        p99: Math.round(pct(L, 99)),
        max: Math.round(pct(L, 100)),
        within500: L.length ? `${((L.filter((x) => x <= 500).length / L.length) * 100).toFixed(1)}%` : 'n/a',
      },
      // Durable Object billing: incoming WebSocket messages count as requests (check the current ratio in the pricing docs).
      httpRequests: stats.httpRequests,
      wsMessagesSent: stats.wsSent,
      wsMessagesReceived: stats.wsReceived,
      errors: stats.errors.slice(0, 20),
      errorCount: stats.errors.length,
    },
    null,
    2,
  ),
);
process.exit(stats.errors.length ? 1 : 0);
