// Draft engine contract. Pure, deterministic, no I/O: the same (ruleset, random plan, log) always
// replays to the same state. The room stores the log; the state is recomputed by `replay`.
//
// Implementation lives in ./engine/*. This file holds the types every module shares.
import type { Role, Ruleset, TeamSlot } from './ruleset';

// ---------------------------------------------------------------------------------------------
// Randomness. Drawn once when the draft starts (and again on a staff restart). Stored server-side
// only and never sent to clients: results become visible only when the draft reaches them.
// ---------------------------------------------------------------------------------------------

/**
 * Keys (all derivable from the ruleset, so every key is drawn up front, used or not):
 * - tosses[`phase:<phaseId>:first`]    winner is First           (FirstSource toss)
 * - tosses[`phase:<phaseId>:chooser`]  winner chooses First      (FirstSource choice, chooser toss)
 * - tosses[`rights:<blockId>:clash`]   winner gets the clashed right (clash toss, or resubmit's 2nd clash)
 * - tosses[`side:<setIndex>`]          winner starts on killer   (SideRule toss), setIndex 0-based
 * - banOrders[`phase:<phaseId>:step:<stepIndex>`]  a shuffled copy of the whole pool; a random ban
 *   takes the first killer in this order that is still available. Undo then redo of earlier steps
 *   therefore reuses the same outcome whenever possible. stepIndex counts repeats (see phaseSteps).
 */
export interface RandomPlan {
  tosses: Record<string, TeamSlot>;
  banOrders: Record<string, string[]>;
}

// ---------------------------------------------------------------------------------------------
// Log: what the room persists. Undo is applied by the room before replay (undone actions are
// simply absent from `actions`); history of undos is kept by the room, not here.
// ---------------------------------------------------------------------------------------------

export type DraftAction =
  /** Ban or pick the given killer (which one depends on the pending step). */
  | { kind: 'select'; killer: string }
  /** The chooser decides which team is First in the pending phase. */
  | { kind: 'chooseFirst'; team: TeamSlot }
  /** The chooser decides which team starts on killer in the pending set. */
  | { kind: 'chooseSide'; team: TeamSlot }
  /** Ban or pick a map in the pending set's map draft (which one depends on the pending step). */
  | { kind: 'selectMap'; map: string }
  /**
   * Staff only, once every step is done: replace a set's killer (must be unused) and/or killer-first team.
   * A new killer with several maps reopens that set's map draft (and the draft with it).
   */
  | { kind: 'override'; setIndex: number; killer?: string; killerFirst?: TeamSlot };

export interface DraftActionRecord {
  action: DraftAction;
  /** The team the action counts for. null only for staff overrides. */
  team: TeamSlot | null;
  /** Entered by staff on behalf of the team (or a staff override). */
  byStaff: boolean;
  /** Server time (ms). */
  at: number;
}

/** One private rights request: index 0 or 1 into the rights block's `rights` tuple. */
export interface Submission {
  choice: 0 | 1;
  byStaff: boolean;
  at: number;
}

/** One team's acknowledgement of a coin toss result. */
export interface TossConfirm {
  byStaff: boolean;
  at: number;
}

export interface DraftLog {
  actions: DraftActionRecord[];
  /**
   * Rights requests, keyed `<blockId>:<round>` (round 1, or 2 after a resubmit clash).
   * Never undone: once both requests are revealed they stay, and the block is replayed from them.
   */
  submissions: Record<string, Partial<Record<TeamSlot, Submission>>>;
  /**
   * Killers taken by random bans once revealed, keyed by `phase:<phaseId>:step:<stepIndex>`.
   * Never undone (like submissions): replay reuses them, and no team may select such a killer
   * earlier in the draft, so undo can never change a revealed random result.
   */
  randomBans?: Record<string, string>;
  /**
   * Each team's confirmation of a coin toss result, keyed by the toss key (see RandomPlan). The draft
   * waits after every toss until both teams have confirmed it. Never undone: a toss is drawn once, so
   * undo then redo reaches the same, already confirmed result. Absent in drafts started before
   * confirmations existed: their tosses need none.
   */
  tossConfirms?: Record<string, Partial<Record<TeamSlot, TossConfirm>>>;
}

// ---------------------------------------------------------------------------------------------
// State produced by replay. It contains hidden information (unrevealed submissions): use
// `draftViewFor` before sending anything to a client.
// ---------------------------------------------------------------------------------------------

export type PendingItem =
  | {
      type: 'select';
      kind: 'ban' | 'pick';
      team: TeamSlot;
      phaseId: string;
      stepIndex: number;
      /** For picks: the set this pick fills (0-based). */
      setIndex?: number;
    }
  | { type: 'chooseFirst'; team: TeamSlot; phaseId: string }
  | { type: 'chooseSide'; team: TeamSlot; setIndex: number }
  | {
      /** A step of a set's map draft. */
      type: 'selectMap';
      kind: 'ban' | 'pick';
      team: TeamSlot;
      setIndex: number;
      /** Position in this set's map draft, from 0. */
      stepIndex: number;
      /** The maps still to choose from. */
      options: string[];
      /** The running phase, when the map follows its killer at once. */
      phaseId?: string;
      /** Staff changed the set's killer after the draft: only this set's map is drafted again. */
      redraft?: true;
    }
  | {
      type: 'rights';
      blockId: string;
      round: 1 | 2;
      /** Which teams have submitted (values hidden). */
      submitted: Record<TeamSlot, boolean>;
    }
  | {
      /** A coin toss result waits for both teams to confirm it (no timer runs meanwhile). */
      type: 'confirmToss';
      key: string;
      purpose: TossPurpose;
      winner: TeamSlot;
      confirmed: Record<TeamSlot, boolean>;
    };

export interface SetMapDraft {
  /** The killer's maps when the map draft was set up. */
  candidates: string[];
  bans: { map: string; by: TeamSlot }[];
  /** Who picked the map; null while open, or when it was the last one left. */
  pickedBy: TeamSlot | null;
}

export interface DraftSet {
  index: number;
  killer: string | null;
  /** Team credited with the killer; null for random-free "none" credit or not yet determined. */
  pickedBy: TeamSlot | null;
  /** From ruleset.killerMaps; null when the killer has no map, or while its map draft is open. */
  map: string | null;
  /** The set's map draft; only for killers with several maps. Open while `map` is null. */
  mapDraft?: SetMapDraft;
  /** Team that starts on killer; null until resolved. */
  killerFirst: TeamSlot | null;
  /** True if staff overrode this set. */
  overridden: boolean;
}

export interface BanRecord {
  killer: string;
  /** null for random bans. */
  by: TeamSlot | null;
  phaseId: string;
  stepIndex: number;
}

export interface RightsResult {
  blockId: string;
  /** Revealed requests per round (index into the block's rights). */
  rounds: { round: 1 | 2; requests: Record<TeamSlot, 0 | 1> }[];
  /** holders[i] = team holding rights[i]. */
  holders: [TeamSlot, TeamSlot];
  resolvedBy: 'distinct' | 'toss' | 'priority';
  /** Toss winner, when resolvedBy is toss. */
  tossWinner?: TeamSlot;
}

export type TossPurpose = 'phaseFirst' | 'phaseChooser' | 'rightsClash' | 'side';

/** Public, chronological draft history. Only revealed information. */
export type DraftHistoryEntry = { at: number; byStaff: boolean } & (
  | { type: 'toss'; purpose: TossPurpose; key: string; winner: TeamSlot }
  | { type: 'first'; phaseId: string; team: TeamSlot; via: 'team' | 'toss' | 'choice' | 'right' | 'phase'; chooser?: TeamSlot }
  | { type: 'rightsRevealed'; blockId: string; round: 1 | 2; requests: Record<TeamSlot, 0 | 1> }
  | { type: 'rightsResolved'; blockId: string; holders: [TeamSlot, TeamSlot]; resolvedBy: RightsResult['resolvedBy'] }
  | { type: 'ban'; killer: string; team: TeamSlot | null; random: boolean; phaseId: string; stepIndex: number }
  | { type: 'pick'; killer: string; team: TeamSlot; setIndex: number; phaseId: string; stepIndex: number }
  | { type: 'lastKiller'; killer: string; team: TeamSlot | null; setIndex: number; phaseId: string; stepIndex: number }
  | { type: 'mapBan' | 'mapPick'; map: string; team: TeamSlot; setIndex: number; killer: string }
  /** Bans left one map, which settled the set. */
  | { type: 'mapAuto'; map: string; setIndex: number; killer: string }
  | { type: 'side'; setIndex: number; killerFirst: TeamSlot; via: 'picker' | 'opponent' | 'toss' | 'choice'; chooser?: TeamSlot }
  | { type: 'override'; setIndex: number; killer?: string; previousKiller?: string; killerFirst?: TeamSlot }
);

export interface DraftState {
  status: 'inProgress' | 'complete';
  /** The next thing that needs a team (or both teams). null when complete. */
  pending: PendingItem | null;
  /** First team per phase that has been entered (and resolved). */
  phaseFirst: Record<string, TeamSlot>;
  rights: Record<string, RightsResult>;
  bans: BanRecord[];
  sets: DraftSet[];
  /** Killers still available, in ruleset pool order. */
  available: string[];
  history: DraftHistoryEntry[];
  /** Number of records from `log.actions` consumed (== actions.length when replay succeeds). */
  actionsApplied: number;
  /** Raw submissions of the pending rights round (HIDDEN; strip with draftViewFor). */
  hiddenSubmissions: Partial<Record<TeamSlot, 0 | 1>>;
}

/** What a client may see. `mySubmission` only for the viewer's own team. */
export type DraftView = Omit<DraftState, 'hiddenSubmissions'> & {
  mySubmission: 0 | 1 | null;
};

export type ActionError =
  | 'not_in_progress'
  | 'wrong_pending'
  | 'wrong_team'
  | 'unknown_killer'
  | 'unavailable_killer'
  | 'unavailable_map'
  | 'bad_set_index'
  | 'not_complete'
  | 'already_submitted'
  | 'bad_choice';

/** The team (if any) whose captain acts next; both teams for rights and toss confirmations. */
export function actingTeams(p: PendingItem | null): TeamSlot[] {
  if (!p) return [];
  if (p.type === 'rights') return (['team1', 'team2'] as const).filter((t) => !p.submitted[t]);
  if (p.type === 'confirmToss') return (['team1', 'team2'] as const).filter((t) => !p.confirmed[t]);
  return [p.team];
}

/** Stable identity of the pending item; changes exactly when the turn changes (timer reset). */
export function pendingKey(p: PendingItem | null): string {
  if (!p) return 'none';
  switch (p.type) {
    case 'select':
      return `select:${p.phaseId}:${p.stepIndex}`;
    case 'chooseFirst':
      return `first:${p.phaseId}`;
    case 'chooseSide':
      return `side:${p.setIndex}`;
    case 'selectMap':
      return `map:${p.setIndex}:${p.stepIndex}`;
    case 'rights':
      return `rights:${p.blockId}:${p.round}`;
    case 'confirmToss':
      return `toss:${p.key}`;
  }
}

/** Resolve a phase role to a team, given the phase's First team. */
export const roleTeam = (first: TeamSlot, role: Role): TeamSlot =>
  role === 'first' ? first : first === 'team1' ? 'team2' : 'team1';

export type { Ruleset };
