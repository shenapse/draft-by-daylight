import { describe, expect, it } from 'vitest';
import rosterJson from '../src/roster.json';
import { BUILT_IN_TEMPLATES, RULE_EXAMPLES, RulesetSchema, hasErrors, phaseSteps, planSimpleDraft, previewRuleset, resizePool, validateRuleset, type Roster } from '../src';

const roster = rosterJson as unknown as Roster;
const all = roster.killers.map((k) => k.id);
const builtIn = (id: string) => BUILT_IN_TEMPLATES.find((x) => x.id === id)!.template.ruleset;
const plan = (size: number, bansPerTeam: number, setCount: number, order?: 'alternating' | 'snake') =>
  planSimpleDraft({ pool: all.slice(0, size), bansPerTeam, setCount, order }, roster);
const shape = (p: ReturnType<typeof plan>) => p.stages.map((s) => [s.kind, s.first, s.second, s.remainingAfter]);

describe('planSimpleDraft', () => {
  it('builds exactly the rules of the built-in templates from their settings', () => {
    for (const [id, bansPerTeam] of [['builtin-1v1', 3], ['builtin-team', 5]] as const) {
      const r = builtIn(id);
      expect(planSimpleDraft({ pool: r.pool, bansPerTeam, setCount: 3 }).ruleset).toEqual({ ...r, name: '' });
    }
  });

  it('works out the stages, extra bans and choices to make', () => {
    const duel = plan(11, 3, 3);
    expect(shape(duel)).toEqual([['bans', 3, 3, 5], ['picks', 1, 1, 3], ['extraBans', 1, 1, 1], ['last', 0, 0, 0]]);
    expect(duel).toMatchObject({ extraBans: 2, actions: 10, issues: [] });
    const team = plan(25, 5, 3);
    expect(shape(team)).toEqual([['bans', 5, 5, 15], ['picks', 1, 1, 13], ['extraBans', 6, 6, 1], ['last', 0, 0, 0]]);
    expect(team).toMatchObject({ extraBans: 12, actions: 24 });
    // A warning only: the built-in template can be used as it is.
    expect(team.issues.map((i) => [i.code, i.severity])).toEqual([['many_extra_bans', 'warning']]);
  });

  it('numbers the steps and tells which set each one fills', () => {
    const steps = plan(19, 5, 5).stages.flatMap((s) => s.steps);
    expect(steps.map((s) => s.n)).toEqual(steps.map((_, i) => i + 1));
    expect(steps.filter((s) => s.setIndex !== undefined).map((s) => s.setIndex)).toEqual([0, 1, 2, 3, 4]);
  });

  it('tells initial and extra bans apart without picks in between (best of 1)', () => {
    expect(shape(plan(9, 3, 1))).toEqual([['bans', 3, 3, 3], ['extraBans', 1, 1, 1], ['last', 0, 0, 0]]);
  });

  it('gives First one more ban when the extra bans are odd', () => {
    const extra = plan(26, 5, 3).stages.find((s) => s.kind === 'extraBans')!;
    expect([extra.first, extra.second]).toEqual([7, 6]);
  });

  it('reports a pool that is too small as an error', () => {
    const p = plan(12, 5, 3);
    expect(p.extraBans).toBe(-1);
    expect(hasErrors(p.issues)).toBe(true);
  });

  it('lets Second pick first in snake order after an odd number of bans each', () => {
    const picker = (bans: number) => plan(25, bans, 3, 'snake').stages.find((s) => s.kind === 'picks')!.steps[0]!.role;
    expect([picker(3), picker(5), picker(4)]).toEqual(['second', 'second', 'first']);
  });
});

describe('resizePool', () => {
  it('drops from the end, fills in order and comes back to what was chosen', () => {
    const chosen = ['c', 'a', 'x'];
    expect(resizePool(chosen, 2, ['a', 'b', 'c', 'd'])).toEqual(['c', 'a']);
    expect(resizePool(chosen, 3, ['a', 'b', 'c', 'd'])).toEqual(chosen);
    expect(resizePool(chosen, 5, ['a', 'b', 'c', 'd'])).toEqual(['c', 'a', 'x', 'b', 'd']);
    expect(resizePool(chosen, 99, ['a', 'b'])).toEqual(['c', 'a', 'x', 'b']);
  });
});

describe('rule examples of the organizer guide', () => {
  it.each(RULE_EXAMPLES.map((e) => [e.id, e] as const))('%s is valid and fills every set', (_, { ruleset }) => {
    expect(RulesetSchema.parse(ruleset)).toEqual(ruleset);
    expect(validateRuleset(ruleset, roster)).toEqual([]);
    expect(previewRuleset(ruleset).setsProduced).toBe(ruleset.setCount);
  });

  it('repeats with swapped roles as described: F S, S F, F S', () => {
    const p = RULE_EXAMPLES.find((e) => e.id === 'repeat')!.ruleset.blocks[0]!;
    expect(p.type === 'phase' && phaseSteps(p).map((s) => (s.type === 'ban' && s.actor === 'first' ? 'F' : 'S')).join('')).toBe('FSSFFS');
  });
});
