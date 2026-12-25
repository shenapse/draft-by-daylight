import { describe, expect, it } from 'vitest';
import rosterJson from '../src/roster.json';
import { buildSimpleRuleset, BUILT_IN_TEMPLATES, EVENT_EXAMPLES, RULE_EXAMPLES, RoomTemplateSchema, RulesetSchema, eventTemplate, hasErrors, phaseSteps, planSimpleDraft, previewRuleset, resizePool, validateRuleset, type EventExampleId, type Roster } from '../src';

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

  it('may give Second the odd extra ban in snake order', () => {
    const extra = (bans: number) => {
      const s = plan(2 * bans + 4, bans, 3, 'snake').stages.find((x) => x.kind === 'extraBans')!;
      return [s.first, s.second];
    };
    expect([extra(3), extra(4)]).toEqual([[1, 0], [0, 1]]);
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

describe('event examples of the organizer guide', () => {
  const by = (id: EventExampleId) => EVENT_EXAMPLES.find((e) => e.id === id)!;
  const count = (id: EventExampleId) => previewRuleset(by(id).ruleset).items.filter((i) => i.kind === 'ban' || i.kind === 'pick').length;

  it.each(EVENT_EXAMPLES.map((e) => [e.id, e] as const))('%s is a whole template without problems', (_, e) => {
    const t = eventTemplate(e, 'Cup');
    expect(RoomTemplateSchema.parse(t)).toEqual(t);
    expect(validateRuleset(e.ruleset, roster)).toEqual([]);
    expect(previewRuleset(e.ruleset).setsProduced).toBe(e.ruleset.setCount);
    // Starting by hand needs staff.
    if (e.config.startMode === 'staff') expect(e.config.mode).toBe('staffed');
  });

  it('takes the choices the guide speaks of', () => {
    expect((['casualDuel', 'quickDuel', 'teamGroups', 'final', 'stream'] as const).map(count)).toEqual([10, 8, 14, 18, 12]);
  });

  it('carries the Simple settings its rules were made from', () => {
    for (const { ruleset, simple } of EVENT_EXAMPLES.filter((e) => e.simple))
      expect(buildSimpleRuleset({ name: '', pool: ruleset.pool, ...simple! }).blocks).toEqual(ruleset.blocks);
    expect(by('quickDuel').simple).toEqual({ bansPerTeam: 3, setCount: 1, order: 'alternating' });
  });

  it('names 1v1 sides after their only player', () => {
    for (const id of ['casualDuel', 'quickDuel'] as const) expect(by(id).config).toMatchObject({ sideNames: 'player', maxTeamMembers: 1 });
  });

  it('keeps the casual 1v1 the same as the built-in one', () => {
    const t = BUILT_IN_TEMPLATES.find((x) => x.id === 'builtin-1v1')!.template;
    expect(by('casualDuel')).toMatchObject({ config: t.config, ruleset: { ...t.ruleset, name: '' } });
  });
});
