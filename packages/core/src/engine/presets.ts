// Simple preset and the blank Custom ruleset.
import { RULESET_SCHEMA_VERSION, type Role, type Ruleset, type Step } from '../ruleset';
import type { RulesetIssue, SimpleOptions } from './types';

/** Actor of the i-th ban/pick in one continuous pattern. */
export function simpleActor(order: SimpleOptions['order'], i: number): Role {
  if (order === 'alternating') return i % 2 === 0 ? 'first' : 'second';
  return ((i + 1) >> 1) % 2 === 0 ? 'first' : 'second';
}

export function simpleExtraBans(o: Pick<SimpleOptions, 'bansPerTeam' | 'setCount'> & { poolSize: number }): number {
  if (o.setCount % 2 === 0) return 0;
  return o.poolSize - 2 * o.bansPerTeam - (o.setCount - 1) - 1;
}

/** Extra bans for an odd set count: warn above this. */
const EXTRA_BANS_WARN = 4;

export function manyExtraBansIssue(o: Pick<SimpleOptions, 'bansPerTeam' | 'setCount'>, poolSize: number): RulesetIssue | null {
  const extra = simpleExtraBans({ ...o, poolSize });
  return extra > EXTRA_BANS_WARN ? { code: 'many_extra_bans', severity: 'warning', params: { extra, suggest: poolSize - extra } } : null;
}

export function buildSimpleRuleset(o: SimpleOptions): Ruleset {
  const odd = o.setCount % 2 === 1;
  const bans = Math.max(0, Math.floor(2 * o.bansPerTeam));
  const picks = Math.max(0, odd ? o.setCount - 1 : o.setCount);
  const extra = odd ? Math.max(0, simpleExtraBans({ bansPerTeam: o.bansPerTeam, setCount: o.setCount, poolSize: o.pool.length })) : 0;

  const steps: Step[] = [];
  let i = 0;
  for (let k = 0; k < bans; k++) steps.push({ type: 'ban', actor: simpleActor(o.order, i++) });
  for (let k = 0; k < picks; k++) steps.push({ type: 'pick', actor: simpleActor(o.order, i++) });
  if (odd) {
    for (let k = 0; k < extra; k++) steps.push({ type: 'ban', actor: simpleActor(o.order, i++) });
    steps.push({ type: 'lastKiller', credit: 'lastBanner' });
  }

  return {
    schemaVersion: RULESET_SCHEMA_VERSION,
    name: o.name,
    pool: [...o.pool],
    killerMaps: { ...(o.killerMaps ?? {}) },
    setCount: o.setCount,
    sides: Array.from({ length: Math.max(0, o.setCount) }, () => ({ type: 'picker' as const })),
    timer: { defaultSec: null },
    blocks: [{ type: 'phase', id: 'draft', first: { type: 'toss' }, steps }],
  };
}

export function emptyRuleset(): Ruleset {
  return {
    schemaVersion: RULESET_SCHEMA_VERSION,
    name: '',
    pool: [],
    killerMaps: {},
    setCount: 1,
    sides: [{ type: 'picker' }],
    timer: { defaultSec: null },
    blocks: [{ type: 'phase', id: 'p1', first: { type: 'toss' }, steps: [] }],
  };
}
