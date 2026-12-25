// DraftRoom: one Durable Object per room (SQLite storage, WebSocket Hibernation API).
//
// Storage (all in this object's SQLite):
//   meta(key, value)            'room' → RoomData JSON (config, ruleset, roster snapshot, random plan,
//                               draft log, captains, ready, undo and abandon requests, finalize
//                               confirmations, pause and timer bookkeeping, tentative selection,
//                               result state)
//   participants                id, name, role, team, session_hash (SHA-256 of the session secret),
//                               removed, joined_at
//   invites                     kind (team1/team2/open/manage), token (kept so staff can re-show
//                               links), token_hash (lookup)
//   commands                    (participant_id, command_id) → stored ack, for idempotent retries
//   history                     append-only RoomHistoryEntry log
//
// Every command reads, decides and writes synchronously inside one transactionSync (no await in
// between), bumps `revision` and then sends every socket its own RoomView. The draft state is
// always replay(ruleset, plan, log, startedAt); the random plan never leaves this object.
import { DurableObject } from 'cloudflare:workers';
import {
  ClientMessageSchema,
  LIFETIME_MS,
  ROOM_LIMITS,
  TEAM_SLOTS,
  WS_CLOSE,
  actingTeams,
  applyAction,
  applySubmission,
  applyTossConfirm,
  currentTeamNames,
  drawRandomPlan,
  draftViewFor,
  hasErrors,
  pendingKey,
  replay,
  sideNamesOf,
  snapshotRoster,
  teamMemberLimit,
  timerFor,
  undoLast,
  validateRuleset,
  type CaptainVia,
  type ClientMessage,
  type Command,
  type DraftActionRecord,
  type DraftHistoryEntry,
  type DraftLog,
  type DraftState,
  type ErrorCode,
  type InviteKind,
  type JoinResponse,
  type LinkInfo,
  type ParticipantRole,
  type RandomPlan,
  type ResultDoc,
  type RoomConfig,
  type RoomHistoryEntry,
  type RoomLinks,
  type RoomStatus,
  type RoomView,
  type Roster,
  type Ruleset,
  type ServerMessage,
  type SideNames,
  type TeamSlot,
  type TimerView,
} from '@pb/core';
import rosterData from '@pb/core/roster.json';
import { cryptoRng, newId, newParticipantId, newToken, sha256Hex } from './auth';
import { deleteRoomIndex, updateRoomIndex, upsertResult } from './db';
import { FloodCounter } from './rateLimit';

export const FULL_ROSTER = rosterData as unknown as Roster;

/** Unauthenticated sockets are closed after this long. */
export const WS_AUTH_TIMEOUT_MS = 10_000;
/** Messages per second per socket before it is closed with WS_CLOSE.rateLimited. */
export const WS_MAX_MSGS_PER_SEC = 20;
/** Largest accepted client message (updateRoom carries a ruleset). */
export const WS_MAX_MESSAGE_BYTES = 128 * 1024;
/** Stored acks older than this are pruned. */
const COMMAND_TTL_MS = 24 * 3600_000;
/** The D1 index row is rewritten when the room's expiry moved by more than this. */
const INDEX_REFRESH_MS = 3600_000;
/** Result write retry backoff. */
const RESULT_RETRY_BASE_MS = 30_000;
const RESULT_RETRY_MAX_MS = 3600_000;

type Attachment = { deadline: number } | { pid: string };
type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type HistoryInput = DistOmit<RoomHistoryEntry, 'at'>;

export interface RoomData {
  roomId: string;
  /** Origin the room was created from (for invitation links). */
  origin: string;
  config: RoomConfig;
  ruleset: Ruleset;
  roster: Roster;
  createdAt: number;
  startedAt: number | null;
  /** Finalization time. */
  completedAt: number | null;
  /** When the draft was abandoned (absent in rooms saved before abandoning existed). */
  abandonedAt?: number | null;
  /** Last saved command (extends in-progress lifetime). */
  lastActivity: number;
  revision: number;
  /**
   * The revision at which the draft itself (log, start, restart, undo) last changed. Draft commands
   * are stale only if the client hasn't seen this revision, so lobby or presence changes and the
   * other team's rights request never make a captain's action fail.
   */
  draftRevision: number;
  plan: RandomPlan | null;
  log: DraftLog;
  captains: Record<TeamSlot, string | null>;
  ready: Record<TeamSlot, boolean>;
  captainDisconnectedAt: Record<TeamSlot, number | null>;
  undoRequest: { team: TeamSlot; at: number } | null;
  /** A captain's request to abandon (self-service), waiting for the other captain. */
  abandonRequest?: { team: TeamSlot; at: number } | null;
  finalize: { team1: boolean; team2: boolean; staff: boolean };
  /** Staff pause. */
  paused: boolean;
  /** Timer bookkeeping for the pending item (drafting only). */
  turn: { key: string; startedAt: number; pausedMs: number; pausedSince: number | null } | null;
  tentative: { key: string; team: TeamSlot; killer?: string; map?: string } | null;
  resultId: string | null;
  result: { pending: boolean; attempts: number; retryAt: number | null };
  /** What the D1 room index row last said. */
  index: { status: RoomStatus; expiresAt: number };
}

export interface Participant {
  id: string;
  name: string;
  role: ParticipantRole;
  team: TeamSlot | null;
  removed: boolean;
  joinedAt: number;
}

export interface InitArgs {
  roomId: string;
  origin: string;
  config: RoomConfig;
  ruleset: Ruleset;
}

export type RpcResult<T> = { ok: true; value: T } | { ok: false; status: number; error: ErrorCode };

class CmdError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}
const fail = (code: ErrorCode): never => {
  throw new CmdError(code);
};

type Ack = { ok: true; data?: { links?: RoomLinks } } | { ok: false; error: ErrorCode };

/** Mutable state of one command while it is being decided. */
interface Tx {
  d: RoomData;
  now: number;
  p: Participant;
  connected: Set<string>;
  history: RoomHistoryEntry[];
  participantWrites: Map<string, Participant>;
  inviteWrites: { kind: InviteKind; token: string; hash: string }[];
  inviteDeletes: InviteKind[];
  closePids: string[];
  /** Something was saved (false for no-op commands). */
  changed: boolean;
  /** Bumps revision and counts as activity (false for tentative selections). */
  bump: boolean;
  /** The draft changed: draftRevision moves to the new revision. */
  draftChange?: boolean;
  ackData?: { links?: RoomLinks };
  /** Only this team's members receive the new view (tentative). */
  onlyTeam?: TeamSlot;
  prep: { token: string; hash: string }[];
}

/**
 * Commands that act on what the sender saw of the draft: they need expectedRevision and are stale
 * when the draft changed after it. submitRight and confirmToss need no check: they name the round or
 * toss they answer, the engine refuses one that isn't pending, and both teams answer at once.
 * Other commands ignore expectedRevision.
 */
const DRAFT_COMMANDS = new Set<Command['type']>(['act', 'requestUndo', 'respondUndo', 'undo', 'confirmFinalize']);

/** Finalized and abandoned rooms take no more commands or newcomers. */
const isOpen = (s: RoomStatus) => s !== 'finalized' && s !== 'abandoned';

export function roomStatus(d: RoomData, state: DraftState | null): RoomStatus {
  if (d.completedAt !== null) return 'finalized';
  if ((d.abandonedAt ?? null) !== null) return 'abandoned';
  if (d.startedAt === null || !state) return 'lobby';
  return state.status === 'complete' ? 'complete' : 'drafting';
}

export function roomExpiresAt(d: RoomData, status: RoomStatus): number {
  if (status === 'finalized') return d.completedAt! + LIFETIME_MS.completedRoom;
  if (status === 'abandoned') return d.abandonedAt! + LIFETIME_MS.abandonedRoom;
  if (status === 'lobby') return d.createdAt + LIFETIME_MS.unstarted;
  return d.lastActivity + LIFETIME_MS.inProgress;
}

/** Common-prefix diff of two draft histories (by value). */
function historyDiff(before: DraftHistoryEntry[], after: DraftHistoryEntry[]) {
  let i = 0;
  while (i < before.length && i < after.length && JSON.stringify(before[i]) === JSON.stringify(after[i])) i++;
  return { removed: before.slice(i), added: after.slice(i) };
}

function cloneData(d: RoomData): RoomData {
  // config, ruleset, roster, plan and log are replaced wholesale, never mutated in place.
  return {
    ...d,
    captains: { ...d.captains },
    ready: { ...d.ready },
    captainDisconnectedAt: { ...d.captainDisconnectedAt },
    undoRequest: d.undoRequest && { ...d.undoRequest },
    abandonRequest: d.abandonRequest && { ...d.abandonRequest },
    finalize: { ...d.finalize },
    turn: d.turn && { ...d.turn },
    tentative: d.tentative && { ...d.tentative },
    result: { ...d.result },
    index: { ...d.index },
  };
}

function send(ws: WebSocket, msg: ServerMessage): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // closed
  }
}

function close(ws: WebSocket, code: number, reason: string): void {
  try {
    ws.close(code, reason);
  } catch {
    // already closed
  }
}

const emptyLog = (): DraftLog => ({ actions: [], submissions: {}, tossConfirms: {} });

export class DraftRoom extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  private readonly flood = new FloodCounter<WebSocket>(WS_MAX_MSGS_PER_SEC);
  /** Test hooks: shift this room's clock; make the next N result writes fail. */
  clockOffsetMs = 0;
  failResultWrites = 0;

  private dataCache: RoomData | null | undefined;
  private participantsCache: Map<string, Participant> | undefined;
  private historyCache: RoomHistoryEntry[] | undefined;
  private invitesCache: Map<InviteKind, { token: string; hash: string }> | undefined;
  private readonly states = new WeakMap<DraftLog, DraftState>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
  }

  /**
   * Idempotent. Runs only when a room is created, so requests for unknown ids (or an expired room
   * after deleteAll) never leave storage behind; `load` detects a room read-only.
   */
  private createSchema(): void {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS participants (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, team TEXT,
        session_hash TEXT NOT NULL UNIQUE, removed INTEGER NOT NULL DEFAULT 0, joined_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS invites (kind TEXT PRIMARY KEY, token TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE);
      CREATE TABLE IF NOT EXISTS commands (
        participant_id TEXT NOT NULL, command_id TEXT NOT NULL, ack TEXT NOT NULL, at INTEGER NOT NULL,
        PRIMARY KEY (participant_id, command_id)
      );
      CREATE INDEX IF NOT EXISTS commands_at ON commands (at);
      CREATE TABLE IF NOT EXISTS history (seq INTEGER PRIMARY KEY AUTOINCREMENT, json TEXT NOT NULL);
    `);
  }

  now(): number {
    return Date.now() + this.clockOffsetMs;
  }

  // ------------------------------------------------------------------------------------- storage

  private dropCaches(): void {
    this.dataCache = undefined;
    this.participantsCache = undefined;
    this.historyCache = undefined;
    this.invitesCache = undefined;
  }

  private load(): RoomData | null {
    if (this.dataCache === undefined) {
      const exists = this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta'").toArray().length > 0;
      if (!exists) return (this.dataCache = null);
      const row = this.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = 'room'").toArray()[0];
      this.dataCache = row ? (JSON.parse(row.value) as RoomData) : null;
    }
    return this.dataCache;
  }

  private saveRoom(d: RoomData): void {
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('room', ?)", JSON.stringify(d));
  }

  private participants(): Map<string, Participant> {
    if (!this.participantsCache) {
      const m = new Map<string, Participant>();
      for (const r of this.sql.exec<{ id: string; name: string; role: string; team: string | null; removed: number; joined_at: number }>(
        'SELECT id, name, role, team, removed, joined_at FROM participants ORDER BY joined_at, id',
      )) {
        m.set(r.id, {
          id: r.id,
          name: r.name,
          role: r.role as ParticipantRole,
          team: r.team as TeamSlot | null,
          removed: !!r.removed,
          joinedAt: r.joined_at,
        });
      }
      this.participantsCache = m;
    }
    return this.participantsCache;
  }

  private history(): RoomHistoryEntry[] {
    this.historyCache ??= this.sql
      .exec<{ json: string }>('SELECT json FROM history ORDER BY seq')
      .toArray()
      .map((r) => JSON.parse(r.json) as RoomHistoryEntry);
    return this.historyCache;
  }

  private invites(): Map<InviteKind, { token: string; hash: string }> {
    if (!this.invitesCache) {
      const m = new Map<InviteKind, { token: string; hash: string }>();
      for (const r of this.sql.exec<{ kind: string; token: string; token_hash: string }>('SELECT kind, token, token_hash FROM invites')) {
        m.set(r.kind as InviteKind, { token: r.token, hash: r.token_hash });
      }
      this.invitesCache = m;
    }
    return this.invitesCache;
  }

  private stateOf(d: RoomData): DraftState | null {
    if (d.startedAt === null || !d.plan) return null;
    let s = this.states.get(d.log);
    if (!s) {
      s = replay(d.ruleset, d.plan, d.log, d.startedAt);
      this.states.set(d.log, s);
    }
    return s;
  }

  private links(d: RoomData): RoomLinks {
    return this.linksFrom(d, this.invites());
  }

  /** Participant ids with at least one open, authenticated socket. */
  private connected(exclude?: WebSocket): Set<string> {
    const s = new Set<string>();
    for (const { att } of this.sockets(exclude)) if ('pid' in att) s.add(att.pid);
    return s;
  }

  private sockets(exclude?: WebSocket): { ws: WebSocket; att: Attachment }[] {
    const out: { ws: WebSocket; att: Attachment }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude || ws.readyState !== WebSocket.OPEN) continue;
      const att = ws.deserializeAttachment() as Attachment | null;
      if (att) out.push({ ws, att });
    }
    return out;
  }

  // ------------------------------------------------------------------------------------- lifecycle

  /** Not initialized → not_found; past expiry → expire now and report expired. */
  private async gate(): Promise<{ status: number; error: ErrorCode } | null> {
    const d = this.load();
    if (!d) return { status: 404, error: 'not_found' };
    if (this.now() >= roomExpiresAt(d, roomStatus(d, this.stateOf(d)))) {
      if (await this.expire()) return { status: 410, error: 'expired' };
    }
    return null;
  }

  /**
   * Delete the room. False if it must wait (its result could not be written yet). `closed`: the
   * service administrator ended it; `dropResult`: a result not yet written is discarded.
   */
  private async expire(why: 'expired' | 'closed' = 'expired', dropResult = false): Promise<boolean> {
    const d = this.load();
    if (!d) return true;
    if (d.result.pending && !dropResult) {
      await this.writeResult();
      if (this.load()?.result.pending) return false;
    }
    for (const ws of this.ctx.getWebSockets()) {
      send(ws, { type: 'error', error: why });
      close(ws, WS_CLOSE[why], why);
    }
    try {
      await deleteRoomIndex(this.env.DB, d.roomId);
    } catch (e) {
      console.error('room index delete failed', d.roomId, e); // the hourly cron removes it later
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.dropCaches();
    this.dataCache = null;
    return true;
  }

  async init(args: InitArgs): Promise<RpcResult<{ links: RoomLinks }>> {
    if (this.load()) return { ok: false, status: 409, error: 'bad_request' };
    const kinds: InviteKind[] = args.config.joinMode === 'perTeam' ? ['team1', 'team2', 'manage'] : ['open', 'manage'];
    const invites = await Promise.all(
      kinds.map(async (kind) => {
        const token = newToken();
        return { kind, token, hash: await sha256Hex(token) };
      }),
    );
    const now = this.now();
    const config: RoomConfig = args.config.mode === 'selfService' ? { ...args.config, startMode: 'auto' } : args.config;
    const d: RoomData = {
      roomId: args.roomId,
      origin: args.origin,
      config,
      ruleset: args.ruleset,
      roster: snapshotRoster(FULL_ROSTER, args.ruleset),
      createdAt: now,
      startedAt: null,
      completedAt: null,
      abandonedAt: null,
      lastActivity: now,
      revision: 1,
      draftRevision: 0,
      plan: null,
      log: emptyLog(),
      captains: { team1: null, team2: null },
      ready: { team1: false, team2: false },
      captainDisconnectedAt: { team1: null, team2: null },
      undoRequest: null,
      abandonRequest: null,
      finalize: { team1: false, team2: false, staff: false },
      paused: false,
      turn: null,
      tentative: null,
      resultId: null,
      result: { pending: false, attempts: 0, retryAt: null },
      index: { status: 'lobby', expiresAt: now + LIFETIME_MS.unstarted },
    };
    this.ctx.storage.transactionSync(() => {
      this.createSchema();
      this.saveRoom(d);
      for (const i of invites) this.sql.exec('INSERT INTO invites (kind, token, token_hash) VALUES (?, ?, ?)', i.kind, i.token, i.hash);
    });
    this.dropCaches();
    this.scheduleAlarm();
    return { ok: true, value: { links: this.links(d) } };
  }

  async linkInfo(token: string): Promise<RpcResult<LinkInfo>> {
    const g = await this.gate();
    if (g) return { ok: false, ...g };
    const kind = await this.inviteKind(token);
    if (!kind) return { ok: false, status: 401, error: 'unauthorized' };
    const d = this.load()!;
    return {
      ok: true,
      value: {
        kind,
        roomTitle: d.config.title,
        teamNames: this.teamNames(d),
        sideNames: sideNamesOf(d.config),
        mode: d.config.mode,
        status: roomStatus(d, this.stateOf(d)),
      },
    };
  }

  private async inviteKind(token: string): Promise<InviteKind | null> {
    const hash = await sha256Hex(token);
    for (const [kind, i] of this.invites()) if (i.hash === hash) return kind;
    return null;
  }

  async join(token: string, name: string): Promise<RpcResult<JoinResponse>> {
    const g = await this.gate();
    if (g) return { ok: false, ...g };
    const hash = await sha256Hex(token);
    const session = newToken();
    const sessionHash = await sha256Hex(session);
    // A takeover depends on how long the captain has been away.
    this.syncPresence();
    const now = this.now();
    const connected = this.connected();
    let result: RpcResult<JoinResponse>;
    try {
      result = this.ctx.storage.transactionSync((): RpcResult<JoinResponse> => {
        let kind: InviteKind | null = null;
        for (const [k, i] of this.invites()) if (i.hash === hash) kind = k;
        if (!kind) return { ok: false, status: 401, error: 'unauthorized' };
        const d = this.load()!;
        const status = roomStatus(d, this.stateOf(d));
        if (!isOpen(status)) return { ok: false, status: 409, error: 'wrong_status' };
        // Sides named after their players: the shared link seats the newcomer at once. Lobby only: the
        // opponent holds the same link, and could otherwise take an absent rival's seat mid-draft and
        // see their private choices.
        const seated = kind === 'open' && sideNamesOf(d.config) === 'player';
        if (seated && status !== 'lobby') return { ok: false, status: 409, error: 'wrong_status' };
        const role: ParticipantRole = kind === 'manage' ? (d.config.mode === 'staffed' ? 'staff' : 'organizer') : 'member';
        const active = [...this.participants().values()].filter((x) => !x.removed);
        const count = active.filter((x) => (role === 'member' ? x.role === 'member' : x.role !== 'member')).length;
        if (count >= (role === 'member' ? ROOM_LIMITS.maxMembers : ROOM_LIMITS.maxStaff)) {
          return { ok: false, status: 409, error: 'room_full' };
        }
        let team: TeamSlot | null = null;
        // Only a member without an open socket is replaced, so there is none to close.
        let replaced: Participant | null = null;
        const teams = kind === 'team1' || kind === 'team2' ? [kind] : seated ? TEAM_SLOTS : null;
        if (teams) {
          const seat = this.findSeat(d, teams, now, connected);
          if (!seat.ok) return { ok: false, status: 409, error: seat.error };
          ({ team, replaced } = seat);
        }
        const p: Participant = { id: newParticipantId(), name, role, team, removed: false, joinedAt: now };
        this.sql.exec(
          'INSERT INTO participants (id, name, role, team, session_hash, removed, joined_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
          p.id,
          p.name,
          p.role,
          p.team,
          sessionHash,
          p.joinedAt,
        );
        this.participants().set(p.id, p);
        if (replaced) {
          this.sql.exec('UPDATE participants SET removed = 1 WHERE id = ?', replaced.id);
          this.participants().set(replaced.id, { ...replaced, removed: true });
        }
        const via: CaptainVia | null = replaced ? 'takeover' : team && this.autoCaptainDue(d, team) ? 'auto' : null;
        if (team && via) {
          // Joining is not a command: the captain is set and saved here, with its own revision.
          const next = cloneData(d);
          next.captains[team] = p.id;
          next.captainDisconnectedAt[team] = null; // recomputed from sockets when the newcomer connects
          if (status === 'lobby') next.ready[team] = false;
          next.revision++;
          const h: RoomHistoryEntry = { at: now, type: 'captain', team, participantName: p.name, via };
          this.saveRoom(next);
          this.sql.exec('INSERT INTO history (json) VALUES (?)', JSON.stringify(h));
          this.dataCache = next;
          this.history().push(h);
        }
        return { ok: true, value: { participantId: p.id, session } };
      });
    } catch (e) {
      this.dropCaches();
      throw e;
    }
    if (result.ok) this.broadcast();
    return result;
  }

  // ------------------------------------------------------------------------------------- sockets

  override async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return Response.json({ error: 'bad_request' }, { status: 426 });
    const g = await this.gate();
    if (g) return Response.json({ error: g.error }, { status: g.status });
    const pair = new WebSocketPair();
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ deadline: this.now() + WS_AUTH_TIMEOUT_MS } satisfies Attachment);
    this.scheduleAlarm();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (!this.flood.hit(ws, this.now())) {
      send(ws, { type: 'error', error: 'rate_limited' });
      close(ws, WS_CLOSE.rateLimited, 'rate_limited');
      return;
    }
    if (typeof message !== 'string' || message.length > WS_MAX_MESSAGE_BYTES) return send(ws, { type: 'error', error: 'bad_request' });
    let raw: unknown;
    try {
      raw = JSON.parse(message);
    } catch {
      return send(ws, { type: 'error', error: 'bad_request' });
    }
    const parsed = ClientMessageSchema.safeParse(raw);
    if (!parsed.success) {
      const commandId = (raw as { commandId?: unknown } | null)?.commandId;
      if ((raw as { type?: unknown } | null)?.type === 'cmd' && typeof commandId === 'string' && commandId.length <= 64) {
        return send(ws, { type: 'ack', commandId, ok: false, error: 'bad_request' });
      }
      return send(ws, { type: 'error', error: 'bad_request' });
    }
    const msg = parsed.data;
    if (msg.type === 'ping') return send(ws, { type: 'pong' });

    const g = await this.gate();
    if (g) {
      send(ws, { type: 'error', error: g.error });
      close(ws, g.error === 'expired' ? WS_CLOSE.expired : WS_CLOSE.unauthorized, g.error);
      return;
    }
    const att = ws.deserializeAttachment() as Attachment | null;
    if (msg.type === 'auth') {
      if (att && 'pid' in att) return send(ws, { type: 'error', error: 'bad_request' });
      return this.authenticate(ws, msg.session);
    }
    if (!att || !('pid' in att)) {
      send(ws, { type: 'error', error: 'unauthorized' });
      close(ws, WS_CLOSE.unauthorized, 'unauthorized');
      return;
    }
    await this.command(ws, att.pid, msg);
  }

  private async authenticate(ws: WebSocket, session: string): Promise<void> {
    const hash = await sha256Hex(session);
    const row = this.sql.exec<{ id: string }>('SELECT id FROM participants WHERE session_hash = ?', hash).toArray()[0];
    const p = row ? this.participants().get(row.id) : undefined;
    if (!p) {
      send(ws, { type: 'error', error: 'unauthorized' });
      close(ws, WS_CLOSE.unauthorized, 'unauthorized');
      return;
    }
    if (p.removed) {
      send(ws, { type: 'error', error: 'removed' });
      close(ws, WS_CLOSE.removed, 'removed');
      return;
    }
    ws.serializeAttachment({ pid: p.id } satisfies Attachment);
    this.syncPresence();
    this.broadcast();
    this.scheduleAlarm();
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    close(ws, code === 1005 || code === 1006 ? 1000 : code, reason);
    const att = ws.deserializeAttachment() as Attachment | null;
    if (att && 'pid' in att && this.load()) {
      this.syncPresence(ws);
      this.broadcast({ exclude: ws });
    }
    this.scheduleAlarm();
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    close(ws, 1011, 'error');
  }

  /**
   * Bring captain presence and the turn timer in line with the open sockets (connection changes are
   * not commands: no revision bump, no activity).
   */
  private syncPresence(exclude?: WebSocket): void {
    const cur = this.load();
    if (!cur) return;
    const d = cloneData(cur);
    const now = this.now();
    const connected = this.connected(exclude);
    this.refreshPresence(d, now, connected);
    this.syncTurn(d, now, connected);
    if (JSON.stringify(d) === JSON.stringify(cur)) return;
    this.ctx.storage.transactionSync(() => this.saveRoom(d));
    this.dataCache = d;
  }

  private refreshPresence(d: RoomData, now: number, connected: Set<string>): void {
    for (const t of TEAM_SLOTS) {
      const c = d.captains[t];
      if (c === null || connected.has(c)) d.captainDisconnectedAt[t] = null;
      else d.captainDisconnectedAt[t] ??= now;
    }
  }

  /** Reset the turn clock when the pending item changes; track pauses; drop stale tentatives. */
  private syncTurn(d: RoomData, now: number, connected: Set<string>): void {
    const state = this.stateOf(d);
    if (roomStatus(d, state) !== 'drafting' || !state) {
      d.turn = null;
      d.tentative = null;
      return;
    }
    const key = pendingKey(state.pending);
    const paused = this.pauseReason(d, state, connected) !== null;
    if (!d.turn || d.turn.key !== key) d.turn = { key, startedAt: now, pausedMs: 0, pausedSince: paused ? now : null };
    else if (paused && d.turn.pausedSince === null) d.turn.pausedSince = now;
    else if (!paused && d.turn.pausedSince !== null) {
      d.turn.pausedMs += now - d.turn.pausedSince;
      d.turn.pausedSince = null;
    }
    if (d.tentative && d.tentative.key !== key) d.tentative = null;
  }

  private pauseReason(d: RoomData, state: DraftState, connected: Set<string>): TimerView['pausedReason'] {
    if (d.paused) return 'staff';
    for (const t of actingTeams(state.pending)) {
      const c = d.captains[t];
      if (c === null || !connected.has(c)) return 'captainDisconnected';
    }
    return null;
  }

  // ------------------------------------------------------------------------------------- commands

  private async command(ws: WebSocket, pid: string, msg: Extract<ClientMessage, { type: 'cmd' }>): Promise<void> {
    // Secrets for new invitations are prepared before the synchronous section.
    const needs = msg.cmd.type === 'regenerateInvite' ? 1 : msg.cmd.type === 'updateRoom' ? 2 : 0;
    const prep = await Promise.all(
      Array.from({ length: needs }, async () => {
        const token = newToken();
        return { token, hash: await sha256Hex(token) };
      }),
    );
    this.syncPresence();
    const now = this.now();
    let out: { ack: Ack; tx: Tx | null };
    try {
      out = this.ctx.storage.transactionSync(() => this.execute(pid, msg, now, prep));
    } catch (e) {
      this.dropCaches();
      console.error('command failed', msg.cmd.type, e);
      out = { ack: { ok: false, error: 'bad_request' }, tx: null };
    }
    const tx = out.tx;
    if (tx?.changed) {
      for (const cp of tx.closePids) {
        for (const { ws: s, att } of this.sockets()) {
          if ('pid' in att && att.pid === cp) {
            send(s, { type: 'error', error: 'removed' });
            close(s, WS_CLOSE.removed, 'removed');
          }
        }
      }
      this.broadcast(tx.onlyTeam ? { onlyTeam: tx.onlyTeam } : {});
    }
    send(ws, { type: 'ack', commandId: msg.commandId, ...out.ack });
    if (tx?.changed) {
      this.scheduleAlarm();
      if (tx.d.completedAt !== null && tx.d.result.pending) await this.writeResult();
      await this.syncIndex();
    }
  }

  /** Runs inside transactionSync. Returns the ack; writes only on success. */
  private execute(
    pid: string,
    msg: Extract<ClientMessage, { type: 'cmd' }>,
    now: number,
    prep: { token: string; hash: string }[],
  ): { ack: Ack; tx: Tx | null } {
    const stored = this.sql
      .exec<{ ack: string }>('SELECT ack FROM commands WHERE participant_id = ? AND command_id = ?', pid, msg.commandId)
      .toArray()[0];
    if (stored) return { ack: JSON.parse(stored.ack) as Ack, tx: null };

    const cur = this.load()!;
    const p = this.participants().get(pid);
    const tx: Tx = {
      d: cloneData(cur),
      now,
      p: p!,
      connected: this.connected(),
      history: [],
      participantWrites: new Map(),
      inviteWrites: [],
      inviteDeletes: [],
      closePids: [],
      changed: true,
      bump: true,
      prep,
    };
    let ack: Ack;
    try {
      if (!p) fail('unauthorized');
      if (p!.removed) fail('removed');
      if (DRAFT_COMMANDS.has(msg.cmd.type)) {
        const seen = msg.expectedRevision ?? fail('bad_request');
        if (seen! < cur.draftRevision || seen! > cur.revision) fail('stale');
      }
      this.dispatch(tx, msg.cmd);
      ack = tx.ackData ? { ok: true, data: tx.ackData } : { ok: true };
    } catch (e) {
      if (!(e instanceof CmdError)) throw e;
      ack = { ok: false, error: e.code };
      tx.changed = false;
    }
    if (tx.changed) this.commit(tx);
    this.sql.exec('DELETE FROM commands WHERE at < ?', now - COMMAND_TTL_MS);
    this.sql.exec(
      'INSERT INTO commands (participant_id, command_id, ack, at) VALUES (?, ?, ?, ?)',
      pid,
      msg.commandId,
      JSON.stringify(ack),
      now,
    );
    return { ack, tx };
  }

  private commit(tx: Tx): void {
    const { d, now } = tx;
    if (tx.bump) {
      d.revision++;
      d.lastActivity = now;
    }
    if (tx.draftChange) d.draftRevision = d.revision;
    const connected = new Set([...tx.connected].filter((id) => !tx.closePids.includes(id)));
    const timerBefore = JSON.stringify([d.turn, d.captainDisconnectedAt]);
    this.refreshPresence(d, now, connected);
    this.syncTurn(d, now, connected);
    // A team-only update (tentative) that also moved the timer or presence must reach everyone.
    if (tx.onlyTeam && JSON.stringify([d.turn, d.captainDisconnectedAt]) !== timerBefore) tx.onlyTeam = undefined;
    this.saveRoom(d);
    for (const h of tx.history) this.sql.exec('INSERT INTO history (json) VALUES (?)', JSON.stringify(h));
    for (const p of tx.participantWrites.values()) {
      this.sql.exec('UPDATE participants SET team = ?, removed = ? WHERE id = ?', p.team, p.removed ? 1 : 0, p.id);
    }
    for (const k of tx.inviteDeletes) this.sql.exec('DELETE FROM invites WHERE kind = ?', k);
    for (const i of tx.inviteWrites) {
      this.sql.exec('INSERT OR REPLACE INTO invites (kind, token, token_hash) VALUES (?, ?, ?)', i.kind, i.token, i.hash);
    }
    // Caches (the transaction commits when this function returns without throwing; on a throw the
    // caller drops every cache).
    this.dataCache = d;
    this.history().push(...tx.history);
    for (const p of tx.participantWrites.values()) this.participants().set(p.id, p);
    if (tx.inviteDeletes.length || tx.inviteWrites.length) this.invitesCache = undefined;
  }

  private dispatch(tx: Tx, cmd: Command): void {
    const { d, p } = tx;
    const state = this.stateOf(d);
    const status = roomStatus(d, state);
    const staffed = d.config.mode === 'staffed';
    const isStaff = p.role === 'staff' && staffed;
    const isOrganizer = p.role === 'organizer';
    const myTeam = p.role === 'member' ? p.team : null;
    const captainOf = myTeam && d.captains[myTeam] === p.id ? myTeam : null;
    const requireCaptain = (): TeamSlot => captainOf ?? fail(p.role === 'member' ? 'not_captain' : 'forbidden');
    const requireStaff = () => {
      if (!isStaff) fail('forbidden');
    };
    const requireStatus = (...ok: RoomStatus[]) => {
      if (!ok.includes(status)) fail('wrong_status');
    };
    /** The team a draft action counts for: the captain's, or staff's onBehalfOf. */
    const actingTeam = (onBehalfOf: TeamSlot | undefined): { team: TeamSlot; byStaff: boolean } => {
      if (isStaff) return { team: onBehalfOf ?? fail('bad_request'), byStaff: true };
      const t = requireCaptain();
      if (onBehalfOf && onBehalfOf !== t) fail('forbidden');
      if (d.paused) fail('paused');
      return { team: t, byStaff: false };
    };

    switch (cmd.type) {
      case 'updateRoom': {
        if (!(staffed ? isStaff : isOrganizer)) fail('forbidden');
        requireStatus('lobby');
        if (cmd.config) {
          if (cmd.config.mode !== d.config.mode) fail('bad_request');
          const config: RoomConfig = d.config.mode === 'selfService' ? { ...cmd.config, startMode: 'auto' } : cmd.config;
          if (config.joinMode !== d.config.joinMode) this.switchJoinMode(tx, config.joinMode);
          d.config = config;
        }
        if (cmd.ruleset) {
          if (hasErrors(validateRuleset(cmd.ruleset, FULL_ROSTER))) fail('invalid_ruleset');
          d.ruleset = cmd.ruleset;
        }
        d.roster = snapshotRoster(FULL_ROSTER, d.ruleset);
        d.ready = { team1: false, team2: false };
        this.addHistory(tx, { type: 'rulesEdited' });
        // Lowering the limit keeps everyone; a team now limited to its one member gets it as captain.
        for (const t of TEAM_SLOTS) {
          const members = this.teamMembers(t);
          if (members.length === 1 && this.autoCaptainDue(d, t)) this.setCaptain(tx, t, members[0]!, 'auto');
        }
        return;
      }
      case 'chooseTeam': {
        if (p.role !== 'member') fail('forbidden');
        // Changing sides is for shared-link rooms: a team invitation decides the team, and sides
        // named after their players are seats.
        const from = p.team;
        if (from !== null && (d.config.joinMode !== 'open' || sideNamesOf(d.config) === 'player')) fail('forbidden');
        // Lobby only: joining a team mid-draft through the shared link would reveal that team's
        // tentative selection and private rights request to anyone holding the link.
        requireStatus('lobby');
        if (from === cmd.team) {
          tx.changed = false;
          return;
        }
        const joined = { ...p, team: cmd.team };
        if (from !== null) {
          // Only to a free place: taking over an absent member's seat is for those without a team.
          if (this.teamFull(d, cmd.team)) fail('team_full');
          if (d.captains[from] === p.id) {
            d.captains[from] = null;
            d.ready[from] = false;
          }
        }
        if (this.teamFull(d, cmd.team)) {
          const seat = this.takeover(d, cmd.team, tx.now, tx.connected);
          if (!seat.ok) fail(seat.error);
          else {
            tx.participantWrites.set(seat.member.id, { ...seat.member, removed: true });
            tx.closePids.push(seat.member.id);
            tx.participantWrites.set(p.id, joined);
            this.setCaptain(tx, cmd.team, joined, 'takeover');
          }
          return;
        }
        tx.participantWrites.set(p.id, joined);
        if (this.autoCaptainDue(d, cmd.team)) this.setCaptain(tx, cmd.team, joined, 'auto');
        return;
      }
      case 'setTeamName': {
        requireStatus('lobby');
        if (sideNamesOf(d.config) !== 'captain') fail('forbidden');
        const t = requireCaptain();
        const i = TEAM_SLOTS.indexOf(t);
        if (d.config.teamNames[i] === cmd.name) {
          tx.changed = false;
          return;
        }
        // A name changes nothing the captains agreed to, so both stay ready.
        const teamNames: [string, string] = [...d.config.teamNames];
        teamNames[i] = cmd.name;
        d.config = { ...d.config, teamNames };
        return;
      }
      case 'setReady': {
        requireStatus('lobby');
        const t = requireCaptain();
        if (d.ready[t] === cmd.ready) {
          tx.changed = false;
          return;
        }
        d.ready[t] = cmd.ready;
        if (d.ready.team1 && d.ready.team2 && d.config.startMode === 'auto') this.startDraft(tx, false);
        return;
      }
      case 'start': {
        requireStaff();
        requireStatus('lobby');
        if (!(d.ready.team1 && d.ready.team2) && !cmd.force) fail('not_ready');
        this.startDraft(tx, !(d.ready.team1 && d.ready.team2));
        return;
      }
      case 'regenerateInvite': {
        if (isStaff) requireStatus('lobby', 'drafting', 'complete');
        else if (isOrganizer) requireStatus('lobby');
        else fail('forbidden');
        if (!this.invites().has(cmd.which)) fail('bad_request');
        const fresh = tx.prep[0]!;
        tx.inviteWrites.push({ kind: cmd.which, ...fresh });
        this.addHistory(tx, { type: 'invitesRegenerated', which: cmd.which });
        const inv = new Map(this.invites());
        inv.set(cmd.which, fresh);
        tx.ackData = { links: this.linksFrom(d, inv) };
        return;
      }
      case 'claimCaptain': {
        requireStatus('lobby', 'drafting', 'complete');
        if (p.role !== 'member') fail('forbidden');
        const t = myTeam ?? fail('no_team');
        const cur = d.captains[t];
        if (cur === p.id) {
          tx.changed = false;
          return;
        }
        let via: 'claim' | 'graceClaim' = 'claim';
        if (cur !== null && !this.participants().get(cur)?.removed) {
          if (tx.connected.has(cur)) fail('captain_present');
          const since = d.captainDisconnectedAt[t];
          if (since === null || tx.now < since + d.config.captainGraceSec * 1000) fail('grace_not_elapsed');
          via = 'graceClaim';
        }
        this.setCaptain(tx, t, p, via);
        return;
      }
      case 'transferCaptain': {
        requireStatus('lobby', 'drafting', 'complete');
        const target = this.participants().get(cmd.to);
        if (!target || target.removed || target.role !== 'member' || !target.team) fail('bad_request');
        const tt = target!.team!;
        if (isStaff) {
          if (d.captains[tt] === target!.id) {
            tx.changed = false;
            return;
          }
          this.setCaptain(tx, tt, target!, 'staff');
          return;
        }
        const t = requireCaptain();
        if (tt !== t || target!.id === p.id) fail('bad_request');
        this.setCaptain(tx, t, target!, 'transfer');
        return;
      }
      case 'removeParticipant': {
        requireStaff();
        requireStatus('lobby', 'drafting', 'complete');
        const target = this.participants().get(cmd.participantId);
        if (!target || target.removed || target.id === p.id) fail('bad_request');
        tx.participantWrites.set(target!.id, { ...target!, removed: true });
        for (const t of TEAM_SLOTS) {
          if (d.captains[t] === target!.id) {
            d.captains[t] = null;
            d.ready[t] = false;
          }
        }
        tx.closePids.push(target!.id);
        this.addHistory(tx, { type: 'removed', participantName: target!.name });
        return;
      }
      case 'tentative':
      case 'tentativeMap': {
        requireStatus('drafting');
        const t = requireCaptain();
        const pending = state!.pending;
        tx.bump = false;
        tx.onlyTeam = t;
        const choice = cmd.type === 'tentative' ? cmd.killer : cmd.map;
        if (choice === null) {
          // Only the team's own tentative can be cleared.
          if (!d.tentative || d.tentative.team !== t) tx.changed = false;
          else d.tentative = null;
          return;
        }
        if (!pending || pending.type === 'rights' || pending.type === 'confirmToss' || pending.team !== t) return fail('action_wrong_pending');
        if (cmd.type === 'tentative') {
          if (pending.type !== 'select') fail('action_wrong_pending');
          if (!state!.available.includes(choice)) fail('action_unavailable_killer');
          d.tentative = { key: pendingKey(pending), team: t, killer: choice };
        } else {
          if (pending.type !== 'selectMap') return fail('action_wrong_pending');
          if (!pending.options.includes(choice)) fail('action_unavailable_map');
          d.tentative = { key: pendingKey(pending), team: t, map: choice };
        }
        return;
      }
      case 'act': {
        requireStatus('drafting', 'complete');
        let record: DraftActionRecord;
        if (cmd.action.kind === 'override') {
          requireStaff();
          record = { action: cmd.action, team: null, byStaff: true, at: tx.now };
        } else {
          const { team, byStaff } = actingTeam(cmd.onBehalfOf);
          record = { action: cmd.action, team, byStaff, at: tx.now };
        }
        const res = applyAction(d.ruleset, d.plan!, d.log, d.startedAt!, record);
        if (!res.ok) fail(`action_${res.error}`);
        else this.draftChanged(tx, state!, res.log, res.state);
        return;
      }
      case 'submitRight': {
        requireStatus('drafting');
        const pending = state!.pending;
        if (!pending || pending.type !== 'rights' || pending.blockId !== cmd.blockId || pending.round !== cmd.round) {
          fail('action_wrong_pending');
        }
        const { team, byStaff } = actingTeam(cmd.onBehalfOf);
        const res = applySubmission(d.ruleset, d.plan!, d.log, d.startedAt!, team, { choice: cmd.choice, byStaff, at: tx.now });
        if (!res.ok) fail(`action_${res.error}`);
        else this.draftChanged(tx, state!, res.log, res.state);
        return;
      }
      case 'confirmToss': {
        requireStatus('drafting');
        const pending = state!.pending;
        if (!pending || pending.type !== 'confirmToss' || pending.key !== cmd.key) fail('action_wrong_pending');
        const { team, byStaff } = actingTeam(cmd.onBehalfOf);
        if (pending!.type === 'confirmToss' && pending!.confirmed[team]) {
          tx.changed = false; // a repeated click
          return;
        }
        const res = applyTossConfirm(d.ruleset, d.plan!, d.log, d.startedAt!, team, { byStaff, at: tx.now });
        if (!res.ok) fail(`action_${res.error}`);
        else this.draftChanged(tx, state!, res.log, res.state);
        return;
      }
      case 'requestUndo': {
        requireStatus('drafting', 'complete');
        const t = requireCaptain();
        if (d.undoRequest) fail('undo_pending');
        if (d.log.actions.length === 0) fail('nothing_to_undo');
        d.undoRequest = { team: t, at: tx.now };
        this.addHistory(tx, { type: 'undoRequested', team: t });
        return;
      }
      case 'respondUndo': {
        requireStatus('drafting', 'complete');
        const t = requireCaptain();
        const req = d.undoRequest ?? fail('no_undo_request');
        if (req!.team === t) fail('forbidden');
        if (cmd.accept) this.undo(tx, state!, req!.team, t, false);
        else {
          d.undoRequest = null;
          this.addHistory(tx, { type: 'undoDeclined', team: t });
        }
        return;
      }
      case 'cancelUndo': {
        requireStatus('drafting', 'complete');
        const t = requireCaptain();
        if (!d.undoRequest) fail('no_undo_request');
        if (d.undoRequest!.team !== t) fail('forbidden');
        d.undoRequest = null;
        return;
      }
      case 'undo': {
        requireStaff();
        requireStatus('drafting', 'complete');
        this.undo(tx, state!, null, null, true);
        return;
      }
      case 'pause':
      case 'resume': {
        requireStaff();
        requireStatus('drafting', 'complete');
        const want = cmd.type === 'pause';
        if (d.paused === want) fail('wrong_status');
        d.paused = want;
        this.addHistory(tx, { type: want ? 'paused' : 'resumed' });
        return;
      }
      case 'restart': {
        requireStaff();
        requireStatus('drafting', 'complete');
        this.addHistory(tx, { type: 'restarted' });
        this.beginDraft(tx);
        return;
      }
      case 'requestAbandon': {
        requireStatus('drafting', 'complete');
        if (staffed) fail('forbidden'); // staff decide in a staffed room
        const t = requireCaptain();
        if (d.abandonRequest) fail('abandon_pending');
        d.abandonRequest = { team: t, at: tx.now };
        this.addHistory(tx, { type: 'abandonRequested', team: t });
        return;
      }
      case 'respondAbandon': {
        requireStatus('drafting', 'complete');
        const t = requireCaptain();
        const req = d.abandonRequest ?? fail('no_abandon_request');
        if (req!.team === t) fail('forbidden');
        if (cmd.accept) this.abandon(tx, req!.team, t, false);
        else {
          d.abandonRequest = null;
          this.addHistory(tx, { type: 'abandonDeclined', team: t });
        }
        return;
      }
      case 'cancelAbandon': {
        requireStatus('drafting', 'complete');
        const t = requireCaptain();
        if (!d.abandonRequest) fail('no_abandon_request');
        if (d.abandonRequest!.team !== t) fail('forbidden');
        d.abandonRequest = null;
        return;
      }
      case 'abandon': {
        requireStaff();
        requireStatus('drafting', 'complete');
        this.abandon(tx, null, null, true);
        return;
      }
      case 'confirmFinalize': {
        requireStatus('complete');
        if (staffed) {
          requireStaff();
          d.finalize.staff = true;
          this.addHistory(tx, { type: 'finalizeConfirmed', by: 'staff' });
          this.finalize(tx);
          return;
        }
        const t = requireCaptain();
        if (d.finalize[t]) {
          tx.changed = false;
          return;
        }
        d.finalize[t] = true;
        this.addHistory(tx, { type: 'finalizeConfirmed', by: t });
        if (d.finalize.team1 && d.finalize.team2) this.finalize(tx);
        return;
      }
    }
  }

  private addHistory(tx: Tx, e: HistoryInput): void {
    tx.history.push({ at: tx.now, ...e } as RoomHistoryEntry);
  }

  /** Active members of a team. */
  private teamMembers(team: TeamSlot): Participant[] {
    return [...this.participants().values()].filter((x) => !x.removed && x.role === 'member' && x.team === team);
  }

  /** The team has reached the room's per-team member limit. */
  private teamFull(d: RoomData, team: TeamSlot): boolean {
    const limit = teamMemberLimit(d.config);
    return limit !== null && this.teamMembers(team).length >= limit;
  }

  /** A team limited to one member and without a captain: whoever enters it becomes captain. */
  private autoCaptainDue(d: RoomData, team: TeamSlot): boolean {
    return teamMemberLimit(d.config) === 1 && d.captains[team] === null;
  }

  /**
   * A full team limited to one member can still be entered when that member (its captain) has been
   * disconnected for longer than the captain reconnect time: the newcomer takes their place and the
   * absent member leaves the room. Otherwise the team is full, or the member may still return.
   */
  private takeover(
    d: RoomData,
    team: TeamSlot,
    now: number,
    connected: Set<string>,
  ): { ok: true; member: Participant } | { ok: false; error: 'team_full' | 'grace_not_elapsed' } {
    const members = this.teamMembers(team);
    const only = members[0];
    if (teamMemberLimit(d.config) !== 1 || members.length !== 1 || !only || d.captains[team] !== only.id) return { ok: false, error: 'team_full' };
    const since = d.captainDisconnectedAt[team];
    if (connected.has(only.id) || since === null) return { ok: false, error: 'team_full' };
    if (now < since + d.config.captainGraceSec * 1000) return { ok: false, error: 'grace_not_elapsed' };
    return { ok: true, member: only };
  }

  /**
   * Where a newcomer sits: the first of `teams` with room, otherwise the first whose absent member
   * they may replace. If neither, `grace_not_elapsed` when a seat may still open by waiting.
   */
  private findSeat(
    d: RoomData,
    teams: readonly TeamSlot[],
    now: number,
    connected: Set<string>,
  ): { ok: true; team: TeamSlot; replaced: Participant | null } | { ok: false; error: 'team_full' | 'grace_not_elapsed' } {
    const free = teams.find((t) => !this.teamFull(d, t));
    if (free) return { ok: true, team: free, replaced: null };
    let error: 'team_full' | 'grace_not_elapsed' = 'team_full';
    for (const team of teams) {
      const seat = this.takeover(d, team, now, connected);
      if (seat.ok) return { ok: true, team, replaced: seat.member };
      if (seat.error === 'grace_not_elapsed') error = seat.error;
    }
    return { ok: false, error };
  }

  private setCaptain(tx: Tx, team: TeamSlot, p: Participant, via: CaptainVia): void {
    tx.d.captains[team] = p.id;
    tx.d.captainDisconnectedAt[team] = null; // recomputed from sockets on commit
    if (roomStatus(tx.d, this.stateOf(tx.d)) === 'lobby') tx.d.ready[team] = false;
    this.addHistory(tx, { type: 'captain', team, participantName: p.name, via });
  }

  private switchJoinMode(tx: Tx, mode: RoomConfig['joinMode']): void {
    const want: InviteKind[] = mode === 'perTeam' ? ['team1', 'team2'] : ['open'];
    const drop: InviteKind[] = mode === 'perTeam' ? ['open'] : ['team1', 'team2'];
    tx.inviteDeletes.push(...drop.filter((k) => this.invites().has(k)));
    want.forEach((kind, i) => {
      if (!this.invites().has(kind)) tx.inviteWrites.push({ kind, ...tx.prep[i]! });
    });
  }

  private startDraft(tx: Tx, forced: boolean): void {
    const issues = validateRuleset(tx.d.ruleset, FULL_ROSTER);
    if (hasErrors(issues)) fail('invalid_ruleset');
    this.addHistory(tx, { type: 'started', forced });
    this.beginDraft(tx);
  }

  /** New random plan, empty log, startedAt now (start and restart). */
  private beginDraft(tx: Tx): void {
    const d = tx.d;
    d.plan = drawRandomPlan(d.ruleset, cryptoRng);
    d.startedAt = tx.now;
    d.log = emptyLog();
    d.undoRequest = null;
    d.abandonRequest = null;
    d.finalize = { team1: false, team2: false, staff: false };
    d.tentative = null;
    d.turn = null;
    tx.draftChange = true;
    const state = this.stateOf(d)!;
    for (const entry of state.history) tx.history.push({ at: entry.at, type: 'draft', entry });
  }

  /** After an action or submission: record newly revealed entries, cancel a pending undo request. */
  private draftChanged(tx: Tx, before: DraftState, log: DraftLog, after: DraftState): void {
    this.states.set(log, after);
    tx.d.log = log;
    tx.draftChange = true;
    const { added } = historyDiff(before.history, after.history);
    for (const entry of added) tx.history.push({ at: entry.at, type: 'draft', entry });
    tx.d.undoRequest = null;
    tx.d.finalize = { team1: false, team2: false, staff: false };
  }

  private undo(tx: Tx, before: DraftState, requestedBy: TeamSlot | null, approvedBy: TeamSlot | null, byStaff: boolean): void {
    const d = tx.d;
    const r = undoLast(d.log) ?? fail('nothing_to_undo');
    d.log = r!.log;
    tx.draftChange = true;
    const after = this.stateOf(d)!;
    const { removed, added } = historyDiff(before.history, after.history);
    this.addHistory(tx, { type: 'undo', requestedBy, approvedBy, byStaff, undone: removed });
    for (const entry of added) tx.history.push({ at: entry.at, type: 'draft', entry });
    d.undoRequest = null;
    d.finalize = { team1: false, team2: false, staff: false };
  }

  private finalize(tx: Tx): void {
    const d = tx.d;
    d.completedAt = tx.now;
    d.resultId = newId();
    d.result = { pending: true, attempts: 0, retryAt: tx.now };
    d.undoRequest = null;
    this.addHistory(tx, { type: 'finalized' });
  }

  /**
   * End the draft for good without a result. The room stays readable for a short while
   * (LIFETIME_MS.abandonedRoom), then expires like any other.
   */
  private abandon(tx: Tx, requestedBy: TeamSlot | null, approvedBy: TeamSlot | null, byStaff: boolean): void {
    const d = tx.d;
    d.abandonedAt = tx.now;
    d.abandonRequest = null;
    d.undoRequest = null;
    d.paused = false;
    d.finalize = { team1: false, team2: false, staff: false };
    tx.draftChange = true;
    this.addHistory(tx, { type: 'abandoned', requestedBy, approvedBy, byStaff });
  }

  // ------------------------------------------------------------------------------------- views

  /** The sides' current names; '' for a side without one (clients show a placeholder). */
  private teamNames(d: RoomData): [string, string] {
    const captainName = (t: TeamSlot): string | null => {
      const id = d.captains[t];
      const p = id === null ? undefined : this.participants().get(id);
      return p && !p.removed ? p.name : null;
    };
    return currentTeamNames(d.config, [captainName('team1'), captainName('team2')]);
  }

  private linksFrom(d: RoomData, inv: Map<InviteKind, { token: string }>): RoomLinks {
    const url = (k: InviteKind) => {
      const t = inv.get(k);
      return t ? `${d.origin}/r/${d.roomId}/join#t=${t.token}` : undefined;
    };
    const links: RoomLinks = { manage: url('manage') ?? '' };
    for (const k of ['team1', 'team2', 'open'] as const) {
      const u = url(k);
      if (u) links[k] = u;
    }
    return links;
  }

  private timerView(d: RoomData, state: DraftState | null, status: RoomStatus, connected: Set<string>, now: number): TimerView {
    const reason = state && status === 'drafting' ? this.pauseReason(d, state, connected) : d.paused ? 'staff' : null;
    const off: TimerView = { durationMs: null, deadline: null, pausedRemainingMs: null, paused: reason !== null, pausedReason: reason, expired: false };
    if (!state || status !== 'drafting' || !d.turn) return off;
    const sec = timerFor(d.ruleset, state);
    if (sec === null) return off;
    const durationMs = sec * 1000;
    const pausedSoFar = d.turn.pausedMs + (d.turn.pausedSince !== null ? now - d.turn.pausedSince : 0);
    const deadline = d.turn.startedAt + durationMs + pausedSoFar;
    if (reason !== null) {
      const remaining = Math.max(0, deadline - now);
      return { durationMs, deadline: null, pausedRemainingMs: remaining, paused: true, pausedReason: reason, expired: remaining === 0 };
    }
    return { durationMs, deadline, pausedRemainingMs: null, paused: false, pausedReason: null, expired: now >= deadline };
  }

  /** The room as one participant may see it. Hidden information is stripped here and only here. */
  viewFor(pid: string, connected = this.connected()): RoomView | null {
    const d = this.load();
    const p = this.participants().get(pid);
    if (!d || !p || p.removed) return null;
    const now = this.now();
    const state = this.stateOf(d);
    const status = roomStatus(d, state);
    const team = p.role === 'member' ? p.team : null;
    const grace = d.config.captainGraceSec * 1000;
    const tentative = d.tentative && team === d.tentative.team && status === 'drafting' ? d.tentative : null;
    const teamNames = this.teamNames(d);
    const showLinks = (p.role === 'staff' && d.config.mode === 'staffed') || (p.role === 'organizer' && status === 'lobby');
    return {
      roomId: d.roomId,
      revision: d.revision,
      serverNow: now,
      me: { participantId: p.id, name: p.name, role: p.role, team, isCaptain: team !== null && d.captains[team] === p.id },
      config: d.config,
      ruleset: d.ruleset,
      roster: d.roster,
      status,
      createdAt: d.createdAt,
      startedAt: d.startedAt,
      completedAt: d.completedAt,
      expiresAt: roomExpiresAt(d, status),
      participants: [...this.participants().values()]
        .filter((x) => !x.removed)
        .map((x) => ({ id: x.id, name: x.name, role: x.role, team: x.role === 'member' ? x.team : null, connected: connected.has(x.id) })),
      teams: [0, 1].map((i) => {
        const slot = TEAM_SLOTS[i]!;
        const since = d.captainDisconnectedAt[slot];
        return {
          slot,
          name: teamNames[i]!,
          captainId: d.captains[slot],
          ready: d.ready[slot],
          captainDisconnectedAt: since,
          claimableAt: since !== null && isOpen(status) ? since + grace : null,
        };
      }) as RoomView['teams'],
      draft: state ? draftViewFor(state, team) : null,
      tentative: tentative?.killer ?? null,
      tentativeMap: tentative?.map ?? null,
      undoRequest: d.undoRequest,
      abandonRequest: d.abandonRequest ?? null,
      abandonedAt: d.abandonedAt ?? null,
      paused: d.paused,
      timer: this.timerView(d, state, status, connected, now),
      finalize: { requires: d.config.mode === 'staffed' ? 'staff' : 'captains', confirmed: { ...d.finalize } },
      history: this.history(),
      links: showLinks ? this.links(d) : null,
      resultId: d.resultId,
    };
  }

  private broadcast(opts: { onlyTeam?: TeamSlot; exclude?: WebSocket } = {}): void {
    if (!this.load()) return;
    const connected = this.connected(opts.exclude);
    for (const { ws, att } of this.sockets(opts.exclude)) {
      if (!('pid' in att)) continue;
      const p = this.participants().get(att.pid);
      if (!p || p.removed) continue;
      if (opts.onlyTeam && !(p.role === 'member' && p.team === opts.onlyTeam)) continue;
      const view = this.viewFor(att.pid, connected);
      if (view) send(ws, { type: 'state', view });
    }
  }

  // ------------------------------------------------------------------------------------- results, index, alarm

  /**
   * The shared result. It names no participant, except as the sides' names where those come from the
   * players: they are told so before joining.
   */
  buildResult(d: RoomData): ResultDoc {
    const state = this.stateOf(d)!;
    return {
      resultId: d.resultId!,
      roomTitle: d.config.title,
      teamNames: this.teamNames(d),
      sideNames: sideNamesOf(d.config),
      startedAt: d.startedAt!,
      completedAt: d.completedAt!,
      expiresAt: d.completedAt! + LIFETIME_MS.result,
      ruleset: d.ruleset,
      roster: d.roster,
      sets: state.sets,
      history: this.history().filter((e) => e.type !== 'captain' && e.type !== 'removed'),
    };
  }

  /** Write the finalized result to D1 (idempotent); on failure schedule a retry. */
  private async writeResult(): Promise<void> {
    const d = this.load();
    if (!d || !d.result.pending || d.completedAt === null) return;
    const doc = this.buildResult(d);
    let ok = false;
    try {
      if (this.failResultWrites > 0) {
        this.failResultWrites--;
        throw new Error('injected result write failure');
      }
      await upsertResult(this.env.DB, d.roomId, doc);
      ok = true;
    } catch (e) {
      console.error('result write failed', d.roomId, e);
    }
    const cur = this.load();
    if (!cur) return;
    const next = cloneData(cur);
    if (ok) next.result = { pending: false, attempts: next.result.attempts, retryAt: null };
    else {
      const attempts = next.result.attempts + 1;
      next.result = { pending: true, attempts, retryAt: this.now() + Math.min(RESULT_RETRY_BASE_MS * 2 ** (attempts - 1), RESULT_RETRY_MAX_MS) };
    }
    this.ctx.storage.transactionSync(() => this.saveRoom(next));
    this.dataCache = next;
    this.scheduleAlarm();
  }

  /** Keep the D1 index row's status and expiry close to the room's (best effort). */
  private async syncIndex(): Promise<void> {
    const d = this.load();
    if (!d) return;
    const status = roomStatus(d, this.stateOf(d));
    const expiresAt = roomExpiresAt(d, status);
    if (d.index.status === status && Math.abs(expiresAt - d.index.expiresAt) <= INDEX_REFRESH_MS) return;
    try {
      await updateRoomIndex(this.env.DB, d.roomId, status, expiresAt, this.now());
    } catch (e) {
      console.error('room index update failed', d.roomId, e);
      return;
    }
    const cur = this.load();
    if (!cur) return;
    const next = cloneData(cur);
    next.index = { status, expiresAt };
    this.ctx.storage.transactionSync(() => this.saveRoom(next));
    this.dataCache = next;
  }

  private scheduleAlarm(): void {
    const d = this.load();
    if (!d) return;
    // A finalized room is not deleted before its result is written: while a write is pending, the
    // next retry replaces the expiry.
    let next = d.result.pending ? (d.result.retryAt ?? this.now()) : roomExpiresAt(d, roomStatus(d, this.stateOf(d)));
    for (const { att } of this.sockets()) if ('deadline' in att) next = Math.min(next, att.deadline);
    // The alarm API uses the wall clock; translate from the (possibly offset) room clock.
    void this.ctx.storage.setAlarm(next - this.clockOffsetMs);
  }

  override async alarm(): Promise<void> {
    const d = this.load();
    if (!d) return;
    const now = this.now();
    for (const { ws, att } of this.sockets()) {
      if ('deadline' in att && att.deadline <= now) {
        send(ws, { type: 'error', error: 'unauthorized' });
        close(ws, WS_CLOSE.unauthorized, 'auth_timeout');
      }
    }
    if (d.result.pending && (d.result.retryAt ?? 0) <= now) await this.writeResult();
    const cur = this.load();
    if (cur && now >= roomExpiresAt(cur, roomStatus(cur, this.stateOf(cur)))) {
      if (await this.expire()) return;
    }
    if (this.syncPresenceChanged()) this.broadcast();
    this.scheduleAlarm();
  }

  private syncPresenceChanged(): boolean {
    const before = this.load();
    this.syncPresence();
    return before !== this.load();
  }

  // ------------------------------------------------------------------------------------- service administration

  /**
   * End the room now, as if it expired: connected participants are told the service closed it, and
   * its state is deleted. A finalized room's result is written first, unless `dropResult` (the
   * administrator deletes the result as well). 503 if the result could not be written yet (the room
   * stays; try again later).
   */
  async adminClose(dropResult = false): Promise<RpcResult<{ closed: true }>> {
    if (!this.load()) return { ok: false, status: 404, error: 'not_found' };
    if (!(await this.expire('closed', dropResult))) return { ok: false, status: 503, error: 'wrong_status' };
    return { ok: true, value: { closed: true } };
  }

  /** What the administrator's room page shows: no secrets, and participant names only as the sides' names. */
  adminInfo(): {
    title: string;
    teamNames: [string, string];
    sideNames: SideNames;
    mode: RoomConfig['mode'];
    status: RoomStatus;
    members: number;
    connected: number;
    resultId: string | null;
  } | null {
    const d = this.load();
    if (!d) return null;
    const connected = this.connected();
    const people = [...this.participants().values()].filter((p) => !p.removed);
    return {
      title: d.config.title,
      teamNames: this.teamNames(d),
      sideNames: sideNamesOf(d.config),
      mode: d.config.mode,
      status: roomStatus(d, this.stateOf(d)),
      members: people.filter((p) => p.role === 'member').length,
      connected: people.filter((p) => connected.has(p.id)).length,
      resultId: d.resultId,
    };
  }

  // ------------------------------------------------------------------------------------- test helpers

  /** Raw stored data (tests only: inspect what is persisted). */
  debugDump(): { room: RoomData | null; participants: unknown[]; invites: unknown[]; history: RoomHistoryEntry[]; commands: number } {
    if (!this.load()) return { room: null, participants: [], invites: [], history: [], commands: 0 };
    return {
      room: this.load(),
      participants: this.sql.exec('SELECT * FROM participants').toArray(),
      invites: this.sql.exec('SELECT * FROM invites').toArray(),
      history: this.history(),
      commands: this.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM commands').one().n,
    };
  }
}
