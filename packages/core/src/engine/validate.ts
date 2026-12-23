// Ruleset validation: typed issues for the editor and for room creation.
import { RulesetSchema, mapsOf, needsMapDraft, phaseSteps, stepCount, stepSource, type Ruleset } from '../ruleset';
import type { Roster } from '../roster';
import type { RulesetIssue, RulesetIssueCode } from './types';

const MAX_SCHEMA_ISSUES = 5;

export function validateRuleset(input: unknown, roster?: Roster): RulesetIssue[] {
  const parsed = RulesetSchema.safeParse(input);
  if (!parsed.success) {
    return parsed.error.issues.slice(0, MAX_SCHEMA_ISSUES).map((i) => ({
      code: 'invalid_schema' as const,
      severity: 'error' as const,
      params: { path: i.path.map((p) => String(p)).join('.'), message: i.message },
    }));
  }
  return validateParsed(parsed.data, roster);
}

function validateParsed(r: Ruleset, roster?: Roster): RulesetIssue[] {
  const issues: RulesetIssue[] = [];
  const add = (code: RulesetIssueCode, extra: Omit<RulesetIssue, 'code' | 'severity'> = {}, severity: RulesetIssue['severity'] = 'error') =>
    issues.push({ code, severity, ...extra });

  // ---- pool
  if (r.pool.length === 0) add('pool_empty');
  const seen = new Set<string>();
  const reportedDup = new Set<string>();
  for (const k of r.pool) {
    if (seen.has(k) && !reportedDup.has(k)) {
      reportedDup.add(k);
      add('pool_duplicate', { params: { killer: k } });
    }
    seen.add(k);
  }
  if (roster) {
    const killers = new Set(roster.killers.map((k) => k.id));
    const maps = new Set(roster.maps.map((m) => m.id));
    for (const k of seen) if (!killers.has(k)) add('unknown_killer', { params: { killer: k } });
    for (const k of seen) {
      for (const m of mapsOf(r.killerMaps, k)) if (!maps.has(m)) add('unknown_map', { params: { killer: k, map: m } });
    }
  }
  for (const k of seen) {
    const listed = Object.prototype.hasOwnProperty.call(r.killerMaps, k) ? r.killerMaps[k] : undefined;
    if (!Array.isArray(listed)) continue;
    for (const m of new Set(listed.filter((x, i) => listed.indexOf(x) !== i))) add('map_duplicate', { params: { killer: k, map: m } });
  }
  const mapDraft = needsMapDraft(r);

  // ---- block structure
  if (r.blocks.length === 0) add('no_blocks');
  const ids = new Set<string>();
  const reportedIds = new Set<string>();
  for (const b of r.blocks) {
    if (ids.has(b.id) && !reportedIds.has(b.id)) {
      reportedIds.add(b.id);
      add('duplicate_block_id', { blockId: b.id, params: { blockId: b.id } });
    }
    ids.add(b.id);
  }

  // ---- per block, in order
  let remaining = r.pool.length;
  let teamBans = 0;
  /** Credit of each produced set: 'team' (pick or credited last killer) or 'none'. */
  const setCredit: ('team' | 'none')[] = [];
  const phaseIndex = (id: string, before: number) => {
    for (let i = 0; i < before; i++) {
      const b = r.blocks[i]!;
      if (b.type === 'phase' && b.id === id) return i;
    }
    return -1;
  };

  r.blocks.forEach((b, bi) => {
    if (b.type === 'rights') {
      b.rights.forEach((right) => {
        const target = r.blocks.findIndex((x, xi) => xi > bi && x.type === 'phase' && x.id === right.phaseId);
        if (target < 0) {
          add('right_phase_invalid', { blockId: b.id, params: { phaseId: right.phaseId } });
          return;
        }
        const tb = r.blocks[target]!;
        if (tb.type === 'phase' && tb.first.type !== 'right') {
          add('right_target_mismatch', { blockId: b.id, params: { phaseId: right.phaseId } });
        }
      });
      if (b.rights[0].phaseId === b.rights[1].phaseId) add('rights_same_phase', { blockId: b.id, params: { phaseId: b.rights[0].phaseId } });
      return;
    }

    // phase
    if (b.steps.length === 0) add('empty_phase', { blockId: b.id }, 'warning');
    const f = b.first;
    if (f.type === 'samePhase' || f.type === 'oppositePhase') {
      if (phaseIndex(f.phaseId, bi) < 0) add('phase_ref_invalid', { blockId: b.id, params: { phaseId: f.phaseId } });
    } else if (f.type === 'right') {
      let count = 0;
      for (let i = 0; i < bi; i++) {
        const x = r.blocks[i]!;
        if (x.type === 'rights') count += x.rights.filter((rt) => rt.phaseId === b.id).length;
      }
      if (count !== 1) add('first_unresolved', { blockId: b.id, params: { rights: count } });
    }

    // A step that fails in several runs of a repeated phase is reported for the first one only.
    const reported = new Set<string>();
    const addAt = (index: number, code: RulesetIssueCode, params?: RulesetIssue['params']) => {
      const { step, run } = stepSource(b, index);
      if (reported.has(`${step}:${code}`)) return;
      reported.add(`${step}:${code}`);
      add(code, { blockId: b.id, stepIndex: step, ...(stepCount(b) > b.steps.length ? { run } : {}), ...(params ? { params } : {}) });
    };
    phaseSteps(b).forEach((s, si) => {
      switch (s.type) {
        case 'ban':
        case 'pick':
        case 'randomBan':
          if (remaining < 1) addAt(si, 'pool_exhausted');
          remaining = Math.max(0, remaining - 1);
          if (s.type === 'ban') teamBans++;
          if (s.type === 'pick') setCredit.push('team');
          break;
        case 'lastKiller':
          if (remaining !== 1) addAt(si, 'last_killer_not_one', { remaining });
          remaining = 0;
          if (s.credit !== 'none' && teamBans === 0) addAt(si, 'last_banner_missing');
          // The map draft's teams are the killer's picker and their opponent.
          if (s.credit === 'none' && mapDraft) addAt(si, 'last_killer_maps_uncredited');
          setCredit.push(s.credit === 'none' ? 'none' : 'team');
          break;
      }
    });
  });

  // ---- sets
  if (setCredit.length !== r.setCount) add('set_count_mismatch', { params: { produced: setCredit.length, expected: r.setCount } });
  if (r.sides.length !== r.setCount) add('sides_length', { params: { produced: r.sides.length, expected: r.setCount } });
  if (r.mapDraft && 'byCount' in r.mapDraft) {
    for (const [count, rule] of Object.entries(r.mapDraft.byCount)) {
      if (rule.type === 'veto' && rule.bans > Number(count) - 1) add('map_bans_too_many', { params: { count: Number(count), bans: rule.bans, max: Number(count) - 1 } });
    }
  } else if (r.mapDraft && r.mapDraft.sets.length !== r.setCount) add('map_rules_length', { params: { produced: r.mapDraft.sets.length, expected: r.setCount } });
  setCredit.forEach((credit, setIndex) => {
    if (credit !== 'none' || setIndex >= r.setCount) return;
    const rule = r.sides[setIndex] ?? { type: 'picker' as const };
    if (rule.type === 'picker' || rule.type === 'opponent') add('side_needs_picker', { setIndex });
    else if (rule.type === 'choice' && (rule.chooser === 'picker' || rule.chooser === 'opponent')) add('chooser_needs_picker', { setIndex });
  });

  return issues;
}
