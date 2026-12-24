// The draft state machine. `replay` folds a log over it; applyAction/applySubmission reuse it.
import { mapRuleOf, mapsOf, mapStepAt, mapTiming, otherTeam, stepAt, stepCount, type PhaseBlock, type RightsBlock, type Ruleset, type TeamSlot } from '../ruleset';
import {
  roleTeam,
  type ActionError,
  type DraftActionRecord,
  type DraftHistoryEntry,
  type DraftLog,
  type DraftSet,
  type DraftState,
  type RandomPlan,
  type RightsResult,
  type Submission,
  type TossPurpose,
} from '../draft';
import { banOrderKey, findRightFor, own, phaseChooserKey, phaseFirstKey, rightsClashKey, sideKey, submissionKey } from './util';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type HistoryBody = DistributiveOmit<DraftHistoryEntry, 'at' | 'byStaff'>;

export const isTeam = (t: unknown): t is TeamSlot => t === 'team1' || t === 'team2';
const validSubmission = (s: Submission | undefined): s is Submission => !!s && (s.choice === 0 || s.choice === 1);

interface Cursor {
  block: number;
  step: number;
  /** First of the current phase is resolved. */
  entered: boolean;
  /** Current round of the current rights block. */
  round: 1 | 2;
  rounds: RightsResult['rounds'];
  /** Next set whose side is resolved after all blocks. */
  side: number;
}

export class DraftMachine {
  readonly state: DraftState;
  private readonly cur: Cursor = { block: 0, step: 0, entered: false, round: 1, rounds: [], side: 0 };
  private readonly used = new Set<string>();
  /** Killers already revealed by a random ban (log.randomBans): never selectable by a team. */
  private readonly reserved: Set<string>;
  private readonly poolSet: Set<string>;
  /** Time and actor of the cause of automatic entries. */
  private now: number;

  constructor(
    private readonly r: Ruleset,
    private readonly plan: RandomPlan,
    private readonly log: DraftLog,
    startedAt: number,
  ) {
    this.now = startedAt;
    this.poolSet = new Set(r.pool);
    this.reserved = new Set(Object.values(log.randomBans ?? {}));
    this.state = {
      status: 'inProgress',
      pending: null,
      phaseFirst: {},
      rights: {},
      bans: [],
      sets: [],
      available: [],
      history: [],
      actionsApplied: 0,
      hiddenSubmissions: {},
    };
  }

  /** Replay every record of the log that fits. */
  run(): this {
    this.advance();
    for (const rec of this.log.actions) {
      if (this.check(rec) !== null) break;
      this.apply(rec);
    }
    return this;
  }

  finish(): DraftState {
    this.state.available = this.r.pool.filter((k) => !this.used.has(k) && !this.reserved.has(k));
    return this.state;
  }

  // ------------------------------------------------------------------------- helpers

  private hist(body: HistoryBody, cause?: DraftActionRecord): void {
    const at = cause ? cause.at : this.now;
    const byStaff = cause ? cause.byStaff : false;
    this.state.history.push({ at, byStaff, ...body } as DraftHistoryEntry);
  }

  private toss(key: string): TeamSlot {
    const w = own(this.plan.tosses, key);
    return isTeam(w) ? w : 'team1';
  }

  /**
   * Make the toss for `key` public and return its winner once both teams have confirmed it. Until
   * then the confirmation is pending and this returns null (the caller waits). A machine never runs
   * past a waiting toss, so each toss is announced once.
   */
  private tossConfirmed(key: string, purpose: TossPurpose): TeamSlot | null {
    const winner = this.toss(key);
    this.hist({ type: 'toss', purpose, key, winner });
    const all = this.log.tossConfirms;
    if (!all) return winner; // a draft started before confirmations existed
    const c = own(all, key) ?? {};
    if (!c.team1 || !c.team2) {
      this.state.pending = { type: 'confirmToss', key, purpose, winner, confirmed: { team1: !!c.team1, team2: !!c.team2 } };
      return null;
    }
    this.now = Math.max(this.now, c.team1.at, c.team2.at);
    return winner;
  }

  private availableList(): string[] {
    return this.r.pool.filter((k) => !this.used.has(k));
  }

  /** What the killer's maps mean for its set: settled (or no) map, or a new map draft. */
  private mapFor(killer: string): Pick<DraftSet, 'map' | 'mapDraft'> {
    const maps = mapsOf(this.r.killerMaps, killer);
    return maps.length > 1 ? { map: null, mapDraft: { candidates: maps, bans: [], pickedBy: null } } : { map: maps[0] ?? null };
  }

  private addSet(killer: string, pickedBy: TeamSlot | null): number {
    const index = this.state.sets.length;
    this.state.sets.push({ index, killer, pickedBy, ...this.mapFor(killer), killerFirst: null, overridden: false });
    return index;
  }

  // ------------------------------------------------------------------------- automatic progress

  /** Run automatic items until something needs a team (pending) or the draft is complete. */
  advance(): void {
    const s = this.state;
    s.pending = null;
    s.hiddenSubmissions = {};
    for (;;) {
      const c = this.cur;
      const inBlocks = c.block < this.r.blocks.length;
      if (!inBlocks || mapTiming(this.r) === 'afterPick') {
        const open = s.sets.find((x) => x.mapDraft && x.map === null);
        if (open) {
          if (!this.runMap(open)) return;
          continue;
        }
      }
      if (inBlocks) {
        const b = this.r.blocks[c.block]!;
        if (b.type === 'rights') {
          if (!this.runRights(b)) return;
          continue;
        }
        if (!c.entered) {
          if (!this.enterPhase(b, c.block)) return;
          continue;
        }
        if (c.step >= stepCount(b)) {
          c.block++;
          c.step = 0;
          c.entered = false;
          continue;
        }
        if (!this.runStep(b)) return;
        continue;
      }
      if (c.side < s.sets.length) {
        if (!this.runSide()) return;
        continue;
      }
      s.status = 'complete';
      s.pending = null;
      return;
    }
  }

  /** Returns false when waiting for submissions or a toss confirmation. */
  private runRights(b: RightsBlock): boolean {
    const c = this.cur;
    const s = this.state;
    const subs = own(this.log.submissions, submissionKey(b.id, c.round)) ?? {};
    const s1 = validSubmission(subs.team1) ? subs.team1 : undefined;
    const s2 = validSubmission(subs.team2) ? subs.team2 : undefined;
    if (!s1 || !s2) {
      s.pending = { type: 'rights', blockId: b.id, round: c.round, submitted: { team1: !!s1, team2: !!s2 } };
      const hidden: DraftState['hiddenSubmissions'] = {};
      if (s1) hidden.team1 = s1.choice;
      if (s2) hidden.team2 = s2.choice;
      s.hiddenSubmissions = hidden;
      return false;
    }

    this.now = Math.max(s1.at, s2.at);
    const requests: Record<TeamSlot, 0 | 1> = { team1: s1.choice, team2: s2.choice };
    c.rounds.push({ round: c.round, requests: { ...requests } });
    this.hist({ type: 'rightsRevealed', blockId: b.id, round: c.round, requests: { ...requests } });

    let holders: [TeamSlot, TeamSlot];
    let resolvedBy: RightsResult['resolvedBy'];
    let tossWinner: TeamSlot | undefined;
    if (requests.team1 !== requests.team2) {
      holders = requests.team1 === 0 ? ['team1', 'team2'] : ['team2', 'team1'];
      resolvedBy = 'distinct';
    } else {
      const choice = requests.team1;
      let winner: TeamSlot;
      if (b.clash.type === 'resubmit' && c.round === 1) {
        c.round = 2;
        return true;
      }
      if (b.clash.type === 'priority') {
        winner = b.clash.team;
        resolvedBy = 'priority';
      } else {
        const w = this.tossConfirmed(rightsClashKey(b.id), 'rightsClash');
        if (!w) return false;
        winner = w;
        tossWinner = winner;
        resolvedBy = 'toss';
      }
      holders = choice === 0 ? [winner, otherTeam(winner)] : [otherTeam(winner), winner];
    }

    const result: RightsResult = { blockId: b.id, rounds: c.rounds, holders, resolvedBy };
    if (tossWinner) result.tossWinner = tossWinner;
    s.rights[b.id] = result;
    this.hist({ type: 'rightsResolved', blockId: b.id, holders: [...holders], resolvedBy });
    c.block++;
    c.round = 1;
    c.rounds = [];
    return true;
  }

  private setFirst(phaseId: string, team: TeamSlot, via: 'team' | 'toss' | 'right' | 'phase'): void {
    this.state.phaseFirst[phaseId] = team;
    this.hist({ type: 'first', phaseId, team, via });
    this.cur.entered = true;
  }

  /** Returns false when waiting for a chooser or a toss confirmation. */
  private enterPhase(b: PhaseBlock, index: number): boolean {
    const f = b.first;
    switch (f.type) {
      case 'team':
        this.setFirst(b.id, f.team, 'team');
        return true;
      case 'toss': {
        const winner = this.tossConfirmed(phaseFirstKey(b.id), 'phaseFirst');
        if (!winner) return false;
        this.setFirst(b.id, winner, 'toss');
        return true;
      }
      case 'choice': {
        let chooser: TeamSlot;
        if (f.chooser.type === 'team') chooser = f.chooser.team;
        else {
          const w = this.tossConfirmed(phaseChooserKey(b.id), 'phaseChooser');
          if (!w) return false;
          chooser = w;
        }
        this.state.pending = { type: 'chooseFirst', team: chooser, phaseId: b.id };
        return false;
      }
      case 'right': {
        const found = findRightFor(this.r, b.id, index);
        const holder = found ? own(this.state.rights, found.block.id)?.holders[found.index] : undefined;
        if (!found || !holder) {
          // Only reachable for rulesets that fail validation.
          this.setFirst(b.id, 'team1', 'right');
          return true;
        }
        switch (found.right.kind) {
          case 'goFirst':
            this.setFirst(b.id, holder, 'right');
            return true;
          case 'goSecond':
            this.setFirst(b.id, otherTeam(holder), 'right');
            return true;
          case 'chooseFirst':
            this.state.pending = { type: 'chooseFirst', team: holder, phaseId: b.id };
            return false;
        }
        return true;
      }
      case 'samePhase':
      case 'oppositePhase': {
        const ref = own(this.state.phaseFirst, f.phaseId) ?? 'team1';
        this.setFirst(b.id, f.type === 'samePhase' ? ref : otherTeam(ref), 'phase');
        return true;
      }
    }
  }

  /** Returns false when waiting for a selection. */
  private runStep(b: PhaseBlock): boolean {
    const c = this.cur;
    const s = this.state;
    const stepIndex = c.step;
    const step = stepAt(b, stepIndex);
    switch (step.type) {
      case 'ban':
      case 'pick': {
        const first = own(s.phaseFirst, b.id) ?? 'team1';
        const team = roleTeam(first, step.actor);
        s.pending =
          step.type === 'pick'
            ? { type: 'select', kind: 'pick', team, phaseId: b.id, stepIndex, setIndex: s.sets.length }
            : { type: 'select', kind: 'ban', team, phaseId: b.id, stepIndex };
        return false;
      }
      case 'randomBan': {
        const key = banOrderKey(b.id, stepIndex);
        const revealed = own(this.log.randomBans ?? {}, key);
        const order = own(this.plan.banOrders, key) ?? [];
        // A revealed result is reused as is; otherwise the first killer of the pre-drawn order that
        // is neither used nor held by another revealed random ban.
        const free = (k: string) => this.poolSet.has(k) && !this.used.has(k) && (k === revealed || !this.reserved.has(k));
        const killer =
          (revealed !== undefined && free(revealed) ? revealed : undefined) ??
          order.find(free) ??
          this.availableList().find(free);
        if (killer !== undefined) {
          this.used.add(killer);
          s.bans.push({ killer, by: null, phaseId: b.id, stepIndex });
          this.hist({ type: 'ban', killer, team: null, random: true, phaseId: b.id, stepIndex });
        }
        c.step++;
        return true;
      }
      case 'lastKiller': {
        const killer = this.availableList()[0];
        if (killer !== undefined) {
          let lastBanner: TeamSlot | null = null;
          for (let i = s.bans.length - 1; i >= 0; i--) {
            const by = s.bans[i]!.by;
            if (by !== null) {
              lastBanner = by;
              break;
            }
          }
          const team =
            step.credit === 'lastBanner' ? lastBanner : step.credit === 'other' && lastBanner ? otherTeam(lastBanner) : null;
          this.used.add(killer);
          const setIndex = this.addSet(killer, team);
          this.hist({ type: 'lastKiller', killer, team, setIndex, phaseId: b.id, stepIndex });
        }
        c.step++;
        return true;
      }
    }
  }

  /** Returns false when waiting for a map ban or pick. */
  private runMap(set: DraftSet): boolean {
    const d = set.mapDraft!;
    const options = d.candidates.filter((m) => !d.bans.some((b) => b.map === m));
    if (options.length === 1) {
      set.map = options[0]!;
      this.hist({ type: 'mapAuto', map: set.map, setIndex: set.index, killer: set.killer! });
      return true;
    }
    const { kind, by } = mapStepAt(mapRuleOf(this.r, set.index, d.candidates.length), d.bans.length);
    const picker = set.pickedBy ?? 'team1'; // only for sets without a credited team (invalid rulesets)
    const block = this.r.blocks[this.cur.block];
    this.state.pending = {
      type: 'selectMap',
      kind,
      team: by === 'picker' ? picker : otherTeam(picker),
      setIndex: set.index,
      stepIndex: d.bans.length,
      options,
      ...(block ? { phaseId: block.id } : {}),
      ...(set.overridden ? { redraft: true as const } : {}),
    };
    return false;
  }

  /** Returns false when waiting for a side choice or a toss confirmation. */
  private runSide(): boolean {
    const i = this.cur.side;
    const set = this.state.sets[i]!;
    const rule = this.r.sides[i] ?? { type: 'picker' as const };
    if (rule.type === 'none') {
      this.cur.side++;
      return true;
    }
    const fallback: TeamSlot = 'team1'; // only for sets without a credited team (invalid rulesets)
    let killerFirst: TeamSlot;
    switch (rule.type) {
      case 'picker':
        killerFirst = set.pickedBy ?? fallback;
        break;
      case 'opponent':
        killerFirst = set.pickedBy ? otherTeam(set.pickedBy) : fallback;
        break;
      case 'toss': {
        const w = this.tossConfirmed(sideKey(i), 'side');
        if (!w) return false;
        killerFirst = w;
        break;
      }
      case 'choice': {
        const chooser =
          rule.chooser === 'picker'
            ? (set.pickedBy ?? fallback)
            : rule.chooser === 'opponent'
              ? set.pickedBy
                ? otherTeam(set.pickedBy)
                : fallback
              : rule.chooser;
        this.state.pending = { type: 'chooseSide', team: chooser, setIndex: i };
        return false;
      }
    }
    set.killerFirst = killerFirst;
    this.hist({ type: 'side', setIndex: i, killerFirst, via: rule.type });
    this.cur.side++;
    return true;
  }

  // ------------------------------------------------------------------------- actions

  /** Why `rec` cannot be applied now, or null if it can. */
  check(rec: DraftActionRecord): ActionError | null {
    const s = this.state;
    const a = rec.action;
    if (s.status === 'complete') {
      if (a.kind !== 'override') return 'not_in_progress';
      if (rec.team !== null || rec.byStaff !== true) return 'wrong_team';
      if (!Number.isInteger(a.setIndex) || a.setIndex < 0 || a.setIndex >= s.sets.length) return 'bad_set_index';
      if (a.killer === undefined && a.killerFirst === undefined) return 'bad_choice';
      if (a.killer !== undefined) {
        if (!this.poolSet.has(a.killer)) return 'unknown_killer';
        if (a.killer !== s.sets[a.setIndex]!.killer && this.used.has(a.killer)) return 'unavailable_killer';
      }
      if (a.killerFirst !== undefined && !isTeam(a.killerFirst)) return 'bad_choice';
      return null;
    }
    if (a.kind === 'override') return 'not_complete';
    const p = s.pending;
    if (!p) return 'not_in_progress';
    switch (p.type) {
      case 'rights':
      case 'confirmToss':
        return 'wrong_pending';
      case 'select':
        if (a.kind !== 'select') return 'wrong_pending';
        if (rec.team !== p.team) return 'wrong_team';
        if (!this.poolSet.has(a.killer)) return 'unknown_killer';
        if (this.used.has(a.killer) || this.reserved.has(a.killer)) return 'unavailable_killer';
        return null;
      case 'selectMap':
        if (a.kind !== 'selectMap') return 'wrong_pending';
        if (rec.team !== p.team) return 'wrong_team';
        return p.options.includes(a.map) ? null : 'unavailable_map';
      case 'chooseFirst':
      case 'chooseSide':
        if (a.kind !== p.type) return 'wrong_pending';
        if (rec.team !== p.team) return 'wrong_team';
        if (!isTeam(a.team)) return 'bad_choice';
        return null;
    }
  }

  /** Apply a record that passed `check`, then run automatic items. */
  apply(rec: DraftActionRecord): void {
    const s = this.state;
    const a = rec.action;
    const p = s.pending;
    this.now = rec.at;
    s.actionsApplied++;
    if (a.kind === 'override') {
      const set = s.sets[a.setIndex]!;
      const entry: Extract<HistoryBody, { type: 'override' }> = { type: 'override', setIndex: a.setIndex };
      if (a.killer !== undefined) {
        const prev = set.killer;
        if (prev !== null) this.used.delete(prev);
        this.used.add(a.killer);
        if (a.killer !== prev) {
          set.killer = a.killer;
          delete set.mapDraft;
          Object.assign(set, this.mapFor(a.killer));
        }
        entry.killer = a.killer;
        if (prev !== null) entry.previousKiller = prev;
      }
      if (a.killerFirst !== undefined) {
        set.killerFirst = a.killerFirst;
        entry.killerFirst = a.killerFirst;
      }
      set.overridden = true;
      this.hist(entry, rec);
      // A killer with several maps reopens this set's map draft; everything else stays settled.
      s.status = 'inProgress';
      this.advance();
      return;
    }
    if (!p) return;
    if (a.kind === 'select' && p.type === 'select') {
      this.used.add(a.killer);
      if (p.kind === 'ban') {
        s.bans.push({ killer: a.killer, by: p.team, phaseId: p.phaseId, stepIndex: p.stepIndex });
        this.hist({ type: 'ban', killer: a.killer, team: p.team, random: false, phaseId: p.phaseId, stepIndex: p.stepIndex }, rec);
      } else {
        const setIndex = this.addSet(a.killer, p.team);
        this.hist({ type: 'pick', killer: a.killer, team: p.team, setIndex, phaseId: p.phaseId, stepIndex: p.stepIndex }, rec);
      }
      this.cur.step++;
    } else if (a.kind === 'chooseFirst' && p.type === 'chooseFirst') {
      s.phaseFirst[p.phaseId] = a.team;
      this.hist({ type: 'first', phaseId: p.phaseId, team: a.team, via: 'choice', chooser: p.team }, rec);
      this.cur.entered = true;
    } else if (a.kind === 'selectMap' && p.type === 'selectMap') {
      const set = s.sets[p.setIndex]!;
      const d = set.mapDraft!;
      if (p.kind === 'ban') d.bans.push({ map: a.map, by: p.team });
      else {
        set.map = a.map;
        d.pickedBy = p.team;
      }
      this.hist({ type: p.kind === 'ban' ? 'mapBan' : 'mapPick', map: a.map, team: p.team, setIndex: p.setIndex, killer: set.killer! }, rec);
    } else if (a.kind === 'chooseSide' && p.type === 'chooseSide') {
      s.sets[p.setIndex]!.killerFirst = a.team;
      this.hist({ type: 'side', setIndex: p.setIndex, killerFirst: a.team, via: 'choice', chooser: p.team }, rec);
      this.cur.side++;
    }
    this.advance();
  }
}
