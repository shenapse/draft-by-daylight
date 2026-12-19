import { describe, expect, it } from 'vitest';
import { LIMITS, RulesetSchema, drawRandomPlan, hasErrors, phaseSteps, previewRuleset, seededRng, validateRuleset, type PhaseBlock, type Ruleset, type Step } from '../src';
import { Draft, expectConsistent, plan } from './helpers';

const ban = (actor: 'first' | 'second'): Step => ({ type: 'ban', actor });
const pick = (actor: 'first' | 'second'): Step => ({ type: 'pick', actor });

function ruleset(phase: Partial<PhaseBlock>, over: Partial<Ruleset> = {}): Ruleset {
  const setCount = over.setCount ?? 3;
  return {
    schemaVersion: 1,
    name: 't',
    pool: Array.from({ length: 12 }, (_, i) => `k-${i}`),
    killerMaps: {},
    setCount,
    sides: Array.from({ length: setCount }, () => ({ type: 'picker' as const })),
    timer: { defaultSec: null },
    blocks: [{ type: 'phase', id: 'p', first: { type: 'toss' }, steps: [ban('first'), ban('second'), pick('first')], ...phase }],
    ...over,
  };
}

describe('repeated phases', () => {
  it('phaseSteps: once without repeat, then in order, or with the roles swapped every other run', () => {
    const steps = [ban('first'), { type: 'randomBan' } as const, pick('second')];
    expect(phaseSteps({ steps })).toEqual(steps);
    expect(phaseSteps({ steps, repeat: { times: 2, swap: false } })).toEqual([...steps, ...steps]);
    expect(phaseSteps({ steps, repeat: { times: 3, swap: true } })).toEqual([...steps, ban('second'), { type: 'randomBan' }, pick('first'), ...steps]);
    expect(phaseSteps({ steps: [], repeat: { times: 5, swap: true } })).toEqual([]);
  });

  it('previews and validates like the written-out phase', () => {
    for (const swap of [false, true]) {
      const r = ruleset({ repeat: { times: 3, swap } });
      const p = r.blocks[0] as PhaseBlock;
      const flat = ruleset({ steps: phaseSteps(p) });
      expect(previewRuleset(r)).toEqual(previewRuleset(flat));
      expect(previewRuleset(r).setsProduced).toBe(3);
      expect(validateRuleset(r)).toEqual([]);
      expect(drawRandomPlan(r, seededRng(3))).toEqual(drawRandomPlan(flat, seededRng(3)));
    }
  });

  it('runs: one toss, then every run, swapping sides', () => {
    const r = ruleset({ repeat: { times: 3, swap: true } });
    const d = new Draft(r, plan({ 'phase:p:first': 'team2' }));
    const order = [];
    for (let i = 0; d.state.status !== 'complete'; i++) {
      const p = d.state.pending;
      if (p?.type !== 'select') throw new Error(`unexpected ${p?.type}`);
      expect(p.stepIndex).toBe(i);
      order.push(`${p.kind}:${p.team}`);
      d.select(d.state.available[0]!);
      expectConsistent(r, d.state);
    }
    const run = (a: string, b: string) => [`ban:${a}`, `ban:${b}`, `pick:${a}`];
    expect(order).toEqual([...run('team2', 'team1'), ...run('team1', 'team2'), ...run('team2', 'team1')]);
    expect(d.state.history.filter((h) => h.type === 'toss')).toHaveLength(1);
    expect(d.state.sets.map((s) => s.pickedBy)).toEqual(['team2', 'team1', 'team2']);
  });

  it('draws each repeated random ban separately', () => {
    const r = ruleset({ steps: [{ type: 'randomBan' }, pick('first')], repeat: { times: 3, swap: false } });
    const p = drawRandomPlan(r, seededRng(5));
    expect(Object.keys(p.banOrders)).toEqual(['phase:p:step:0', 'phase:p:step:2', 'phase:p:step:4']);
    const d = new Draft(r, p);
    while (d.state.status !== 'complete') d.select(d.state.available[0]!);
    expect(d.state.bans).toHaveLength(3);
    expectConsistent(r, d.state);
  });

  it('reports a failing step once, at the step as written, with its first failing run', () => {
    const r = ruleset({ repeat: { times: 4, swap: false } }, { setCount: 4, pool: ['a', 'b', 'c', 'd'] });
    expect(validateRuleset(r)).toEqual([
      { code: 'pool_exhausted', severity: 'error', blockId: 'p', stepIndex: 1, run: 1 },
      { code: 'pool_exhausted', severity: 'error', blockId: 'p', stepIndex: 2, run: 1 },
      { code: 'pool_exhausted', severity: 'error', blockId: 'p', stepIndex: 0, run: 2 },
    ]);
  });

  it('limits the steps of a phase counting repeats, and the number of runs', () => {
    const steps = Array.from({ length: LIMITS.maxStepsPerPhase / 4 }, () => ban('first'));
    expect(RulesetSchema.safeParse(ruleset({ steps, repeat: { times: 4, swap: false } })).success).toBe(true);
    expect(hasErrors(validateRuleset(ruleset({ steps, repeat: { times: 5, swap: false } })))).toBe(true);
    for (const times of [0, 1.5, LIMITS.maxRepeat + 1]) {
      expect(RulesetSchema.safeParse(ruleset({ steps: [], repeat: { times, swap: false } })).success).toBe(false);
    }
  });
});
