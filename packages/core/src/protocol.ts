// Client ↔ server contract: HTTP bodies, WebSocket messages, the per-viewer room view, results.
import { z } from 'zod';
import type { DraftHistoryEntry, DraftSet, DraftView } from './draft';
import { ROOM_LIMITS, RoomConfigSchema, type RoomConfig, type SideNames } from './roomConfig';
import type { Roster } from './roster';
import { KillerPoolSchema, RulesetSchema, TeamSlotSchema, type Ruleset, type TeamSlot } from './ruleset';
import { RoomTemplateSchema } from './template';

export type Lang = 'en' | 'ja';
export const LANGS: readonly Lang[] = ['en', 'ja'];

// ----------------------------------------------------------------------------- constants

export const LIFETIME_MS = {
  unstarted: 24 * 3600_000,
  /** Since last activity (a saved command). */
  inProgress: 24 * 3600_000,
  completedRoom: 7 * 24 * 3600_000,
  /** From the moment the teams (or staff) abandoned the draft. */
  abandonedRoom: 3600_000,
  result: 30 * 24 * 3600_000,
  /** Server-saved rulesets and killer pools: since last use (opened through a link, or updated). */
  savedConfig: 7 * 24 * 3600_000,
  /** Server-saved room templates: since last use. Longer, so a regularly used link keeps working. */
  savedTemplate: 30 * 24 * 3600_000,
} as const;

/** Room and result ids: 22 chars of base64url (128 bits). */
export const ID_RE = /^[A-Za-z0-9_-]{22}$/;
/** Link and session secrets: 64 hex chars (256 bits). */
export const TOKEN_RE = /^[0-9a-f]{64}$/;

// ----------------------------------------------------------------------------- creating and joining

export const CreateRoomRequestSchema = z.object({
  config: RoomConfigSchema,
  ruleset: RulesetSchema,
  /** Cloudflare Turnstile response token. */
  turnstileToken: z.string().max(4096),
});
export type CreateRoomRequest = z.infer<typeof CreateRoomRequestSchema>;

export interface RoomLinks {
  /** Full URLs (secret in the fragment). */
  manage: string;
  team1?: string;
  team2?: string;
  open?: string;
}

export interface CreateRoomResponse {
  roomId: string;
  links: RoomLinks;
}

export const JoinRequestSchema = z.object({
  /** Invitation or manage secret from the link fragment. */
  token: z.string().regex(TOKEN_RE),
  name: z.string().trim().min(1).max(ROOM_LIMITS.displayNameMax),
});
export type JoinRequest = z.infer<typeof JoinRequestSchema>;

/** What a link is, before joining (GET /api/rooms/:id/link with the token as bearer). */
export interface LinkInfo {
  kind: 'team1' | 'team2' | 'open' | 'manage';
  roomTitle: string;
  /** As in TeamView.name: '' for a side that has no name yet. */
  teamNames: [string, string];
  /** `player`: the name given when joining is shown publicly, also in the shared result. */
  sideNames: SideNames;
  mode: RoomConfig['mode'];
  status: RoomStatus;
}

export interface JoinResponse {
  participantId: string;
  /** Session secret; the client keeps it in localStorage per room and authenticates the socket with it. */
  session: string;
}

// ----------------------------------------------------------------------------- live view

/** finalized and abandoned are final: a finalized draft has a shared result, an abandoned one never does. */
export type RoomStatus = 'lobby' | 'drafting' | 'complete' | 'finalized' | 'abandoned';
export type ParticipantRole = 'member' | 'staff' | 'organizer';

export interface ParticipantView {
  id: string;
  name: string;
  role: ParticipantRole;
  /** Team for members (null in open rooms until chosen); null for staff/organizer. */
  team: TeamSlot | null;
  connected: boolean;
}

export interface TeamView {
  slot: TeamSlot;
  /** The side's current name (see `SideNames`), or '' while it has none: clients show a translated placeholder. */
  name: string;
  captainId: string | null;
  ready: boolean;
  /** When the captain's last connection closed; null while connected or no captain. */
  captainDisconnectedAt: number | null;
  /** When a teammate may claim captaincy (disconnectedAt + grace); null if not applicable. */
  claimableAt: number | null;
}

export interface TimerView {
  /** Per-action duration (ms); null when no timer applies to the current item. */
  durationMs: number | null;
  /** Server-time deadline while running; null when paused, off, or expired-and-waiting is shown by `expired`. */
  deadline: number | null;
  /** Remaining ms while paused. */
  pausedRemainingMs: number | null;
  paused: boolean;
  pausedReason: 'staff' | 'captainDisconnected' | null;
  /** Reached zero. The action stays pending: nothing is skipped or chosen automatically. */
  expired: boolean;
}

/** Room-level history (interventions and lobby events) merged with the public draft history. */
export type RoomHistoryEntry = { at: number } & (
  | { type: 'draft'; entry: DraftHistoryEntry }
  | { type: 'started'; forced: boolean }
  | { type: 'restarted' }
  | { type: 'paused' }
  | { type: 'resumed' }
  | { type: 'undo'; requestedBy: TeamSlot | null; approvedBy: TeamSlot | null; byStaff: boolean; undone: DraftHistoryEntry[] }
  | { type: 'undoRequested'; team: TeamSlot }
  | { type: 'undoDeclined'; team: TeamSlot }
  | { type: 'abandonRequested'; team: TeamSlot }
  | { type: 'abandonDeclined'; team: TeamSlot }
  /** Staff ended the draft (staffed), or one captain asked and the other agreed (self-service). */
  | { type: 'abandoned'; requestedBy: TeamSlot | null; approvedBy: TeamSlot | null; byStaff: boolean }
  | { type: 'captain'; team: TeamSlot; participantName: string; via: CaptainVia }
  | { type: 'removed'; participantName: string }
  | { type: 'invitesRegenerated'; which: InviteKind }
  | { type: 'finalizeConfirmed'; by: TeamSlot | 'staff' }
  | { type: 'finalized' }
  | { type: 'rulesEdited' }
);

export type InviteKind = 'team1' | 'team2' | 'open' | 'manage';

/**
 * How a captain was assigned. auto: the only member of a team limited to one member. takeover: a
 * newcomer replaced such a team's member after they were disconnected past the reconnect time.
 */
export type CaptainVia = 'claim' | 'graceClaim' | 'transfer' | 'staff' | 'auto' | 'takeover';

export interface RoomView {
  roomId: string;
  /** Increments on every saved change; commands carry it as expectedRevision. */
  revision: number;
  serverNow: number;
  me: {
    participantId: string;
    name: string;
    role: ParticipantRole;
    team: TeamSlot | null;
    isCaptain: boolean;
  };
  config: RoomConfig;
  ruleset: Ruleset;
  /** Roster snapshot taken at room creation (killers in the pool, their maps). */
  roster: Roster;
  status: RoomStatus;
  createdAt: number;
  startedAt: number | null;
  completedAt: number | null;
  expiresAt: number;
  participants: ParticipantView[];
  teams: [TeamView, TeamView];
  /** Null in the lobby. Hidden information stripped for this viewer. */
  draft: DraftView | null;
  /** The acting team's tentative selection (killer slug), only for members of that team. */
  tentative: string | null;
  /** The acting team's tentative map, only for members of that team. */
  tentativeMap: string | null;
  undoRequest: { team: TeamSlot; at: number } | null;
  /** A captain's request to abandon the draft (self-service rooms), waiting for the other captain. */
  abandonRequest: { team: TeamSlot; at: number } | null;
  /** When the draft was abandoned; null otherwise. */
  abandonedAt: number | null;
  /** Staff pause. */
  paused: boolean;
  timer: TimerView;
  finalize: {
    /** Who must confirm: staff (staffed rooms) or both captains (self-service). */
    requires: 'staff' | 'captains';
    confirmed: { team1: boolean; team2: boolean; staff: boolean };
  };
  history: RoomHistoryEntry[];
  /** Staff and organizer (lobby) only. */
  links: RoomLinks | null;
  /** Set once finalized. */
  resultId: string | null;
}

// ----------------------------------------------------------------------------- commands

export const DraftActionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('select'), killer: z.string().max(80) }),
  z.object({ kind: z.literal('chooseFirst'), team: TeamSlotSchema }),
  z.object({ kind: z.literal('chooseSide'), team: TeamSlotSchema }),
  z.object({ kind: z.literal('selectMap'), map: z.string().max(80) }),
  z.object({
    kind: z.literal('override'),
    setIndex: z.number().int().min(0).max(50),
    killer: z.string().max(80).optional(),
    killerFirst: TeamSlotSchema.optional(),
  }),
]);

export const CommandSchema = z.discriminatedUnion('type', [
  // lobby
  z.object({ type: z.literal('updateRoom'), config: RoomConfigSchema.optional(), ruleset: RulesetSchema.optional() }),
  z.object({ type: z.literal('chooseTeam'), team: TeamSlotSchema }),
  /** A captain names their own team (lobby of rooms with `sideNames: 'captain'`). Keeps both ready. */
  z.object({ type: z.literal('setTeamName'), name: z.string().trim().min(1).max(ROOM_LIMITS.teamNameMax) }),
  z.object({ type: z.literal('setReady'), ready: z.boolean() }),
  z.object({ type: z.literal('start'), force: z.boolean().optional() }),
  z.object({ type: z.literal('regenerateInvite'), which: z.enum(['team1', 'team2', 'open', 'manage']) }),
  // captaincy (any time before finalized)
  z.object({ type: z.literal('claimCaptain') }),
  z.object({ type: z.literal('transferCaptain'), to: z.string().max(40) }),
  z.object({ type: z.literal('removeParticipant'), participantId: z.string().max(40) }),
  // draft
  z.object({ type: z.literal('tentative'), killer: z.string().max(80).nullable() }),
  /** The same for the pending map ban or pick. */
  z.object({ type: z.literal('tentativeMap'), map: z.string().max(80).nullable() }),
  z.object({ type: z.literal('act'), action: DraftActionSchema, onBehalfOf: TeamSlotSchema.optional() }),
  z.object({
    type: z.literal('submitRight'),
    blockId: z.string().max(24),
    round: z.union([z.literal(1), z.literal(2)]),
    choice: z.union([z.literal(0), z.literal(1)]),
    onBehalfOf: TeamSlotSchema.optional(),
  }),
  /** Confirm the pending coin toss result (key: the toss's key, as in the pending item). */
  z.object({ type: z.literal('confirmToss'), key: z.string().max(80), onBehalfOf: TeamSlotSchema.optional() }),
  z.object({ type: z.literal('requestUndo') }),
  z.object({ type: z.literal('respondUndo'), accept: z.boolean() }),
  z.object({ type: z.literal('cancelUndo') }),
  z.object({ type: z.literal('undo') }),
  z.object({ type: z.literal('pause') }),
  z.object({ type: z.literal('resume') }),
  z.object({ type: z.literal('restart') }),
  // abandon: captains ask and agree (self-service); staff end it directly (staffed)
  z.object({ type: z.literal('requestAbandon') }),
  z.object({ type: z.literal('respondAbandon'), accept: z.boolean() }),
  z.object({ type: z.literal('cancelAbandon') }),
  z.object({ type: z.literal('abandon') }),
  z.object({ type: z.literal('confirmFinalize') }),
]);
export type Command = z.infer<typeof CommandSchema>;

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('auth'), session: z.string().regex(TOKEN_RE) }),
  z.object({
    type: z.literal('cmd'),
    /** Client-generated id (uuid). Retrying the same id never applies a command twice. */
    commandId: z.string().min(8).max(64),
    /** Rejected with `stale` if the room has moved on. Required for act/submitRight/undo/respondUndo/confirmFinalize/override. */
    expectedRevision: z.number().int().nonnegative().optional(),
    cmd: CommandSchema,
  }),
  z.object({ type: z.literal('ping') }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export type ServerMessage =
  | { type: 'state'; view: RoomView }
  | { type: 'ack'; commandId: string; ok: true; data?: { links?: RoomLinks } }
  | { type: 'ack'; commandId: string; ok: false; error: ErrorCode }
  | { type: 'error'; error: ErrorCode }
  | { type: 'pong' };

export type ErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'expired'
  | 'rate_limited'
  | 'turnstile_failed'
  | 'invalid_ruleset'
  | 'room_full'
  | 'team_full'
  | 'stale'
  | 'wrong_status'
  | 'not_captain'
  | 'captain_present'
  | 'grace_not_elapsed'
  | 'not_ready'
  | 'no_team'
  | 'nothing_to_undo'
  | 'undo_pending'
  | 'no_undo_request'
  | 'abandon_pending'
  | 'no_abandon_request'
  | 'paused'
  | 'removed'
  | 'creation_blocked'
  /** The service administrator closed the room. */
  | 'closed'
  | `action_${import('./draft').ActionError}`;

/** WebSocket close codes. */
export const WS_CLOSE = {
  unauthorized: 4001,
  removed: 4003,
  expired: 4004,
  closed: 4005,
  rateLimited: 4008,
} as const;

// ----------------------------------------------------------------------------- server-saved configurations

/**
 * A ruleset or killer pool (7 days since last use) or room template (30 days) kept on the server.
 * Each has two secret links: a management link (open, update, delete, replace the copy link) and a
 * read-only copy link (open, copy into one's own editor, create rooms from a template). Links carry the secret in the fragment: /saved/:id#t=…
 */
export type SavedAccess = 'manage' | 'copy';

/** How the editor showed a ruleset (Simple settings are restored when it is reopened). */
export const EditorHintSchema = z.object({
  seq: z.enum(['simple', 'custom']),
  simple: z.object({
    bansPerTeam: z.number().int().min(0).max(100),
    setCount: z.number().int().min(1).max(50),
    order: z.enum(['alternating', 'snake']),
  }),
});
export type EditorHint = z.infer<typeof EditorHintSchema>;

export const SavedContentSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ruleset'), ruleset: RulesetSchema, editor: EditorHintSchema.optional() }),
  z.object({ kind: z.literal('pool'), pool: KillerPoolSchema }),
  z.object({ kind: z.literal('template'), template: RoomTemplateSchema, editor: EditorHintSchema.optional() }),
]);
export type SavedContent = z.infer<typeof SavedContentSchema>;
export type SavedKind = SavedContent['kind'];

export const CreateSavedRequestSchema = z.object({
  content: SavedContentSchema,
  turnstileToken: z.string().max(4096),
});
export type CreateSavedRequest = z.infer<typeof CreateSavedRequestSchema>;

/** Replaces the content. The kind cannot change. */
export const UpdateSavedRequestSchema = z.object({ content: SavedContentSchema });
export type UpdateSavedRequest = z.infer<typeof UpdateSavedRequestSchema>;

export interface SavedLinks {
  /** Full URLs (secret in the fragment). */
  manage: string;
  copy: string;
}

export interface CreateSavedResponse {
  id: string;
  links: SavedLinks;
  expiresAt: number;
}

/** GET /api/saved/:id with either secret as bearer. Links only for the management secret. */
export interface SavedDoc {
  id: string;
  access: SavedAccess;
  content: SavedContent;
  createdAt: number;
  updatedAt: number;
  /** `savedLifetimeMs(kind)` after this use. */
  expiresAt: number;
  links: SavedLinks | null;
}

/** The display name of saved content. */
export const savedName = (c: SavedContent): string =>
  c.kind === 'ruleset' ? c.ruleset.name : c.kind === 'pool' ? c.pool.name : c.template.name;

/** How long saved content is kept after its last use. */
export const savedLifetimeMs = (kind: SavedKind): number => (kind === 'template' ? LIFETIME_MS.savedTemplate : LIFETIME_MS.savedConfig);

// ----------------------------------------------------------------------------- results

/**
 * Shared, read-only result. No links, tentative choices or unrevealed requests, and no participant
 * names except where the sides are named after their players (`sideNames: 'player'`).
 */
export interface ResultDoc {
  resultId: string;
  roomTitle: string;
  /** '' for a side that never got a name. */
  teamNames: [string, string];
  /** Absent in results from before side names were configurable (`fixed`). */
  sideNames?: SideNames;
  startedAt: number;
  completedAt: number;
  expiresAt: number;
  ruleset: Ruleset;
  roster: Roster;
  sets: DraftSet[];
  /** Public chronological history (draft entries and interventions, without names). */
  history: RoomHistoryEntry[];
}

export type { TeamSlot };
