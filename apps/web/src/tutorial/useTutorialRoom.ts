// Local, browser-only practice room powered by the real @pb/core rules engine.
// No server calls, no Turnstile, and an automated opponent bot that responds in real time.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyAction,
  applyTossConfirm,
  buildSimpleRuleset,
  draftViewFor,
  drawRandomPlan,
  LIFETIME_MS,
  replay,
  ROOM_LIMITS,
  snapshotRoster,
  undoLast,
  type Command,
  type DraftHistoryEntry,
  type DraftLog,
  type DraftState,
  type ParticipantView,
  type RandomPlan,
  type ResultDoc,
  type RoomConfig,
  type RoomHistoryEntry,
  type RoomStatus,
  type RoomView,
  type Ruleset,
  type TeamSlot,
  type TimerView,
} from '@pb/core';
import { useT } from '../i18n';
import { roster as fullRoster } from '../lib/roster';
import type { SendFn } from '../room/useRoom';

/** Seven recognizable killers: 1 ban each -> 1 pick each -> 1 extra ban each -> 1 killer left for Set 3. */
const TUTORIAL_POOL = [
  'the-trapper',
  'the-wraith',
  'the-hillbilly',
  'the-nurse',
  'the-blight',
  'the-spirit',
  'the-mastermind',
];

const TUTORIAL_PRESET = buildSimpleRuleset({
  name: 'Practice BO3',
  pool: TUTORIAL_POOL,
  bansPerTeam: 1,
  setCount: 3,
  order: 'alternating',
});
/** Starting sides are left out, as in a new ruleset. */
const TUTORIAL_RULESET: Ruleset = { ...TUTORIAL_PRESET, sides: TUTORIAL_PRESET.sides.map(() => ({ type: 'none' })) };

const TUTORIAL_ROSTER = snapshotRoster(fullRoster, TUTORIAL_RULESET);

const NO_TIMER: TimerView = {
  durationMs: null,
  deadline: null,
  pausedRemainingMs: null,
  paused: false,
  pausedReason: null,
  expired: false,
};

const PRACTICE_ROOM_ID = 'PRACTICEROOM0000000000';
const PRACTICE_RESULT_ID = 'PRACTICERESULT00000000';

const BOT_DELAY = {
  tossConfirm: 1100,
  action: 950,
  undoApprove: 800,
  abandonApprove: 800,
  finalize: 700,
} as const;

interface SimState {
  revision: number;
  status: RoomStatus;
  createdAt: number;
  startedAt: number | null;
  completedAt: number | null;
  abandonedAt: number | null;
  team1Captain: string | null;
  ready: [boolean, boolean];
  plan: RandomPlan;
  log: DraftLog;
  draft: DraftState | null;
  tentative: string | null;
  undoRequest: { team: TeamSlot; at: number } | null;
  abandonRequest: { team: TeamSlot; at: number } | null;
  confirmed: { team1: boolean; team2: boolean; staff: boolean };
  history: RoomHistoryEntry[];
  /** Number of draft history entries already appended to `history`. */
  draftHistoryCount: number;
}

function createInitialSim(): SimState {
  const now = Date.now();
  return {
    revision: 1,
    status: 'lobby',
    createdAt: now,
    startedAt: null,
    completedAt: null,
    abandonedAt: null,
    team1Captain: null,
    // Opponent team is already ready so the player can start immediately after readying up.
    ready: [false, true],
    plan: drawRandomPlan(TUTORIAL_RULESET, Math.random),
    log: { actions: [], submissions: {}, tossConfirms: {} },
    draft: null,
    tentative: null,
    undoRequest: null,
    abandonRequest: null,
    confirmed: { team1: false, team2: false, staff: false },
    history: [],
    draftHistoryCount: 0,
  };
}

function appendDraftEntries(
  history: RoomHistoryEntry[],
  prevCount: number,
  draft: DraftState,
): { history: RoomHistoryEntry[]; count: number } {
  const next = draft.history.slice(prevCount);
  if (!next.length) return { history, count: prevCount };
  return {
    history: [...history, ...next.map((entry): RoomHistoryEntry => ({ at: entry.at, type: 'draft', entry }))],
    count: draft.history.length,
  };
}

function startDraft(sim: SimState, at: number): SimState {
  const draft = replay(TUTORIAL_RULESET, sim.plan, sim.log, at);
  const base: RoomHistoryEntry[] = [...sim.history, { at, type: 'started', forced: false }];
  const { history, count } = appendDraftEntries(base, 0, draft);
  const done = draft.status === 'complete';
  return {
    ...sim,
    revision: sim.revision + 1,
    status: done ? 'complete' : 'drafting',
    startedAt: at,
    completedAt: done ? at : null,
    draft,
    history,
    draftHistoryCount: count,
  };
}

function applyBotConfirmToss(sim: SimState, at: number): SimState {
  if (sim.status !== 'drafting' || !sim.draft || !sim.startedAt) return sim;
  const p = sim.draft.pending;
  if (!p || p.type !== 'confirmToss' || p.confirmed.team2) return sim;
  const res = applyTossConfirm(TUTORIAL_RULESET, sim.plan, sim.log, sim.startedAt, 'team2', { byStaff: false, at });
  if (!res.ok) return sim;
  const { history, count } = appendDraftEntries(sim.history, sim.draftHistoryCount, res.state);
  const done = res.state.status === 'complete';
  return {
    ...sim,
    revision: sim.revision + 1,
    log: res.log,
    draft: res.state,
    status: done ? 'complete' : 'drafting',
    completedAt: done ? at : sim.completedAt,
    history,
    draftHistoryCount: count,
  };
}

function applyBotSelect(sim: SimState, at: number): SimState {
  if (sim.status !== 'drafting' || !sim.draft || !sim.startedAt) return sim;
  const p = sim.draft.pending;
  if (!p || p.type !== 'select' || p.team !== 'team2') return sim;
  const avail = sim.draft.available;
  if (!avail.length) return sim;
  // Pick a deterministic-looking but varied killer from the remaining pool.
  const pickedCount = sim.draft.sets.filter((s) => s.killer !== null).length;
  const idx = (sim.draft.bans.length + pickedCount) % avail.length;
  const killer = avail[idx]!;
  const res = applyAction(TUTORIAL_RULESET, sim.plan, sim.log, sim.startedAt, {
    action: { kind: 'select', killer },
    team: 'team2',
    byStaff: false,
    at,
  });
  if (!res.ok) return sim;
  const { history, count } = appendDraftEntries(sim.history, sim.draftHistoryCount, res.state);
  const done = res.state.status === 'complete';
  return {
    ...sim,
    revision: sim.revision + 1,
    log: res.log,
    draft: res.state,
    tentative: null,
    undoRequest: null,
    status: done ? 'complete' : 'drafting',
    completedAt: done ? at : sim.completedAt,
    history,
    draftHistoryCount: count,
  };
}

function applyBotAcceptUndo(sim: SimState, at: number): SimState {
  if (!sim.undoRequest || !sim.draft || !sim.startedAt) return sim;
  const u = undoLast(sim.log);
  if (!u) return { ...sim, undoRequest: null };
  const prevHistory = sim.draft.history;
  const nextDraft = replay(TUTORIAL_RULESET, sim.plan, u.log, sim.startedAt);
  const undone: DraftHistoryEntry[] = prevHistory.slice(nextDraft.history.length);
  const undoEntry: RoomHistoryEntry = {
    at,
    type: 'undo',
    requestedBy: sim.undoRequest.team,
    approvedBy: 'team2',
    byStaff: false,
    undone,
  };
  return {
    ...sim,
    revision: sim.revision + 1,
    log: u.log,
    draft: nextDraft,
    status: 'drafting',
    completedAt: null,
    tentative: null,
    undoRequest: null,
    confirmed: { team1: false, team2: false, staff: false },
    history: [...sim.history, undoEntry],
    draftHistoryCount: nextDraft.history.length,
  };
}

function applyBotAcceptAbandon(sim: SimState, at: number): SimState {
  if (!sim.abandonRequest || (sim.status !== 'drafting' && sim.status !== 'complete')) return sim;
  const entry: RoomHistoryEntry = {
    at,
    type: 'abandoned',
    requestedBy: sim.abandonRequest.team,
    approvedBy: 'team2',
    byStaff: false,
  };
  return {
    ...sim,
    revision: sim.revision + 1,
    status: 'abandoned',
    abandonedAt: at,
    tentative: null,
    undoRequest: null,
    abandonRequest: null,
    history: [...sim.history, entry],
  };
}

function applyBotFinalize(sim: SimState, at: number): SimState {
  if (sim.status !== 'complete' || sim.confirmed.team2) return sim;
  const confirmed = { ...sim.confirmed, team2: true };
  const both = confirmed.team1 && confirmed.team2;
  const extra: RoomHistoryEntry[] = [{ at, type: 'finalizeConfirmed', by: 'team2' }];
  if (both) extra.push({ at, type: 'finalized' });
  return {
    ...sim,
    revision: sim.revision + 1,
    confirmed,
    status: both ? 'finalized' : 'complete',
    completedAt: both ? at : sim.completedAt,
    history: [...sim.history, ...extra],
  };
}

export function useTutorialRoom() {
  const t = useT();
  const [sim, setSim] = useState<SimState>(() => createInitialSim());
  const simRef = useRef(sim);
  simRef.current = sim;

  const reset = useCallback(() => {
    setSim(createInitialSim());
  }, []);

  // Localized names reflect language switches live without losing progress.
  const config = useMemo<RoomConfig>(
    () => ({
      title: t('tutorial.roomTitle'),
      teamNames: [t('tutorial.team1'), t('tutorial.team2')],
      sideNames: 'fixed',
      mode: 'selfService',
      startMode: 'auto',
      joinMode: 'perTeam',
      captainGraceSec: ROOM_LIMITS.captainGraceDefaultSec,
    }),
    [t],
  );

  const participants = useMemo<ParticipantView[]>(
    () => [
      { id: 'me', name: t('tutorial.playerYou'), role: 'member', team: 'team1', connected: true },
      { id: 'ally', name: t('tutorial.teammate'), role: 'member', team: 'team1', connected: true },
      { id: 'bot1', name: t('tutorial.opponentCaptain'), role: 'member', team: 'team2', connected: true },
      { id: 'bot2', name: t('tutorial.opponentMember'), role: 'member', team: 'team2', connected: true },
    ],
    [t],
  );

  const view = useMemo<RoomView>(() => {
    const now = Date.now();
    return {
      roomId: PRACTICE_ROOM_ID,
      revision: sim.revision,
      serverNow: now,
      me: {
        participantId: 'me',
        name: t('tutorial.playerYou'),
        role: 'member',
        team: 'team1',
        isCaptain: sim.team1Captain === 'me',
      },
      config,
      ruleset: TUTORIAL_RULESET,
      roster: TUTORIAL_ROSTER,
      status: sim.status,
      createdAt: sim.createdAt,
      startedAt: sim.startedAt,
      completedAt: sim.completedAt,
      expiresAt: sim.createdAt + LIFETIME_MS.inProgress,
      participants,
      teams: [
        {
          slot: 'team1',
          name: config.teamNames[0],
          captainId: sim.team1Captain,
          ready: sim.ready[0],
          captainDisconnectedAt: null,
          claimableAt: null,
        },
        {
          slot: 'team2',
          name: config.teamNames[1],
          captainId: 'bot1',
          ready: sim.ready[1],
          captainDisconnectedAt: null,
          claimableAt: null,
        },
      ],
      draft: sim.draft ? draftViewFor(sim.draft, 'team1') : null,
      tentative: sim.tentative,
      tentativeMap: null, // the tutorial's pool has no maps
      undoRequest: sim.undoRequest,
      abandonRequest: sim.abandonRequest,
      abandonedAt: sim.abandonedAt,
      paused: false,
      timer: NO_TIMER,
      finalize: { requires: 'captains', confirmed: sim.confirmed },
      history: sim.history,
      links: null,
      resultId: sim.status === 'finalized' ? PRACTICE_RESULT_ID : null,
    };
  }, [sim, config, participants, t]);

  const resultDoc = useMemo<ResultDoc | null>(() => {
    if (sim.status !== 'finalized' || !sim.draft || !sim.startedAt) return null;
    const completedAt = sim.completedAt ?? Date.now();
    return {
      resultId: PRACTICE_RESULT_ID,
      roomTitle: config.title,
      teamNames: config.teamNames,
      sideNames: config.sideNames,
      startedAt: sim.startedAt,
      completedAt,
      expiresAt: completedAt + LIFETIME_MS.result,
      ruleset: TUTORIAL_RULESET,
      roster: TUTORIAL_ROSTER,
      sets: sim.draft.sets,
      history: sim.history,
    };
  }, [sim, config]);

  // Bot automation: responds to toss confirmations, opponent turns, undo/abandon requests, and finalization.
  useEffect(() => {
    const p = sim.draft?.pending ?? null;

    if (sim.abandonRequest && (sim.status === 'drafting' || sim.status === 'complete')) {
      const id = window.setTimeout(() => setSim((s) => applyBotAcceptAbandon(s, Date.now())), BOT_DELAY.abandonApprove);
      return () => window.clearTimeout(id);
    }
    if (sim.undoRequest && (sim.status === 'drafting' || sim.status === 'complete')) {
      const id = window.setTimeout(() => setSim((s) => applyBotAcceptUndo(s, Date.now())), BOT_DELAY.undoApprove);
      return () => window.clearTimeout(id);
    }
    if (sim.status === 'drafting' && p?.type === 'confirmToss' && !p.confirmed.team2) {
      const id = window.setTimeout(() => setSim((s) => applyBotConfirmToss(s, Date.now())), BOT_DELAY.tossConfirm);
      return () => window.clearTimeout(id);
    }
    if (sim.status === 'drafting' && p?.type === 'select' && p.team === 'team2') {
      const id = window.setTimeout(() => setSim((s) => applyBotSelect(s, Date.now())), BOT_DELAY.action);
      return () => window.clearTimeout(id);
    }
    if (sim.status === 'complete' && !sim.confirmed.team2) {
      const id = window.setTimeout(() => setSim((s) => applyBotFinalize(s, Date.now())), BOT_DELAY.finalize);
      return () => window.clearTimeout(id);
    }
  }, [sim.status, sim.draft?.pending, sim.undoRequest, sim.abandonRequest, sim.confirmed.team2]);

  const send = useCallback<SendFn>(
    async (cmd: Command) => {
      const at = Date.now();
      const cur = simRef.current;

      switch (cmd.type) {
        case 'claimCaptain': {
          if (cur.team1Captain) return { ok: false, error: 'captain_present' };
          setSim((s) => ({
            ...s,
            revision: s.revision + 1,
            team1Captain: 'me',
            history: [...s.history, { at, type: 'captain', team: 'team1', participantName: t('tutorial.playerYou'), via: 'claim' }],
          }));
          return { ok: true };
        }
        case 'setReady': {
          if (cur.status !== 'lobby') return { ok: false, error: 'wrong_status' };
          if (cur.team1Captain !== 'me') return { ok: false, error: 'not_captain' };
          setSim((s) => {
            const next: SimState = { ...s, revision: s.revision + 1, ready: [cmd.ready, s.ready[1]] };
            return cmd.ready && next.ready[1] ? startDraft(next, at) : next;
          });
          return { ok: true };
        }
        case 'tentative': {
          if (cur.status !== 'drafting' || cur.team1Captain !== 'me') return { ok: true };
          setSim((s) => ({ ...s, tentative: cmd.killer }));
          return { ok: true };
        }
        case 'confirmToss': {
          if (cur.status !== 'drafting' || !cur.draft || !cur.startedAt) return { ok: false, error: 'wrong_status' };
          if (cur.team1Captain !== 'me') return { ok: false, error: 'not_captain' };
          const res = applyTossConfirm(TUTORIAL_RULESET, cur.plan, cur.log, cur.startedAt, 'team1', { byStaff: false, at });
          if (!res.ok) return { ok: false, error: `action_${res.error}` };
          setSim((s) => {
            if (!s.startedAt) return s;
            const r = applyTossConfirm(TUTORIAL_RULESET, s.plan, s.log, s.startedAt, 'team1', { byStaff: false, at });
            if (!r.ok) return s;
            const { history, count } = appendDraftEntries(s.history, s.draftHistoryCount, r.state);
            const done = r.state.status === 'complete';
            return {
              ...s,
              revision: s.revision + 1,
              log: r.log,
              draft: r.state,
              status: done ? 'complete' : 'drafting',
              completedAt: done ? at : s.completedAt,
              history,
              draftHistoryCount: count,
            };
          });
          return { ok: true };
        }
        case 'act': {
          if (cur.status !== 'drafting' || !cur.draft || !cur.startedAt) return { ok: false, error: 'wrong_status' };
          if (cur.team1Captain !== 'me') return { ok: false, error: 'not_captain' };
          const check = applyAction(TUTORIAL_RULESET, cur.plan, cur.log, cur.startedAt, {
            action: cmd.action,
            team: 'team1',
            byStaff: false,
            at,
          });
          if (!check.ok) return { ok: false, error: `action_${check.error}` };
          setSim((s) => {
            if (!s.startedAt) return s;
            const r = applyAction(TUTORIAL_RULESET, s.plan, s.log, s.startedAt, {
              action: cmd.action,
              team: 'team1',
              byStaff: false,
              at,
            });
            if (!r.ok) return s;
            const { history, count } = appendDraftEntries(s.history, s.draftHistoryCount, r.state);
            const done = r.state.status === 'complete';
            return {
              ...s,
              revision: s.revision + 1,
              log: r.log,
              draft: r.state,
              tentative: null,
              undoRequest: null,
              status: done ? 'complete' : 'drafting',
              completedAt: done ? at : s.completedAt,
              history,
              draftHistoryCount: count,
            };
          });
          return { ok: true };
        }
        case 'requestUndo': {
          if ((cur.status !== 'drafting' && cur.status !== 'complete') || !cur.log.actions.length) {
            return { ok: false, error: 'nothing_to_undo' };
          }
          if (cur.undoRequest) return { ok: false, error: 'undo_pending' };
          setSim((s) => ({
            ...s,
            revision: s.revision + 1,
            undoRequest: { team: 'team1', at },
            history: [...s.history, { at, type: 'undoRequested', team: 'team1' }],
          }));
          return { ok: true };
        }
        case 'cancelUndo': {
          if (!cur.undoRequest) return { ok: false, error: 'no_undo_request' };
          setSim((s) => ({ ...s, revision: s.revision + 1, undoRequest: null }));
          return { ok: true };
        }
        case 'requestAbandon': {
          if (cur.status !== 'drafting' && cur.status !== 'complete') return { ok: false, error: 'wrong_status' };
          if (cur.abandonRequest) return { ok: false, error: 'abandon_pending' };
          setSim((s) => ({
            ...s,
            revision: s.revision + 1,
            abandonRequest: { team: 'team1', at },
            history: [...s.history, { at, type: 'abandonRequested', team: 'team1' }],
          }));
          return { ok: true };
        }
        case 'cancelAbandon': {
          if (!cur.abandonRequest) return { ok: false, error: 'no_abandon_request' };
          setSim((s) => ({ ...s, revision: s.revision + 1, abandonRequest: null }));
          return { ok: true };
        }
        case 'confirmFinalize': {
          if (cur.status !== 'complete') return { ok: false, error: 'wrong_status' };
          if (cur.team1Captain !== 'me') return { ok: false, error: 'not_captain' };
          setSim((s) => {
            if (s.status !== 'complete' || s.confirmed.team1) return s;
            const confirmed = { ...s.confirmed, team1: true };
            const both = confirmed.team1 && confirmed.team2;
            const extra: RoomHistoryEntry[] = [{ at, type: 'finalizeConfirmed', by: 'team1' }];
            if (both) extra.push({ at, type: 'finalized' });
            return {
              ...s,
              revision: s.revision + 1,
              confirmed,
              status: both ? 'finalized' : 'complete',
              completedAt: both ? at : s.completedAt,
              history: [...s.history, ...extra],
            };
          });
          return { ok: true };
        }
        default:
          return { ok: false, error: 'forbidden' };
      }
    },
    [t],
  );

  return { view, resultDoc, send, reset };
}
