import { describe, expect, it } from 'vitest';
import {
  buildSimpleRuleset,
  emptyRuleset,
  hasErrors,
  previewRuleset,
  simpleExtraBans,
  validateRuleset,
  type Roster,
  type Ruleset,
  type RulesetIssue,
  type Step,
} from '../src';
import rosterJson from '../src/roster.json';

const roster = rosterJson as unknown as Roster;
const POOL = ['the-nurse', 'the-blight', 'the-spirit', 'the-oni', 'the-hillbilly'];

const ban = (actor: 'first' | 'second' = 'first'): Step => ({ type: 'ban', actor });
const pick = (actor: 'first' | 'second' = 'first'): Step => ({ type: 'pick', actor });

/** A valid base: 5 killers, 1 set: ban F, ban S, pick F. */
function base(over: Partial<Ruleset> = {}): Ruleset {
  return {
    schemaVersion: 1,
    name: 't',
    pool: [...POOL],
    killerMaps: {},
    setCount: 1,
    sides: [{ type: 'picker' }],
    timer: { defaultSec: null },
    blocks: [{ type: 'phase', id: 'p', first: { type: 'toss' }, steps: [ban('first'), ban('second'), pick()] }],
    ...over,
  };
}

const codes = (issues: RulesetIssue[]) => issues.map((i) => i.code);

describe('validateRuleset', () => {
  it('accepts the base ruleset', () => {
    expect(validateRuleset(base(), roster)).toEqual([]);
  });

  it('invalid_schema: path and message, at most 5', () => {
    const issues = validateRuleset({ schemaVersion: 2, name: 1, pool: 'x', killerMaps: 3, setCount: 0, sides: 1, timer: null, blocks: 4 });
    expect(issues.length).toBe(5);
    expect(issues.every((i) => i.code === 'invalid_schema' && i.severity === 'error')).toBe(true);
    expect(issues[0]!.params).toMatchObject({ path: 'schemaVersion' });
    expect(typeof issues[0]!.params!.message).toBe('string');
    const nested = validateRuleset({ ...base(), blocks: [{ type: 'phase', id: 'p', first: { type: 'toss' }, steps: [{ type: 'ban', actor: 'x' }] }] });
    expect(nested).toEqual([expect.objectContaining({ code: 'invalid_schema', params: expect.objectContaining({ path: 'blocks.0.steps.0.actor' }) })]);
    expect(codes(validateRuleset(null))).toEqual(['invalid_schema']);
  });

  it('pool_empty', () => {
    expect(codes(validateRuleset(base({ pool: [] })))).toContain('pool_empty');
  });

  it('pool_duplicate (once per killer)', () => {
    const issues = validateRuleset(base({ pool: [...POOL, 'the-nurse', 'the-nurse'] }));
    expect(issues.filter((i) => i.code === 'pool_duplicate')).toEqual([{ code: 'pool_duplicate', severity: 'error', params: { killer: 'the-nurse' } }]);
  });

  it('unknown_killer and unknown_map only with a roster; maps of killers outside the pool are ignored', () => {
    const r = base({ pool: [...POOL, 'the-nobody'], killerMaps: { 'the-nurse': 'no-such-map', 'the-outsider': 'also-none' } });
    expect(codes(validateRuleset(r)).filter((c) => c.startsWith('unknown'))).toEqual([]);
    const issues = validateRuleset(r, roster);
    expect(issues.filter((i) => i.code === 'unknown_killer')).toEqual([{ code: 'unknown_killer', severity: 'error', params: { killer: 'the-nobody' } }]);
    expect(issues.filter((i) => i.code === 'unknown_map')).toEqual([
      { code: 'unknown_map', severity: 'error', params: { killer: 'the-nurse', map: 'no-such-map' } },
    ]);
  });

  it('no_blocks', () => {
    expect(codes(validateRuleset(base({ blocks: [] })))).toEqual(['no_blocks', 'set_count_mismatch']);
  });

  it('duplicate_block_id', () => {
    const r = base({
      blocks: [
        { type: 'phase', id: 'p', first: { type: 'toss' }, steps: [ban(), ban('second')] },
        { type: 'phase', id: 'p', first: { type: 'toss' }, steps: [pick()] },
      ],
    });
    expect(validateRuleset(r)).toEqual([{ code: 'duplicate_block_id', severity: 'error', blockId: 'p', params: { blockId: 'p' } }]);
  });

  it('empty_phase is a warning', () => {
    const r = base({ blocks: [...base().blocks, { type: 'phase', id: 'e', first: { type: 'toss' }, steps: [] }] });
    const issues = validateRuleset(r);
    expect(issues).toEqual([{ code: 'empty_phase', severity: 'warning', blockId: 'e' }]);
    expect(hasErrors(issues)).toBe(false);
  });

  it('sides_length', () => {
    expect(validateRuleset(base({ sides: [] }))).toEqual([{ code: 'sides_length', severity: 'error', params: { produced: 0, expected: 1 } }]);
  });

  it('set_count_mismatch', () => {
    const issues = validateRuleset(base({ setCount: 2, sides: [{ type: 'picker' }, { type: 'picker' }] }));
    expect(issues).toEqual([{ code: 'set_count_mismatch', severity: 'error', params: { produced: 1, expected: 2 } }]);
  });

  it('pool_exhausted', () => {
    const r = base({ pool: ['the-nurse', 'the-blight'] });
    expect(validateRuleset(r)).toEqual([{ code: 'pool_exhausted', severity: 'error', blockId: 'p', stepIndex: 2 }]);
    const rb = base({ pool: ['the-nurse'], blocks: [{ type: 'phase', id: 'p', first: { type: 'toss' }, steps: [{ type: 'randomBan' }, pick()] }] });
    expect(validateRuleset(rb)).toEqual([{ code: 'pool_exhausted', severity: 'error', blockId: 'p', stepIndex: 1 }]);
  });

  it('last_killer_not_one', () => {
    const r = base({ blocks: [{ type: 'phase', id: 'p', first: { type: 'toss' }, steps: [ban(), { type: 'lastKiller', credit: 'lastBanner' }] }] });
    expect(validateRuleset(r)).toEqual([{ code: 'last_killer_not_one', severity: 'error', blockId: 'p', stepIndex: 1, params: { remaining: 4 } }]);
  });

  it('killers left over are fine', () => {
    expect(validateRuleset(base({ blocks: [{ type: 'phase', id: 'p', first: { type: 'toss' }, steps: [pick()] }] }))).toEqual([]);
  });

  it('phase_ref_invalid: unknown, later or rights block', () => {
    for (const phaseId of ['nope', 'p', 'r']) {
      const r = base({
        blocks: [
          { type: 'rights', id: 'r', rights: [{ kind: 'goFirst', phaseId: 'q' }, { kind: 'goSecond', phaseId: 'q2' }], clash: { type: 'toss' } },
          { type: 'phase', id: 'q', first: { type: 'right' }, steps: [ban()] },
          { type: 'phase', id: 'q2', first: { type: 'right' }, steps: [ban()] },
          { type: 'phase', id: 'p', first: { type: 'samePhase', phaseId }, steps: [pick()] },
        ],
      });
      expect(validateRuleset(r)).toEqual([{ code: 'phase_ref_invalid', severity: 'error', blockId: 'p', params: { phaseId } }]);
    }
    const opp = base({
      blocks: [
        { type: 'phase', id: 'p', first: { type: 'oppositePhase', phaseId: 'q' }, steps: [ban()] },
        { type: 'phase', id: 'q', first: { type: 'toss' }, steps: [pick()] },
      ],
    });
    expect(codes(validateRuleset(opp))).toEqual(['phase_ref_invalid']);
  });

  it('first_unresolved: no right, or two rights for one phase', () => {
    const none = base({ blocks: [{ type: 'phase', id: 'p', first: { type: 'right' }, steps: [pick()] }] });
    expect(validateRuleset(none)).toEqual([{ code: 'first_unresolved', severity: 'error', blockId: 'p', params: { rights: 0 } }]);
    const two = base({
      blocks: [
        { type: 'rights', id: 'r1', rights: [{ kind: 'goFirst', phaseId: 'p' }, { kind: 'goFirst', phaseId: 'q' }], clash: { type: 'toss' } },
        { type: 'rights', id: 'r2', rights: [{ kind: 'goSecond', phaseId: 'p' }, { kind: 'goSecond', phaseId: 'q' }], clash: { type: 'toss' } },
        { type: 'phase', id: 'p', first: { type: 'right' }, steps: [ban()] },
        { type: 'phase', id: 'q', first: { type: 'right' }, steps: [pick()] },
      ],
    });
    expect(validateRuleset(two)).toEqual([
      { code: 'first_unresolved', severity: 'error', blockId: 'p', params: { rights: 2 } },
      { code: 'first_unresolved', severity: 'error', blockId: 'q', params: { rights: 2 } },
    ]);
  });

  it('right_phase_invalid: right targets an earlier or unknown phase', () => {
    const r = base({
      blocks: [
        { type: 'phase', id: 'p', first: { type: 'toss' }, steps: [ban()] },
        { type: 'rights', id: 'r', rights: [{ kind: 'goFirst', phaseId: 'p' }, { kind: 'goFirst', phaseId: 'q' }], clash: { type: 'toss' } },
        { type: 'phase', id: 'q', first: { type: 'right' }, steps: [pick()] },
      ],
    });
    expect(validateRuleset(r)).toEqual([{ code: 'right_phase_invalid', severity: 'error', blockId: 'r', params: { phaseId: 'p' } }]);
  });

  it('rights_same_phase', () => {
    const r = base({
      blocks: [
        { type: 'rights', id: 'r', rights: [{ kind: 'goFirst', phaseId: 'p' }, { kind: 'goSecond', phaseId: 'p' }], clash: { type: 'toss' } },
        { type: 'phase', id: 'p', first: { type: 'right' }, steps: [pick()] },
      ],
    });
    expect(codes(validateRuleset(r))).toEqual(['rights_same_phase', 'first_unresolved']);
  });

  it('right_target_mismatch', () => {
    const r = base({
      blocks: [
        { type: 'rights', id: 'r', rights: [{ kind: 'goFirst', phaseId: 'p' }, { kind: 'chooseFirst', phaseId: 'q' }], clash: { type: 'toss' } },
        { type: 'phase', id: 'p', first: { type: 'toss' }, steps: [ban()] },
        { type: 'phase', id: 'q', first: { type: 'right' }, steps: [pick()] },
      ],
    });
    expect(validateRuleset(r)).toEqual([{ code: 'right_target_mismatch', severity: 'error', blockId: 'r', params: { phaseId: 'p' } }]);
  });

  it('last_banner_missing: random bans do not count', () => {
    const r = base({
      pool: ['the-nurse', 'the-blight'],
      blocks: [{ type: 'phase', id: 'p', first: { type: 'toss' }, steps: [{ type: 'randomBan' }, { type: 'lastKiller', credit: 'other' }] }],
    });
    expect(validateRuleset(r)).toEqual([{ code: 'last_banner_missing', severity: 'error', blockId: 'p', stepIndex: 1 }]);
    const none = { ...r, blocks: [{ ...r.blocks[0]!, steps: [{ type: 'randomBan' }, { type: 'lastKiller', credit: 'none' }] }], sides: [{ type: 'toss' }] } as Ruleset;
    expect(validateRuleset(none)).toEqual([]);
  });

  it('side_needs_picker and chooser_needs_picker for an uncredited last killer', () => {
    const steps: Step[] = [ban(), ban('second'), pick(), ban(), { type: 'lastKiller', credit: 'none' }];
    const mk = (sides: Ruleset['sides']) => base({ setCount: 2, sides, blocks: [{ type: 'phase', id: 'p', first: { type: 'toss' }, steps }] });
    expect(validateRuleset(mk([{ type: 'picker' }, { type: 'picker' }]))).toEqual([{ code: 'side_needs_picker', severity: 'error', setIndex: 1 }]);
    expect(codes(validateRuleset(mk([{ type: 'picker' }, { type: 'opponent' }])))).toEqual(['side_needs_picker']);
    expect(validateRuleset(mk([{ type: 'picker' }, { type: 'choice', chooser: 'opponent' }]))).toEqual([
      { code: 'chooser_needs_picker', severity: 'error', setIndex: 1 },
    ]);
    expect(validateRuleset(mk([{ type: 'picker' }, { type: 'choice', chooser: 'team2' }]))).toEqual([]);
    expect(validateRuleset(mk([{ type: 'picker' }, { type: 'toss' }]))).toEqual([]);
    expect(validateRuleset(mk([{ type: 'picker' }, { type: 'none' }]))).toEqual([]);
  });

  it('reports issues in block order', () => {
    const r = base({
      pool: [],
      blocks: [
        { type: 'phase', id: 'a', first: { type: 'right' }, steps: [] },
        { type: 'phase', id: 'b', first: { type: 'toss' }, steps: [pick()] },
      ],
    });
    expect(codes(validateRuleset(r))).toEqual(['pool_empty', 'empty_phase', 'first_unresolved', 'pool_exhausted']);
  });
});

describe('presets', () => {
  const pool15 = Array.from({ length: 15 }, (_, i) => roster.killers[i]!.id);

  it('emptyRuleset is schema-valid with only the expected issues', () => {
    const r = emptyRuleset();
    expect(r).toEqual({
      schemaVersion: 1,
      name: '',
      pool: [],
      killerMaps: {},
      setCount: 1,
      sides: [{ type: 'picker' }],
      timer: { defaultSec: null },
      blocks: [{ type: 'phase', id: 'p1', first: { type: 'toss' }, steps: [] }],
    });
    expect(codes(validateRuleset(r))).toEqual(['pool_empty', 'empty_phase', 'set_count_mismatch']);
  });

  it('simpleExtraBans', () => {
    expect(simpleExtraBans({ bansPerTeam: 3, setCount: 2, poolSize: 45 })).toBe(0);
    expect(simpleExtraBans({ bansPerTeam: 3, setCount: 3, poolSize: 45 })).toBe(36);
    expect(simpleExtraBans({ bansPerTeam: 3, setCount: 3, poolSize: 9 })).toBe(0);
    expect(simpleExtraBans({ bansPerTeam: 3, setCount: 3, poolSize: 8 })).toBe(-1);
    expect(simpleExtraBans({ bansPerTeam: 2, setCount: 5, poolSize: 15 })).toBe(6);
  });

  it('alternating and snake patterns run continuously over bans, picks and extra bans', () => {
    const steps = (order: 'alternating' | 'snake', setCount: number) =>
      (buildSimpleRuleset({ name: 's', pool: pool15, bansPerTeam: 2, setCount, order }).blocks[0] as { steps: Step[] }).steps.map((s) =>
        s.type === 'lastKiller' ? `L:${s.credit}` : `${s.type[0]}${s.type === 'ban' || s.type === 'pick' ? (s.actor === 'first' ? 'F' : 'S') : ''}`,
      );
    expect(steps('alternating', 2)).toEqual(['bF', 'bS', 'bF', 'bS', 'pF', 'pS']);
    expect(steps('snake', 2)).toEqual(['bF', 'bS', 'bS', 'bF', 'pF', 'pS']);
    // 15 - 4 bans - 2 picks - 1 = 8 extra bans
    expect(steps('snake', 3)).toEqual(['bF', 'bS', 'bS', 'bF', 'pF', 'pS', 'bS', 'bF', 'bF', 'bS', 'bS', 'bF', 'bF', 'bS', 'L:lastBanner']);
    expect(steps('alternating', 3).slice(4, 7)).toEqual(['pF', 'pS', 'bF']);
  });

  it('builds the Simple shell', () => {
    const r = buildSimpleRuleset({ name: 'n', pool: pool15, killerMaps: { [pool15[0]!]: 'coal-tower-1' }, bansPerTeam: 1, setCount: 2, order: 'snake' });
    expect(r).toMatchObject({
      schemaVersion: 1,
      name: 'n',
      setCount: 2,
      sides: [{ type: 'picker' }, { type: 'picker' }],
      timer: { defaultSec: null },
      killerMaps: { [pool15[0]!]: 'coal-tower-1' },
      blocks: [{ type: 'phase', id: 'draft', first: { type: 'toss' } }],
    });
    expect(r.blocks[0]).not.toHaveProperty('label');
  });

  it.each([
    [2, 'alternating'],
    [2, 'snake'],
    [3, 'alternating'],
    [3, 'snake'],
    [5, 'alternating'],
    [5, 'snake'],
  ] as const)('Simple %i sets (%s) validates without errors', (setCount, order) => {
    const r = buildSimpleRuleset({ name: 's', pool: pool15, bansPerTeam: 2, setCount, order });
    expect(validateRuleset(r, roster)).toEqual([]);
    const p = previewRuleset(r);
    expect(p.setsProduced).toBe(setCount);
    expect(p.remainingAtEnd).toBe(setCount % 2 === 1 ? 0 : 15 - 4 - setCount);
  });

  it('a pool too small for an odd set count is invalid', () => {
    const r = buildSimpleRuleset({ name: 's', pool: pool15.slice(0, 6), bansPerTeam: 2, setCount: 3, order: 'snake' });
    expect(codes(validateRuleset(r))).toContain('last_killer_not_one');
  });
});

describe('previewRuleset', () => {
  it('covers every first source and side rule', () => {
    const r: Ruleset = {
      ...base(),
      setCount: 4,
      sides: [{ type: 'toss' }, { type: 'opponent' }, { type: 'choice', chooser: 'team2' }, { type: 'choice', chooser: 'picker' }],
      blocks: [
        { type: 'rights', id: 'r', rights: [{ kind: 'goFirst', phaseId: 'c' }, { kind: 'chooseFirst', phaseId: 'd' }], clash: { type: 'priority', team: 'team1' } },
        { type: 'phase', id: 'a', first: { type: 'team', team: 'team2' }, steps: [{ type: 'randomBan' }] },
        { type: 'phase', id: 'b', first: { type: 'choice', chooser: { type: 'team', team: 'team1' } }, steps: [pick('second')] },
        { type: 'phase', id: 'c', first: { type: 'right' }, steps: [pick()] },
        { type: 'phase', id: 'd', first: { type: 'right' }, steps: [pick()] },
        { type: 'phase', id: 'e', first: { type: 'oppositePhase', phaseId: 'a' }, steps: [{ type: 'lastKiller', credit: 'lastBanner' }] },
      ],
    };
    const p = previewRuleset(r);
    expect(p.items.map((i) => [i.kind, i.actor, i.remainingAfter])).toEqual([
      ['rights', { type: 'both' }, 5],
      ['firstFixed', { type: 'team', team: 'team2' }, 5],
      ['randomBan', { type: 'auto' }, 4],
      ['firstChoice', { type: 'team', team: 'team1' }, 4],
      ['pick', { type: 'role', phaseId: 'b', role: 'second' }, 3],
      ['firstFixed', { type: 'dynamic', desc: 'rightHolder' }, 3],
      ['pick', { type: 'role', phaseId: 'c', role: 'first' }, 2],
      ['firstChoice', { type: 'dynamic', desc: 'rightHolder' }, 2],
      ['pick', { type: 'role', phaseId: 'd', role: 'first' }, 1],
      ['firstFixed', { type: 'role', phaseId: 'a', role: 'second' }, 1],
      ['lastKiller', { type: 'auto' }, 0],
      ['sideToss', { type: 'auto' }, 0],
      ['sideFixed', { type: 'dynamic', desc: 'opponent' }, 0],
      ['sideChoice', { type: 'team', team: 'team2' }, 0],
      ['sideChoice', { type: 'dynamic', desc: 'picker' }, 0],
    ]);
    expect(p.items.filter((i) => i.setIndex !== undefined).map((i) => [i.kind, i.setIndex])).toEqual([
      ['pick', 0],
      ['pick', 1],
      ['pick', 2],
      ['lastKiller', 3],
      ['sideToss', 0],
      ['sideFixed', 1],
      ['sideChoice', 2],
      ['sideChoice', 3],
    ]);
    expect(p.setSources.map((s) => s.kind)).toEqual(['pick', 'pick', 'pick', 'lastKiller']);
    // That ruleset is valid except for the last banner (only a random ban precedes the last killer).
    expect(codes(validateRuleset(r))).toEqual(['last_banner_missing']);
  });

  it('adds no side item for sets whose side is not drafted', () => {
    const r = base({ setCount: 2, sides: [{ type: 'none' }, { type: 'toss' }], blocks: [{ type: 'phase', id: 'p', first: { type: 'toss' }, steps: [pick(), pick('second')] }] });
    expect(previewRuleset(r).items.filter((i) => i.blockId === null).map((i) => [i.kind, i.setIndex])).toEqual([['sideToss', 1]]);
  });

  it('never throws on schema-valid nonsense', () => {
    const r = base({
      pool: [],
      blocks: [
        { type: 'phase', id: 'x', first: { type: 'right' }, steps: [{ type: 'lastKiller', credit: 'none' }, ban(), pick()] },
        { type: 'phase', id: 'y', first: { type: 'samePhase', phaseId: 'zz' }, steps: [pick()] },
      ],
    });
    const p = previewRuleset(r);
    expect(p.remainingAtEnd).toBe(0);
    expect(p.setsProduced).toBe(3);
  });
});
