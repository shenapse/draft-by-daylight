// Localized text for validation issues, preview items, rights and side rules.
import { localName, type Lang, type PreviewActor, type PreviewItem, type Right, type RulesetIssue, type RulesetIssueCode, type SideRule, type TeamSlot } from '@pb/core';
import type { MessageKey, TFn } from '../i18n';
import { rosterIndex } from '../lib/roster';
import { blockAnchor, sectionAnchor, setAnchor, stepAnchor, type SectionId } from './context';

export interface DescribeCtx {
  t: TFn;
  lang: Lang;
  teamName: (t: TeamSlot) => string;
  blockName: (id: string) => string;
}

// ----------------------------------------------------------------------------- issues

const ISSUE_SECTION: Record<RulesetIssueCode, SectionId> = {
  invalid_schema: 'sequence',
  pool_empty: 'pool',
  pool_duplicate: 'pool',
  unknown_killer: 'pool',
  unknown_map: 'pool',
  map_duplicate: 'pool',
  map_rules_length: 'maps',
  map_bans_too_many: 'maps',
  map_rules_per_set: 'maps',
  last_killer_maps_uncredited: 'sequence',
  duplicate_block_id: 'sequence',
  no_blocks: 'sequence',
  empty_phase: 'sequence',
  set_count_mismatch: 'sequence',
  sides_length: 'sets',
  pool_exhausted: 'sequence',
  last_killer_not_one: 'sequence',
  first_unresolved: 'sequence',
  phase_ref_invalid: 'sequence',
  right_phase_invalid: 'sequence',
  rights_same_phase: 'sequence',
  right_target_mismatch: 'sequence',
  side_needs_picker: 'sets',
  last_banner_missing: 'sequence',
  chooser_needs_picker: 'sets',
  killers_left_over: 'pool',
  many_extra_bans: 'sequence',
};

export function issueSection(i: RulesetIssue): SectionId {
  if (i.code === 'invalid_schema') {
    const path = String(i.params?.path ?? '');
    const head = path.split(/[.[\]/]/).find(Boolean) ?? '';
    if (head === 'pool' || head === 'killerMaps') return 'pool';
    if (head === 'mapDraft') return 'maps';
    if (head === 'sides' || head === 'setCount') return 'sets';
    if (head === 'timer') return 'timer';
    if (head === 'name') return 'review';
  }
  if (i.setIndex !== undefined && i.blockId === undefined) return 'sets';
  return ISSUE_SECTION[i.code] ?? 'sequence';
}

/** The element to scroll to for an issue (most specific first). */
export function issueAnchor(i: RulesetIssue): string {
  if (i.blockId !== undefined && i.stepIndex !== undefined) return stepAnchor(i.blockId, i.stepIndex);
  if (i.blockId !== undefined) return blockAnchor(i.blockId);
  if (i.setIndex !== undefined) return setAnchor(i.setIndex);
  return sectionAnchor(issueSection(i));
}

const SLUG_PARAMS = new Set(['killer', 'map']);
const BLOCK_PARAMS = new Set(['phaseId', 'blockId', 'phase', 'block', 'target']);

/** Fill message variables from the issue's params (killer/map slugs and block ids become display names). */
function issueVars(i: RulesetIssue, c: DescribeCtx): Record<string, string | number> {
  const vars: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(i.params ?? {})) {
    if (SLUG_PARAMS.has(k) && typeof v === 'string') {
      const x = k === 'killer' ? rosterIndex.killer(v) : rosterIndex.map(v);
      vars[k] = x ? localName(x, c.lang) : v;
    } else if (BLOCK_PARAMS.has(k) && typeof v === 'string') {
      vars[k] = c.blockName(v);
    } else vars[k] = v;
  }
  return vars;
}

export function issueMessage(i: RulesetIssue, c: DescribeCtx): string {
  const key = `editor.issue.${i.code}` as MessageKey;
  const s = c.t(key, issueVars(i, c));
  // Any variable the engine did not supply: drop the parenthesised part, else show a dash.
  return s.replace(/\s*[(（][^()（）]*\{[a-zA-Z]+\}[^()（）]*[)）]/g, '').replace(/\{[a-zA-Z]+\}/g, '–');
}

/** Where the issue is, e.g. "Primary bans · Step 3" or "Set 2"; null for whole-ruleset issues. */
export function issueWhere(i: RulesetIssue, c: DescribeCtx): string | null {
  const parts: string[] = [];
  if (i.blockId !== undefined) parts.push(c.blockName(i.blockId));
  if (i.stepIndex !== undefined) parts.push(c.t('editor.where.step', { n: i.stepIndex + 1 }));
  if (i.run !== undefined) parts.push(c.t('editor.where.round', { n: i.run + 1 }));
  if (i.setIndex !== undefined) parts.push(c.t('editor.where.set', { n: i.setIndex + 1 }));
  return parts.length ? parts.join(' · ') : null;
}

// ----------------------------------------------------------------------------- preview

export function actorText(a: PreviewActor, c: DescribeCtx, firstTeamOf: (phaseId: string) => TeamSlot | null): string {
  switch (a.type) {
    case 'team':
      return c.teamName(a.team);
    case 'both':
      return c.t('editor.actor.both');
    case 'auto':
      return c.t('editor.actor.auto');
    case 'dynamic':
      return c.t(`editor.actor.${a.desc}`);
    case 'role': {
      const role = c.t(a.role === 'first' ? 'editor.actor.firstOf' : 'editor.actor.secondOf', { phase: c.blockName(a.phaseId) });
      const first = firstTeamOf(a.phaseId);
      if (!first) return role;
      const team = a.role === 'first' ? first : first === 'team1' ? 'team2' : 'team1';
      return `${c.teamName(team)} (${role})`;
    }
  }
}

/** The team an actor resolves to, if fixed (for coloring; the text always carries the name). */
export function actorTeam(a: PreviewActor, firstTeamOf: (phaseId: string) => TeamSlot | null): TeamSlot | null {
  if (a.type === 'team') return a.team;
  if (a.type === 'role') {
    const f = firstTeamOf(a.phaseId);
    if (!f) return null;
    return a.role === 'first' ? f : f === 'team1' ? 'team2' : 'team1';
  }
  return null;
}

export function previewActionText(item: PreviewItem, c: DescribeCtx): string {
  const phase = item.blockId ? c.blockName(item.blockId) : '';
  const set = item.setIndex !== undefined ? item.setIndex + 1 : 0;
  switch (item.kind) {
    case 'rights':
      return c.t('editor.pv.rights');
    case 'firstToss':
      return c.t('editor.pv.firstToss', { phase });
    case 'firstChoice':
      return c.t('editor.pv.firstChoice', { phase });
    case 'firstFixed':
      return c.t('editor.pv.firstFixed', { phase });
    case 'ban':
      return c.t('editor.pv.ban');
    case 'pick':
      return c.t('editor.pv.pick', { set });
    case 'randomBan':
      return c.t('editor.pv.randomBan');
    case 'lastKiller':
      return c.t('editor.pv.lastKiller', { set });
    case 'mapBan':
      return c.t('editor.pv.mapBan', { set });
    case 'mapPick':
      return c.t('editor.pv.mapPick', { set });
    case 'sideToss':
      return c.t('editor.pv.sideToss', { set });
    case 'sideChoice':
      return c.t('editor.pv.sideChoice', { set });
    case 'sideFixed':
      return c.t('editor.pv.sideFixed', { set });
  }
}

// ----------------------------------------------------------------------------- rights and sides

export function rightText(r: Right, c: DescribeCtx): string {
  return c.t(`editor.right.${r.kind}.desc`, { phase: c.blockName(r.phaseId) });
}

/** Side rules as one flat value for a <select>. */
export type SideValue = 'picker' | 'opponent' | 'toss' | 'choice:picker' | 'choice:opponent' | 'choice:team1' | 'choice:team2' | 'none';
export const SIDE_VALUES: readonly SideValue[] = ['picker', 'opponent', 'toss', 'choice:picker', 'choice:opponent', 'choice:team1', 'choice:team2', 'none'];

export function sideToValue(s: SideRule): SideValue {
  return s.type === 'choice' ? `choice:${s.chooser}` : s.type;
}

export function valueToSide(v: SideValue): SideRule {
  if (v.startsWith('choice:')) return { type: 'choice', chooser: v.slice(7) as 'picker' | 'opponent' | TeamSlot };
  return { type: v as 'picker' | 'opponent' | 'toss' | 'none' };
}

export function sideText(v: SideValue, c: DescribeCtx): string {
  switch (v) {
    case 'picker':
      return c.t('editor.side.picker');
    case 'opponent':
      return c.t('editor.side.opponent');
    case 'toss':
      return c.t('editor.side.toss');
    case 'choice:picker':
      return c.t('editor.side.choicePicker');
    case 'choice:opponent':
      return c.t('editor.side.choiceOpponent');
    case 'choice:team1':
      return c.t('editor.side.choiceTeam', { team: c.teamName('team1') });
    case 'choice:team2':
      return c.t('editor.side.choiceTeam', { team: c.teamName('team2') });
    case 'none':
      return c.t('editor.side.none');
  }
}
