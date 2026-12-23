import { SELF, env, runInDurableObject } from 'cloudflare:test';
import type { Command, CreateRoomResponse, RoomConfig, RoomView, Ruleset, ServerMessage, TeamSlot } from '@pb/core';
import type { DraftRoom } from '../src/draftRoom';

export const ORIGIN = 'https://pb.test';

export interface Res<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

export async function req<T = any>(path: string, init: RequestInit & { token?: string; json?: unknown; ip?: string } = {}): Promise<Res<T>> {
  const headers = new Headers(init.headers);
  if (init.token) headers.set('Authorization', `Bearer ${init.token}`);
  if (init.ip) headers.set('CF-Connecting-IP', init.ip);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(init.json);
  }
  const res = await SELF.fetch(`${ORIGIN}${path}`, { ...init, headers, body });
  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // keep text
  }
  return { status: res.status, body: parsed as T, headers: res.headers };
}

/** Six killers, fixed First (team1), ban ban pick pick: no randomness at all. */
export const simpleRuleset: Ruleset = {
  schemaVersion: 1,
  name: 'Simple test',
  pool: ['the-blight', 'the-nurse', 'the-oni', 'the-spirit', 'the-wraith', 'the-doctor'],
  killerMaps: {},
  setCount: 2,
  sides: [{ type: 'picker' }, { type: 'picker' }],
  timer: { defaultSec: null },
  blocks: [
    {
      type: 'phase',
      id: 'p',
      first: { type: 'team', team: 'team1' },
      steps: [
        { type: 'ban', actor: 'first' },
        { type: 'ban', actor: 'second' },
        { type: 'pick', actor: 'first' },
        { type: 'pick', actor: 'second' },
      ],
    },
  ],
};

export function config(over: Partial<RoomConfig> = {}): RoomConfig {
  return {
    title: 'Test Cup',
    teamNames: ['Alpha', 'Bravo'],
    mode: 'selfService',
    startMode: 'auto',
    joinMode: 'perTeam',
    captainGraceSec: 60,
    ...over,
  };
}

export interface Room {
  roomId: string;
  links: CreateRoomResponse['links'];
  tokens: { manage: string; team1?: string; team2?: string; open?: string };
}

export const tokenOf = (link: string) => link.split('#t=')[1]!;

export async function createRoom(cfg: Partial<RoomConfig> = {}, ruleset: Ruleset = simpleRuleset, ip?: string): Promise<Room> {
  const r = await req<CreateRoomResponse>('/api/rooms', {
    method: 'POST',
    json: { config: config(cfg), ruleset, turnstileToken: 'ok' },
    ip,
  });
  if (r.status !== 201) throw new Error(`createRoom: ${r.status} ${JSON.stringify(r.body)}`);
  const { roomId, links } = r.body;
  const tokens: Room['tokens'] = { manage: tokenOf(links.manage) };
  for (const k of ['team1', 'team2', 'open'] as const) if (links[k]) tokens[k] = tokenOf(links[k]!);
  return { roomId, links, tokens };
}

export async function join(roomId: string, token: string, name: string): Promise<{ participantId: string; session: string }> {
  const r = await req(`/api/rooms/${roomId}/join`, { method: 'POST', json: { token, name } });
  if (r.status !== 200) throw new Error(`join: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}

export const stub = (roomId: string) => env.DRAFT_ROOM.get(env.DRAFT_ROOM.idFromName(roomId));

/** Move the room's clock forward. */
export function advanceClock(roomId: string, ms: number) {
  return runInDurableObject(stub(roomId), (inst: DraftRoom) => {
    inst.clockOffsetMs += ms;
  });
}

export function dump(roomId: string) {
  return runInDurableObject(stub(roomId), (inst: DraftRoom) => inst.debugDump());
}

// ---- WebSocket clients ----

type Ack = Extract<ServerMessage, { type: 'ack' }>;
let cmdSeq = 0;

export class Client {
  readonly messages: ServerMessage[] = [];
  private readonly waiters = new Set<() => void>();
  readonly closed: Promise<{ code: number; reason: string }>;
  view!: RoomView;

  constructor(
    readonly ws: WebSocket,
    readonly label: string,
    readonly session: string,
    readonly participantId: string,
  ) {
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data as string) as ServerMessage;
      this.messages.push(m);
      if (m.type === 'state') this.view = m.view;
      for (const w of [...this.waiters]) w();
    });
    this.closed = new Promise((resolve) => ws.addEventListener('close', (e) => resolve({ code: e.code, reason: e.reason })));
  }

  send(msg: unknown) {
    this.ws.send(JSON.stringify(msg));
  }

  /** First message from index `from` matching `pred`. */
  waitFor<M extends ServerMessage>(pred: (m: ServerMessage) => m is M, timeoutMs?: number, from?: number): Promise<M>;
  waitFor(pred: (m: ServerMessage) => boolean, timeoutMs?: number, from?: number): Promise<ServerMessage>;
  waitFor(pred: (m: ServerMessage) => boolean, timeoutMs = 3000, from = 0): Promise<ServerMessage> {
    return new Promise((resolve, reject) => {
      const check = () => {
        for (let i = from; i < this.messages.length; i++) {
          if (pred(this.messages[i]!)) {
            this.waiters.delete(check);
            clearTimeout(timer);
            resolve(this.messages[i]!);
            return;
          }
        }
      };
      const timer = setTimeout(() => {
        this.waiters.delete(check);
        reject(new Error(`${this.label}: timeout; last messages ${JSON.stringify(this.messages.slice(-3)).slice(0, 2000)}`));
      }, timeoutMs);
      this.waiters.add(check);
      check();
    });
  }

  /** Resolves with the latest view once it satisfies `pred`. */
  async waitState(pred: (v: RoomView) => boolean, timeoutMs = 3000): Promise<RoomView> {
    await this.waitFor((m) => m.type === 'state' && pred(m.view), timeoutMs);
    return this.view;
  }

  /** Send a command; resolves with its ack. expectedRevision defaults to the latest view's revision. */
  async cmd(cmd: Command, opts: { rev?: number | null; commandId?: string } = {}): Promise<Ack> {
    const commandId = opts.commandId ?? `cmd-${++cmdSeq}-${this.label}`;
    const expectedRevision = opts.rev === null ? undefined : (opts.rev ?? this.view?.revision);
    this.send({ type: 'cmd', commandId, expectedRevision, cmd });
    return this.waitFor((m): m is Ack => m.type === 'ack' && m.commandId === commandId);
  }

  /** Like cmd, but throws unless ok. */
  async ok(cmd: Command, opts: { rev?: number | null; commandId?: string } = {}): Promise<Ack> {
    const a = await this.cmd(cmd, opts);
    if (!a.ok) throw new Error(`${this.label} ${cmd.type} failed: ${a.error}`);
    return a;
  }

  close(code = 1000) {
    try {
      this.ws.close(code);
    } catch {
      // ignore
    }
  }
}

export async function openSocket(roomId: string): Promise<WebSocket> {
  const res = await SELF.fetch(`${ORIGIN}/api/rooms/${roomId}/ws`, { headers: { Upgrade: 'websocket' } });
  if (res.status !== 101 || !res.webSocket) throw new Error(`ws upgrade failed: ${res.status} ${await res.text()}`);
  const ws = res.webSocket;
  ws.accept();
  return ws;
}

/** Open a socket, authenticate and wait for the first state. */
export async function connect(roomId: string, session: string, label: string, participantId = ''): Promise<Client> {
  const c = new Client(await openSocket(roomId), label, session, participantId);
  c.send({ type: 'auth', session });
  await c.waitFor((m) => m.type === 'state');
  return c;
}

/** Join with a token and connect. */
export async function enter(roomId: string, token: string, name: string): Promise<Client> {
  const j = await join(roomId, token, name);
  return connect(roomId, j.session, name, j.participantId);
}

/** Wait until every client has seen at least `rev`. */
export async function syncAll(clients: Client[], rev: number) {
  await Promise.all(clients.map((c) => c.waitState((v) => v.revision >= rev)));
}

export interface Teams {
  room: Room;
  a: Client;
  b: Client;
  staff?: Client;
  all: Client[];
}

/** Self-service or staffed room with a captain per team (not started). */
export async function setupTeams(cfg: Partial<RoomConfig> = {}, ruleset: Ruleset = simpleRuleset, withStaff = cfg.mode === 'staffed'): Promise<Teams> {
  const room = await createRoom(cfg, ruleset);
  const a = await enter(room.roomId, room.tokens.team1!, 'A1');
  const b = await enter(room.roomId, room.tokens.team2!, 'B1');
  const staff = withStaff ? await enter(room.roomId, room.tokens.manage, 'Staff') : undefined;
  await a.ok({ type: 'claimCaptain' }, { rev: null });
  await b.ok({ type: 'claimCaptain' }, { rev: null });
  const all = [a, b, ...(staff ? [staff] : [])];
  await syncAll(all, b.view.revision);
  return { room, a, b, staff, all };
}

/** Both captains ready (auto start). */
export async function readyBoth(t: Teams) {
  await t.a.ok({ type: 'setReady', ready: true }, { rev: null });
  await t.b.ok({ type: 'setReady', ready: true }, { rev: null });
  await syncAll(t.all, t.b.view.revision);
}

/**
 * Play the pending draft to completion: picks/bans take the first available killer, choices pick
 * team1, rights requests are distinct (team1 → 0, team2 → 1), coin tosses are confirmed. `staff` acts on behalf of both teams
 * instead of the captains when given.
 */
export async function playOut(t: Teams, opts: { viaStaff?: boolean; maxSteps?: number; rights?: Record<TeamSlot, 0 | 1> } = {}) {
  const rights = opts.rights ?? { team1: 0, team2: 1 };
  for (let i = 0; i < (opts.maxSteps ?? 200); i++) {
    const v = t.a.view;
    const d = v.draft!;
    if (d.status === 'complete' || !d.pending) return;
    const p = d.pending;
    const actor = (team: TeamSlot) => (opts.viaStaff ? t.staff! : team === 'team1' ? t.a : t.b);
    const onBehalfOf = (team: TeamSlot) => (opts.viaStaff ? { onBehalfOf: team } : {});
    let c: Client;
    if (p.type === 'rights') {
      const team = (['team1', 'team2'] as const).find((x) => !p.submitted[x])!;
      c = actor(team);
      await c.ok({ type: 'submitRight', blockId: p.blockId, round: p.round, choice: rights[team], ...onBehalfOf(team) }, { rev: v.revision });
    } else if (p.type === 'confirmToss') {
      const team = (['team1', 'team2'] as const).find((x) => !p.confirmed[x])!;
      c = actor(team);
      await c.ok({ type: 'confirmToss', key: p.key, ...onBehalfOf(team) }, { rev: v.revision });
    } else if (p.type === 'select') {
      c = actor(p.team);
      await c.ok({ type: 'act', action: { kind: 'select', killer: d.available[0]! }, ...onBehalfOf(p.team) }, { rev: v.revision });
    } else if (p.type === 'chooseFirst') {
      c = actor(p.team);
      await c.ok({ type: 'act', action: { kind: 'chooseFirst', team: 'team1' }, ...onBehalfOf(p.team) }, { rev: v.revision });
    } else if (p.type === 'selectMap') {
      c = actor(p.team);
      await c.ok({ type: 'act', action: { kind: 'selectMap', map: p.options[0]! }, ...onBehalfOf(p.team) }, { rev: v.revision });
    } else {
      c = actor(p.team);
      await c.ok({ type: 'act', action: { kind: 'chooseSide', team: p.team }, ...onBehalfOf(p.team) }, { rev: v.revision });
    }
    await syncAll(t.all, c.view.revision);
  }
  throw new Error('draft did not complete');
}

export const settle = (ms = 100) => new Promise((r) => setTimeout(r, ms));
