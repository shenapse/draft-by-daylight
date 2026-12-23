// DEV ONLY: RoomView / ResultDoc fixtures driven by the real engine (Community Cup finals ruleset).
import {
  applyAction,
  applySubmission,
  communityCupFinals,
  currentTeamNames,
  draftViewFor,
  drawRandomPlan,
  replay,
  seededRng,
  snapshotRoster,
  type DraftLog,
  type DraftState,
  type ParticipantView,
  type ResultDoc,
  type RoomConfig,
  type RoomHistoryEntry,
  type RoomView,
  type Roster,
  type Ruleset,
  type TeamSlot,
  type TimerView,
} from '@pb/core';
import { roster as fullRoster } from '../../lib/roster';

const ruleset: Ruleset = { ...communityCupFinals, timer: { defaultSec: 60 } };
const roster: Roster = snapshotRoster(fullRoster, ruleset);
const plan = drawRandomPlan(ruleset, seededRng(7));
const NOW = Date.now();
const STARTED = NOW - 8 * 60_000;

type Step = 'auto' | { sub: TeamSlot; choice: 0 | 1 };

/** Drive the draft with deterministic choices. */
function run(steps: Step[]): { state: DraftState; log: DraftLog } {
  let log: DraftLog = { actions: [], submissions: {} };
  let state = replay(ruleset, plan, log, STARTED);
  let at = STARTED;
  for (const s of steps) {
    at += 25_000;
    const p = state.pending;
    if (!p) break;
    let r;
    if (s !== 'auto') r = applySubmission(ruleset, plan, log, STARTED, s.sub, { choice: s.choice, byStaff: false, at });
    else if (p.type === 'select') {
      // Spread choices across the pool so the board looks realistic.
      const k = state.available[(state.bans.length * 3 + 1) % state.available.length]!;
      r = applyAction(ruleset, plan, log, STARTED, { action: { kind: 'select', killer: k }, team: p.team, byStaff: false, at });
    } else if (p.type === 'chooseFirst') r = applyAction(ruleset, plan, log, STARTED, { action: { kind: 'chooseFirst', team: 'team1' }, team: p.team, byStaff: false, at });
    else if (p.type === 'selectMap') r = applyAction(ruleset, plan, log, STARTED, { action: { kind: 'selectMap', map: p.options[0]! }, team: p.team, byStaff: false, at });
    else if (p.type === 'chooseSide') r = applyAction(ruleset, plan, log, STARTED, { action: { kind: 'chooseSide', team: p.team }, team: p.team, byStaff: false, at });
    else throw new Error('rights need an explicit submission');
    if (!r.ok) throw new Error(`mock step failed: ${r.error}`);
    log = r.log;
    state = r.state;
  }
  return { state, log };
}

const rep = (n: number): Step[] => Array.from({ length: n }, () => 'auto' as const);
const RIGHTS: Step[] = [
  { sub: 'team1', choice: 0 },
  { sub: 'team2', choice: 0 },
];

const S = {
  rightsPending: run([{ sub: 'team1', choice: 0 }]).state,
  chooseFirst: run(RIGHTS).state,
  /** chooseFirst done + 4 bans: team1 (First) bans again (second consecutive action). */
  midBans: run([...RIGHTS, ...rep(5)]).state,
  secondaryChoice: run([...RIGHTS, ...rep(13)]).state,
  complete: run([...RIGHTS, ...rep(40)]).state,
};

const P = (id: string, name: string, team: TeamSlot | null, connected = true, role: ParticipantView['role'] = 'member'): ParticipantView => ({
  id,
  name,
  role,
  team,
  connected,
});

const participants: ParticipantView[] = [
  P('p1', 'Aki', 'team1'),
  P('p2', 'Ren', 'team1'),
  P('p3', 'Mio', 'team1', false),
  P('p4', 'そら', 'team2'),
  P('p5', 'Kai', 'team2'),
  P('p6', 'Yuu', 'team2'),
  P('p7', 'Hana_the_long_display_name', 'team2'),
  P('s1', 'Staff Shena', null, true, 'staff'),
];

const baseConfig: RoomConfig = {
  title: 'Community Cup 01 — Semifinal A',
  teamNames: ['Fog Walkers', '黒霧ゲーミング'],
  mode: 'staffed',
  startMode: 'staff',
  joinMode: 'perTeam',
  captainGraceSec: 60,
};

const links = {
  manage: `${location.origin}/r/MOCKROOMID000000000000/join#t=${'a'.repeat(64)}`,
  team1: `${location.origin}/r/MOCKROOMID000000000000/join#t=${'b'.repeat(64)}`,
  team2: `${location.origin}/r/MOCKROOMID000000000000/join#t=${'c'.repeat(64)}`,
};

const noTimer: TimerView = { durationMs: null, deadline: null, pausedRemainingMs: null, paused: false, pausedReason: null, expired: false };
const running = (ms: number): TimerView => ({ durationMs: 60_000, deadline: NOW + ms, pausedRemainingMs: null, paused: false, pausedReason: null, expired: false });

function history(state: DraftState | null, extra: RoomHistoryEntry[] = []): RoomHistoryEntry[] {
  const h: RoomHistoryEntry[] = [{ at: STARTED, type: 'started', forced: false }];
  for (const e of state?.history ?? []) h.push({ at: e.at, type: 'draft', entry: e });
  return [...h, ...extra].sort((a, b) => a.at - b.at);
}

interface Opts {
  me: string;
  status?: RoomView['status'];
  state?: DraftState | null;
  config?: Partial<RoomConfig>;
  tentative?: string | null;
  timer?: TimerView;
  undoRequest?: RoomView['undoRequest'];
  abandonRequest?: RoomView['abandonRequest'];
  paused?: boolean;
  ready?: [boolean, boolean];
  captains?: [string | null, string | null];
  team1Away?: boolean;
  confirmed?: RoomView['finalize']['confirmed'];
  showLinks?: boolean;
  resultId?: string | null;
  participants?: ParticipantView[];
  extraHistory?: RoomHistoryEntry[];
}

function view(o: Opts): RoomView {
  const ps = (o.participants ?? participants).map((p) => (o.team1Away && p.id === 'p1' ? { ...p, connected: false } : p));
  const meP = ps.find((p) => p.id === o.me)!;
  const config = { ...baseConfig, ...o.config };
  const captains = o.captains ?? ['p1', 'p4'];
  const state = o.state === undefined ? null : o.state;
  const myTeam = meP.team;
  const captainName = (id: string | null) => ps.find((p) => p.id === id)?.name ?? null;
  const names = currentTeamNames(config, [captainName(captains[0]), captainName(captains[1])]);
  const status = o.status ?? (state ? (state.status === 'complete' ? 'complete' : 'drafting') : 'lobby');
  return {
    roomId: 'MOCKROOMID000000000000',
    revision: 42,
    serverNow: Date.now(),
    me: { participantId: meP.id, name: meP.name, role: meP.role, team: myTeam, isCaptain: captains.includes(meP.id) },
    config,
    ruleset,
    roster,
    status,
    createdAt: STARTED - 600_000,
    startedAt: state ? STARTED : null,
    completedAt: status === 'complete' || status === 'finalized' ? NOW - 30_000 : null,
    expiresAt: status === 'abandoned' ? NOW + 3600_000 - 30_000 : NOW + 24 * 3600_000,
    participants: ps,
    teams: [
      {
        slot: 'team1',
        name: names[0],
        captainId: captains[0],
        ready: o.ready?.[0] ?? false,
        captainDisconnectedAt: o.team1Away ? NOW - 20_000 : null,
        claimableAt: o.team1Away ? NOW + 40_000 : null,
      },
      { slot: 'team2', name: names[1], captainId: captains[1], ready: o.ready?.[1] ?? false, captainDisconnectedAt: null, claimableAt: null },
    ],
    draft: state ? draftViewFor(state, meP.role === 'member' ? myTeam : null) : null,
    tentative: o.tentative ?? null,
    tentativeMap: null,
    undoRequest: o.undoRequest ?? null,
    abandonRequest: o.abandonRequest ?? null,
    abandonedAt: status === 'abandoned' ? NOW - 30_000 : null,
    paused: o.paused ?? false,
    timer: o.timer ?? (state && status === 'drafting' ? running(43_000) : noTimer),
    finalize: {
      requires: config.mode === 'staffed' ? 'staff' : 'captains',
      confirmed: o.confirmed ?? { team1: false, team2: false, staff: false },
    },
    history: history(state, o.extraHistory),
    links: o.showLinks ? (config.joinMode === 'open' ? { manage: links.manage, open: links.team1 } : links) : null,
    resultId: o.resultId ?? null,
  };
}

/** A 1v1 room: each side is one player, called by their name. */
const playerRoom: Partial<RoomConfig> = { sideNames: 'player', maxTeamMembers: 1, joinMode: 'open', mode: 'selfService', startMode: 'auto' };
const players = [P('p1', 'Aki', 'team1'), P('p4', 'そら', 'team2')];

const tentativeOf = (st: DraftState) => st.available[2] ?? null;

export const MOCK_VIEWS: Record<string, () => RoomView> = {
  lobby: () => view({ me: 'p1', ready: [false, true] }),
  'lobby-staff': () => view({ me: 's1', ready: [true, false], showLinks: true }),
  'lobby-open': () =>
    view({
      me: 'p8',
      config: { joinMode: 'open', mode: 'selfService', startMode: 'auto' },
      participants: [...participants.filter((p) => p.role === 'member'), P('p8', 'Newcomer', null), P('p9', 'Lurker', null, false)],
    }),
  'lobby-unnamed': () => view({ me: 'p1', config: { sideNames: 'captain', teamNames: ['', '黒霧ゲーミング'] } }),
  'lobby-player': () => view({ me: 'p1', config: playerRoom, participants: players, ready: [false, true] }),
  'lobby-player-alone': () => view({ me: 'p1', config: playerRoom, participants: players.slice(0, 1), captains: ['p1', null] }),
  'lobby-player-unassigned': () =>
    view({ me: 'p8', config: playerRoom, participants: [...players.slice(0, 1), P('p8', 'Newcomer', null)], captains: ['p1', null] }),
  'lobby-organizer': () =>
    view({
      me: 'o1',
      config: { mode: 'selfService', startMode: 'auto' },
      participants: [...participants.filter((p) => p.role === 'member'), P('o1', 'Organizer', null, true, 'organizer')],
      showLinks: true,
      ready: [true, true],
    }),
  'draft-captain': () => view({ me: 'p1', state: S.midBans, tentative: tentativeOf(S.midBans) }),
  'draft-teammate': () => view({ me: 'p2', state: S.midBans, tentative: tentativeOf(S.midBans) }),
  'draft-opponent': () => view({ me: 'p4', state: S.midBans, undoRequest: { team: 'team1', at: NOW - 5000 } }),
  'draft-requester': () => view({ me: 'p1', state: S.midBans, undoRequest: { team: 'team1', at: NOW - 5000 } }),
  'draft-staff': () => view({ me: 's1', state: S.midBans, showLinks: true }),
  'draft-player': () => view({ me: 'p1', state: S.midBans, config: playerRoom, participants: players }),
  'draft-player-staff': () =>
    view({
      me: 's1',
      state: S.midBans,
      config: { ...playerRoom, mode: 'staffed' },
      participants: [...players, P('s1', 'Staff Shena', null, true, 'staff')],
      team1Away: true,
      showLinks: true,
    }),
  'abandon-opponent': () =>
    view({ me: 'p4', state: S.midBans, config: { mode: 'selfService', startMode: 'auto' }, abandonRequest: { team: 'team1', at: NOW - 5000 } }),
  'abandon-requester': () =>
    view({ me: 'p1', state: S.midBans, config: { mode: 'selfService', startMode: 'auto' }, abandonRequest: { team: 'team1', at: NOW - 5000 } }),
  abandoned: () =>
    view({
      me: 'p4',
      state: S.midBans,
      status: 'abandoned',
      config: { mode: 'selfService', startMode: 'auto' },
      extraHistory: [
        { at: NOW - 40_000, type: 'abandonRequested', team: 'team1' },
        { at: NOW - 30_000, type: 'abandoned', requestedBy: 'team1', approvedBy: 'team2', byStaff: false },
      ],
    }),
  'draft-paused': () =>
    view({
      me: 's1',
      state: S.midBans,
      paused: true,
      timer: { durationMs: 60_000, deadline: null, pausedRemainingMs: 31_000, paused: true, pausedReason: 'staff', expired: false },
      showLinks: true,
    }),
  'draft-captain-away': () =>
    view({
      me: 'p2',
      state: S.midBans,
      team1Away: true,
      timer: { durationMs: 60_000, deadline: null, pausedRemainingMs: 22_000, paused: true, pausedReason: 'captainDisconnected', expired: false },
    }),
  'draft-timeup': () =>
    view({ me: 'p4', state: S.midBans, timer: { durationMs: 60_000, deadline: null, pausedRemainingMs: null, paused: false, pausedReason: null, expired: true } }),
  'draft-warn': () => view({ me: 'p1', state: S.midBans, timer: running(8_000) }),
  rights: () => view({ me: 'p4', state: S.rightsPending, config: { mode: 'selfService', startMode: 'auto' } }),
  'rights-submitted': () => view({ me: 'p1', state: S.rightsPending, config: { mode: 'selfService', startMode: 'auto' } }),
  'rights-staff': () => view({ me: 's1', state: S.rightsPending }),
  'choose-first': () => view({ me: 'p1', state: S.chooseFirst }),
  'secondary-choice': () => view({ me: 'p1', state: S.secondaryChoice }),
  complete: () => view({ me: 'p1', state: S.complete, config: { mode: 'selfService', startMode: 'auto' }, confirmed: { team1: false, team2: true, staff: false } }),
  'complete-staff': () => view({ me: 's1', state: S.complete, showLinks: true }),
  finalized: () =>
    view({
      me: 'p4',
      state: S.complete,
      status: 'finalized',
      resultId: 'MOCKRESULT000000000000',
      confirmed: { team1: false, team2: false, staff: true },
      extraHistory: [
        { at: NOW - 20_000, type: 'finalizeConfirmed', by: 'staff' },
        { at: NOW - 19_000, type: 'finalized' },
      ],
    }),
};

export function mockResult(): ResultDoc {
  const st = S.complete;
  const extra: RoomHistoryEntry[] = [
    { at: STARTED + 100_000, type: 'paused' },
    { at: STARTED + 130_000, type: 'resumed' },
    { at: NOW - 20_000, type: 'finalizeConfirmed', by: 'staff' },
    { at: NOW - 19_000, type: 'finalized' },
  ];
  return {
    resultId: 'MOCKRESULT000000000000',
    roomTitle: baseConfig.title,
    teamNames: baseConfig.teamNames,
    startedAt: STARTED,
    completedAt: NOW - 19_000,
    expiresAt: NOW + 30 * 24 * 3600_000,
    ruleset,
    roster,
    sets: st.sets,
    history: history(st, extra),
  };
}
