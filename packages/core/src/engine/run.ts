// Running a draft: random plan, replay, actions, undo, per-viewer view, timers.
import { phaseSteps, type Ruleset, type TeamSlot } from '../ruleset';
import type { DraftActionRecord, DraftLog, DraftState, DraftView, RandomPlan, Submission, TossConfirm } from '../draft';
import { DraftMachine, isTeam } from './machine';
import { banOrderKey, own, phaseChooserKey, phaseFirstKey, rightsClashKey, sideKey, submissionKey } from './util';
import type { ApplyResult } from './types';

const coin = (rng: () => number): TeamSlot => (rng() < 0.5 ? 'team1' : 'team2');

export function drawRandomPlan(r: Ruleset, rng: () => number): RandomPlan {
  const tosses: Record<string, TeamSlot> = {};
  const banOrders: Record<string, string[]> = {};
  for (const b of r.blocks) {
    if (b.type === 'rights') {
      if (b.clash.type === 'toss' || b.clash.type === 'resubmit') tosses[rightsClashKey(b.id)] = coin(rng);
      continue;
    }
    if (b.first.type === 'toss') tosses[phaseFirstKey(b.id)] = coin(rng);
    if (b.first.type === 'choice' && b.first.chooser.type === 'toss') tosses[phaseChooserKey(b.id)] = coin(rng);
    phaseSteps(b).forEach((s, i) => {
      if (s.type !== 'randomBan') return;
      const order = [...r.pool];
      for (let j = order.length - 1; j > 0; j--) {
        const k = Math.floor(rng() * (j + 1));
        [order[j], order[k]] = [order[k]!, order[j]!];
      }
      banOrders[banOrderKey(b.id, i)] = order;
    });
  }
  for (let i = 0; i < r.setCount; i++) {
    if (r.sides[i]?.type === 'toss') tosses[sideKey(i)] = coin(rng);
  }
  return { tosses, banOrders };
}

export function replay(r: Ruleset, plan: RandomPlan, log: DraftLog, startedAt: number): DraftState {
  return new DraftMachine(r, plan, log, startedAt).run().finish();
}

export function applyAction(
  r: Ruleset,
  plan: RandomPlan,
  log: DraftLog,
  startedAt: number,
  record: DraftActionRecord,
): ApplyResult {
  const m = new DraftMachine(r, plan, log, startedAt).run();
  const error = m.check(record);
  if (error) return { ok: false, error };
  const next: DraftLog = { ...log, actions: [...log.actions, record] };
  return withRevealed(r, plan, next, startedAt);
}

/**
 * Record every random ban the new state has revealed, so undo can never change it, and return the
 * result. Replaying with the recorded bans gives the same state (they are what replay just chose).
 */
function withRevealed(r: Ruleset, plan: RandomPlan, log: DraftLog, startedAt: number): ApplyResult {
  const state = replay(r, plan, log, startedAt);
  const randomBans = { ...(log.randomBans ?? {}) };
  let added = false;
  for (const b of state.bans) {
    if (b.by !== null) continue;
    const key = banOrderKey(b.phaseId, b.stepIndex);
    if (own(randomBans, key) === undefined) {
      randomBans[key] = b.killer;
      added = true;
    }
  }
  return added ? { ok: true, log: { ...log, randomBans }, state } : { ok: true, log, state };
}

export function applySubmission(
  r: Ruleset,
  plan: RandomPlan,
  log: DraftLog,
  startedAt: number,
  team: TeamSlot,
  submission: Submission,
): ApplyResult {
  const state = replay(r, plan, log, startedAt);
  if (state.status === 'complete') return { ok: false, error: 'not_in_progress' };
  const p = state.pending;
  if (!p || p.type !== 'rights') return { ok: false, error: 'wrong_pending' };
  if (!isTeam(team)) return { ok: false, error: 'wrong_team' };
  if (submission.choice !== 0 && submission.choice !== 1) return { ok: false, error: 'bad_choice' };
  if (p.submitted[team]) return { ok: false, error: 'already_submitted' };
  const key = submissionKey(p.blockId, p.round);
  const next: DraftLog = {
    ...log,
    submissions: { ...log.submissions, [key]: { ...(own(log.submissions, key) ?? {}), [team]: { ...submission } } },
  };
  return withRevealed(r, plan, next, startedAt);
}

/** Store one team's confirmation of the pending coin toss result. */
export function applyTossConfirm(
  r: Ruleset,
  plan: RandomPlan,
  log: DraftLog,
  startedAt: number,
  team: TeamSlot,
  confirm: TossConfirm,
): ApplyResult {
  const state = replay(r, plan, log, startedAt);
  if (state.status === 'complete') return { ok: false, error: 'not_in_progress' };
  const p = state.pending;
  if (!p || p.type !== 'confirmToss') return { ok: false, error: 'wrong_pending' };
  if (!isTeam(team)) return { ok: false, error: 'wrong_team' };
  if (p.confirmed[team]) return { ok: false, error: 'already_submitted' };
  const all = log.tossConfirms ?? {};
  const next: DraftLog = {
    ...log,
    tossConfirms: { ...all, [p.key]: { ...(own(all, p.key) ?? {}), [team]: { ...confirm } } },
  };
  return withRevealed(r, plan, next, startedAt);
}

export function undoLast(log: DraftLog): { log: DraftLog; removed: DraftActionRecord } | null {
  const removed = log.actions[log.actions.length - 1];
  if (!removed) return null;
  return { log: { ...log, actions: log.actions.slice(0, -1) }, removed };
}

export function draftViewFor(state: DraftState, viewerTeam: TeamSlot | null): DraftView {
  const { hiddenSubmissions, ...rest } = state;
  return { ...rest, mySubmission: viewerTeam ? (hiddenSubmissions[viewerTeam] ?? null) : null };
}

export function timerFor(r: Ruleset, state: DraftState): number | null {
  const p = state.pending;
  if (!p || p.type === 'confirmToss') return null;
  if (p.type === 'select' || p.type === 'chooseFirst' || (p.type === 'selectMap' && p.phaseId !== undefined)) {
    const phase = r.blocks.find((b) => b.type === 'phase' && b.id === p.phaseId);
    if (phase && phase.type === 'phase' && phase.timerSec !== undefined) return phase.timerSec;
  }
  return r.timer.defaultSec;
}
