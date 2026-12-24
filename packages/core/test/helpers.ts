import { expect } from 'vitest';
import {
  applyAction,
  applySubmission,
  applyTossConfirm,
  drawRandomPlan,
  replay,
  seededRng,
  mapsOf,
  type DraftAction,
  type DraftActionRecord,
  type DraftLog,
  type DraftState,
  type RandomPlan,
  type Ruleset,
  type TeamSlot,
} from '../src';

export const T0 = 1_000_000;

/**
 * A running draft driven like the room does: every change goes through applyAction/applySubmission/
 * applyTossConfirm. With `autoConfirm` (the default) both teams confirm each coin toss as soon as it
 * appears, at the time of what caused it, so tests about other things need not.
 */
export class Draft {
  log: DraftLog = { actions: [], submissions: {}, tossConfirms: {} };
  state: DraftState;
  clock = T0;

  constructor(
    readonly r: Ruleset,
    readonly plan: RandomPlan = drawRandomPlan(r, seededRng(1)),
    readonly autoConfirm = true,
  ) {
    this.state = replay(r, plan, this.log, T0);
    this.settle();
  }

  private settle(): void {
    while (this.autoConfirm && this.state.pending?.type === 'confirmToss') {
      for (const t of ['team1', 'team2'] as const) if (!this.state.pending.confirmed[t]) this.confirm(t, false, this.clock);
    }
  }

  /** One team confirms the pending coin toss; throws on error. */
  confirm(team: TeamSlot, byStaff = false, at = this.tick()): DraftState {
    const res = applyTossConfirm(this.r, this.plan, this.log, T0, team, { byStaff, at });
    if (!res.ok) throw new Error(`confirmation failed: ${res.error}`);
    this.log = res.log;
    this.state = res.state;
    return this.state;
  }

  tick(): number {
    this.clock += 1000;
    return this.clock;
  }

  record(action: DraftAction, team: TeamSlot | null, byStaff = false): DraftActionRecord {
    return { action, team, byStaff, at: this.tick() };
  }

  /** Apply; throws on error. */
  act(action: DraftAction, team?: TeamSlot | null, byStaff = false): DraftState {
    const p = this.state.pending;
    const t = team === undefined ? (p && p.type !== 'rights' && p.type !== 'confirmToss' ? p.team : null) : team;
    const res = applyAction(this.r, this.plan, this.log, T0, this.record(action, t, byStaff));
    if (!res.ok) throw new Error(`action failed: ${res.error} ${JSON.stringify(action)} pending=${JSON.stringify(p)}`);
    this.log = res.log;
    this.state = res.state;
    this.settle();
    return this.state;
  }

  select(killer: string): DraftState {
    return this.act({ kind: 'select', killer });
  }

  submit(team: TeamSlot, choice: 0 | 1): DraftState {
    const res = applySubmission(this.r, this.plan, this.log, T0, team, { choice, byStaff: false, at: this.tick() });
    if (!res.ok) throw new Error(`submission failed: ${res.error}`);
    this.log = res.log;
    this.state = res.state;
    this.settle();
    return this.state;
  }

  /** Expect the pending item to be a select for `team` (and kind). */
  expectSelect(kind: 'ban' | 'pick', team: TeamSlot): void {
    expect(this.state.pending).toMatchObject({ type: 'select', kind, team });
  }
}

export function plan(tosses: Record<string, TeamSlot>, banOrders: Record<string, string[]> = {}): RandomPlan {
  return { tosses, banOrders };
}

/**
 * Every killer used (banned or in a set) exactly once; available is the rest in pool order, minus
 * killers held by revealed random bans that undo has moved back in front of (`reserved`).
 */
export function expectConsistent(r: Ruleset, s: DraftState, reserved: readonly string[] = []): void {
  const used = [...s.bans.map((b) => b.killer), ...s.sets.map((x) => x.killer).filter((k): k is string => k !== null)];
  expect(new Set(used).size).toBe(used.length);
  expect(s.available).toEqual(r.pool.filter((k) => !used.includes(k) && !reserved.includes(k)));
  s.sets.forEach((set, i) => {
    expect(set.index).toBe(i);
    const maps = set.killer !== null ? mapsOf(r.killerMaps, set.killer) : [];
    if (maps.length > 1) {
      expect(set.mapDraft?.candidates).toEqual(maps);
      const banned = set.mapDraft!.bans.map((b) => b.map);
      expect(new Set(banned).size).toBe(banned.length);
      if (set.map !== null) expect(maps.filter((m) => !banned.includes(m))).toContain(set.map);
      if (s.status === 'complete') expect(set.map).not.toBeNull();
    } else {
      expect(set.mapDraft).toBeUndefined();
      expect(set.map).toBe(maps[0] ?? null);
    }
  });
  if (s.status === 'complete') {
    expect(s.pending).toBeNull();
    expect(s.sets.length).toBe(r.setCount);
    for (const set of s.sets) {
      if (r.sides[set.index]?.type === 'none' && !set.overridden) expect(set.killerFirst).toBeNull();
      else expect(set.killerFirst).not.toBeNull();
    }
  } else {
    expect(s.pending).not.toBeNull();
  }
  if (s.pending?.type !== 'rights') expect(s.hiddenSubmissions).toEqual({});
}
