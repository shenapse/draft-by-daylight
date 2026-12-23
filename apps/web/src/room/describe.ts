// Turns draft/room data into localized text. Shared by the live room, the result page and
// "Copy as text", so every place says the same thing the same way.
import {
  killersByMapCount,
  mapRuleOf,
  mapTiming,
  needsMapDraft,
  type MapRule,
  type SetTeam,
  finalDraftEntries,
  localName,
  otherTeam,
  type Block,
  type DraftHistoryEntry,
  type DraftSet,
  type FirstSource,
  type InviteKind,
  type Lang,
  type PendingItem,
  type PhaseBlock,
  type ResultDoc,
  type Right,
  type RightsBlock,
  type RoomHistoryEntry,
  type RosterIndex,
  type Ruleset,
  type SideNames,
  type SideRule,
  type Step,
  type TeamSlot,
  type TossPurpose,
} from '@pb/core';
import type { MessageKey, TFn, Vars } from '../i18n';
import { sidePlaceholder } from '../lib/sideNames';

export interface DescribeCtx {
  t: TFn;
  lang: Lang;
  ruleset: Ruleset;
  roster: RosterIndex;
  /** As shown: a placeholder stands in for a missing name (`shownTeamNames`). */
  teamNames: readonly [string, string];
  /** Where the names come from; absent = fixed. */
  sideNames?: SideNames;
  /** Participant names may appear (live room only; results name nobody but the sides). */
  includeNames?: boolean;
}

const k = (s: string) => s as MessageKey;

/** Put a parenthetical before the sentence's final period: "X banned Y (entered by staff)." */
function withSuffix(s: string, suffix: string): string {
  const m = /[.。]$/.exec(s);
  if (!m) return `${s} ${suffix}`;
  const body = s.slice(0, -1);
  return m[0] === '。' ? `${body}${suffix}。` : `${body} ${suffix}.`;
}

/** A text that has its own wording for rooms whose sides are single players (`<key>.player`). */
export type SideTextKey = { [K in MessageKey]: `${K}.player` extends MessageKey ? K : never }[MessageKey];

/** The text for this kind of room: no "team" or "captain" where each side is one player. */
export const sideText = (c: Pick<DescribeCtx, 't' | 'sideNames'>, key: SideTextKey, vars?: Vars): string =>
  c.t(c.sideNames === 'player' ? `${key}.player` : key, vars);

export const teamName = (c: DescribeCtx, s: TeamSlot): string => c.teamNames[s === 'team1' ? 0 : 1];

export function killerName(c: Pick<DescribeCtx, 'roster' | 'lang'>, slug: string): string {
  const x = c.roster.killer(slug);
  return x ? localName(x, c.lang) : slug;
}

export function mapName(c: Pick<DescribeCtx, 'roster' | 'lang'>, slug: string | null): string | null {
  if (!slug) return null;
  const x = c.roster.map(slug);
  return x ? localName(x, c.lang) : slug;
}

/** Several maps in one line, or null for none. */
export const mapNames = (c: Pick<DescribeCtx, 'roster' | 'lang' | 't'>, slugs: readonly string[]): string | null =>
  slugs.map((s) => mapName(c, s)).join(c.t('room.list.sep')) || null;

export function findBlock(r: Ruleset, id: string): Block | undefined {
  return r.blocks.find((b) => b.id === id);
}

/** Display label of a block: its own label, else "Phase 2" / "Rights request 1". */
export function blockLabel(c: Pick<DescribeCtx, 't' | 'ruleset'>, id: string): string {
  const b = findBlock(c.ruleset, id);
  if (!b) return id;
  if (b.label?.trim()) return b.label.trim();
  const same = c.ruleset.blocks.filter((x) => x.type === b.type);
  const n = same.indexOf(b) + 1;
  return b.type === 'phase' ? c.t('room.phaseN', { n }) : c.t('room.rightsN', { n });
}

/** The verb a phase is about: what its first team action is. */
function phaseVerb(r: Ruleset, phaseId: string): 'ban' | 'pick' | 'act' {
  const b = findBlock(r, phaseId);
  if (!b || b.type !== 'phase') return 'act';
  const s = b.steps.find((x) => x.type === 'ban' || x.type === 'pick');
  return s ? (s.type as 'ban' | 'pick') : 'act';
}

/** "Choose who bans first in Primary bans", "Pick second in Primary picks". */
export function describeRight(c: Pick<DescribeCtx, 't' | 'ruleset'>, right: Right): string {
  return c.t(k(`room.right.${right.kind}.${phaseVerb(c.ruleset, right.phaseId)}`), { phase: blockLabel(c, right.phaseId) });
}

export function rightsBlock(r: Ruleset, id: string): RightsBlock | undefined {
  const b = findBlock(r, id);
  return b?.type === 'rights' ? b : undefined;
}

function rightAt(c: DescribeCtx, blockId: string, i: 0 | 1): string {
  const b = rightsBlock(c.ruleset, blockId);
  const r = b?.rights[i];
  return r ? describeRight(c, r) : `#${i + 1}`;
}

function setNo(i: number) {
  return i + 1;
}

// ----------------------------------------------------------------------------- history

/** One public draft history entry as a sentence. */
export function describeDraftEntry(c: DescribeCtx, e: DraftHistoryEntry): string {
  const t = c.t;
  const s = describeDraftCore(c, e);
  return e.byStaff && e.type !== 'override' ? withSuffix(s, t('history.byStaffSuffix')) : s;
}

function describeDraftCore(c: DescribeCtx, e: DraftHistoryEntry): string {
  const t = c.t;
  switch (e.type) {
    case 'toss': {
      const team = teamName(c, e.winner);
      const parts = e.key.split(':');
      if (e.purpose === 'phaseFirst') return t('history.toss.phaseFirst', { team, phase: blockLabel(c, parts[1] ?? '') });
      if (e.purpose === 'phaseChooser') return t('history.toss.phaseChooser', { team, phase: blockLabel(c, parts[1] ?? '') });
      if (e.purpose === 'rightsClash') return t('history.toss.rightsClash', { team });
      return t('history.toss.side', { team, set: setNo(Number(parts[1] ?? 0)) });
    }
    case 'first': {
      const vars = { team: teamName(c, e.team), phase: blockLabel(c, e.phaseId), chooser: e.chooser ? teamName(c, e.chooser) : '' };
      if (e.via === 'choice' && e.chooser) return t('history.first.choice', vars);
      return t(k(`history.first.${e.via}`), vars);
    }
    case 'rightsRevealed':
      return t('history.rightsRevealed', {
        team1: teamName(c, 'team1'),
        right1: rightAt(c, e.blockId, e.requests.team1),
        team2: teamName(c, 'team2'),
        right2: rightAt(c, e.blockId, e.requests.team2),
      }) + (e.round === 2 ? ` ${t('history.round2')}` : '');

    case 'rightsResolved': {
      const s = t('history.rightsResolved', {
        teamA: teamName(c, e.holders[0]),
        rightA: rightAt(c, e.blockId, 0),
        teamB: teamName(c, e.holders[1]),
        rightB: rightAt(c, e.blockId, 1),
      });
      return e.resolvedBy === 'distinct' ? s : withSuffix(s, t(k(`history.resolvedBy.${e.resolvedBy}`)));
    }
    case 'ban':
      if (e.random || !e.team) return t('history.randomBan', { killer: killerName(c, e.killer) });
      return t('history.ban', { team: teamName(c, e.team), killer: killerName(c, e.killer) });
    case 'pick':
      return t('history.pick', { team: teamName(c, e.team), killer: killerName(c, e.killer), set: setNo(e.setIndex) });
    case 'lastKiller':
      return e.team
        ? t('history.lastKiller', { killer: killerName(c, e.killer), set: setNo(e.setIndex), team: teamName(c, e.team) })
        : t('history.lastKillerNone', { killer: killerName(c, e.killer), set: setNo(e.setIndex) });
    case 'mapBan':
    case 'mapPick':
      return t(k(`history.${e.type}`), { team: teamName(c, e.team), map: mapName(c, e.map) ?? '', set: setNo(e.setIndex), killer: killerName(c, e.killer) });
    case 'mapAuto':
      return t('history.mapAuto', { map: mapName(c, e.map) ?? '', set: setNo(e.setIndex), killer: killerName(c, e.killer) });
    case 'side': {
      const vars = { team: teamName(c, e.killerFirst), set: setNo(e.setIndex), chooser: e.chooser ? teamName(c, e.chooser) : '' };
      if (e.via === 'choice' && e.chooser) return t('history.side.choice', vars);
      return t(k(`history.side.${e.via}`), vars);
    }
    case 'override': {
      const parts: string[] = [];
      if (e.killer) parts.push(t('history.override.killer', { from: e.previousKiller ? killerName(c, e.previousKiller) : '—', to: killerName(c, e.killer) }));
      if (e.killerFirst) parts.push(t('history.override.side', { team: teamName(c, e.killerFirst) }));
      return t('history.override', { set: setNo(e.setIndex), what: parts.join(t('room.list.sep')) });
    }
  }
}

const INVITE_KEYS: Record<InviteKind, MessageKey> = {
  team1: 'room.links.team',
  team2: 'room.links.team',
  open: 'room.links.open',
  manage: 'room.links.manage',
};

export function inviteLabel(c: Pick<DescribeCtx, 't' | 'teamNames' | 'sideNames'>, which: InviteKind, mode?: 'staffed' | 'selfService'): string {
  // The link is for a seat, not for whoever sits there now.
  if (which === 'team1' || which === 'team2')
    return c.t(INVITE_KEYS[which], { team: c.sideNames === 'player' ? sidePlaceholder(which, 'player', c.t) : c.teamNames[which === 'team1' ? 0 : 1] });
  if (which === 'manage' && mode === 'selfService') return c.t('room.links.setup');
  return c.t(INVITE_KEYS[which]);
}

/** One room history entry (draft entries and interventions). */
export function describeHistory(c: DescribeCtx, h: RoomHistoryEntry): string {
  const t = c.t;
  switch (h.type) {
    case 'draft':
      return describeDraftEntry(c, h.entry);
    case 'started':
      return h.forced ? sideText(c, 'history.startedForced') : t('history.started');
    case 'restarted':
      return t('history.restarted');
    case 'paused':
      return t('history.paused');
    case 'resumed':
      return t('history.resumed');
    case 'undo': {
      // Each entry is a full sentence; Japanese sentences end in 。 and need no separator.
      const what = h.undone.map((e) => describeDraftEntry(c, e)).join(c.lang === 'ja' ? '' : ' ') || '—';
      if (h.byStaff) return t('history.undo.staff', { what });
      if (h.requestedBy && h.approvedBy)
        return t('history.undo.approved', { what, requester: teamName(c, h.requestedBy), approver: teamName(c, h.approvedBy) });
      return t('history.undo.plain', { what });
    }
    case 'undoRequested':
      return t('history.undoRequested', { team: teamName(c, h.team) });
    case 'undoDeclined':
      return t('history.undoDeclined', { team: teamName(c, h.team) });
    case 'abandonRequested':
      return t('history.abandonRequested', { team: teamName(c, h.team) });
    case 'abandonDeclined':
      return t('history.abandonDeclined', { team: teamName(c, h.team) });
    case 'abandoned':
      if (h.byStaff) return t('history.abandoned.staff');
      if (h.requestedBy && h.approvedBy)
        return t('history.abandoned.agreed', { requester: teamName(c, h.requestedBy), approver: teamName(c, h.approvedBy) });
      return t('history.abandoned.plain');
    case 'captain':
      if (c.sideNames === 'player') {
        // The side is called after this very player: name the seat instead.
        const side = sidePlaceholder(h.team, 'player', t);
        if (!c.includeNames) return t('history.player.anon', { side });
        return t(h.via === 'auto' ? 'history.player.joined' : h.via === 'takeover' ? 'history.player.takeover' : 'history.player.became', {
          name: h.participantName,
          side,
        });
      }
      return c.includeNames
        ? t(k(`history.captain.${h.via}`), { name: h.participantName, team: teamName(c, h.team) })
        : t('history.captainAnon', { team: teamName(c, h.team) });
    case 'removed':
      return c.includeNames ? t('history.removed', { name: h.participantName }) : t('history.removedAnon');
    case 'invitesRegenerated':
      return t('history.invitesRegenerated', { which: inviteLabel(c, h.which) });
    case 'finalizeConfirmed':
      return h.by === 'staff' ? t('history.finalizeConfirmed.staff') : t('history.finalizeConfirmed.team', { team: teamName(c, h.by) });
    case 'finalized':
      return t('history.finalized');
    case 'rulesEdited':
      return t('history.rulesEdited');
  }
}

/** History entries safe for a shared result (no names). */
export function publicHistory(h: readonly RoomHistoryEntry[]): RoomHistoryEntry[] {
  return h.filter((x) => x.type !== 'captain' && x.type !== 'removed');
}

// ----------------------------------------------------------------------------- pending

export interface PendingText {
  /** Phase or block the item belongs to. */
  phase: string;
  /** What is required, without the team ("Ban a killer"). */
  action: string;
  /** Kind for styling. */
  tone: 'ban' | 'pick' | 'neutral';
}

export function describePending(c: DescribeCtx, p: PendingItem): PendingText {
  const t = c.t;
  switch (p.type) {
    case 'select':
      return {
        phase: blockLabel(c, p.phaseId),
        action: p.kind === 'ban' ? t('room.pending.ban') : t('room.pending.pick', { set: setNo(p.setIndex ?? 0) }),
        tone: p.kind,
      };
    case 'chooseFirst':
      return { phase: blockLabel(c, p.phaseId), action: t('room.pending.chooseFirst', { phase: blockLabel(c, p.phaseId) }), tone: 'neutral' };
    case 'chooseSide':
      return { phase: t('room.sides'), action: t('room.pending.chooseSide', { set: setNo(p.setIndex) }), tone: 'neutral' };
    case 'selectMap':
      return {
        phase: p.phaseId ? blockLabel(c, p.phaseId) : t('room.maps'),
        action: t(p.kind === 'ban' ? 'room.pending.mapBan' : 'room.pending.mapPick', { set: setNo(p.setIndex) }),
        tone: p.kind,
      };
    case 'rights':
      return {
        phase: blockLabel(c, p.blockId),
        action: p.round === 2 ? t('room.pending.rights2') : t('room.pending.rights'),
        tone: 'neutral',
      };
    case 'confirmToss':
      return { phase: t('room.toss.title'), action: t('room.pending.confirmToss'), tone: 'neutral' };
  }
}

/** What each team gets from a coin toss ("Ban first in Phase 1" / "Ban second in Phase 1"). */
export function tossOutcomes(
  c: DescribeCtx,
  toss: { key: string; purpose: TossPurpose; winner: TeamSlot },
  history: readonly DraftHistoryEntry[],
): Record<TeamSlot, string> {
  const t = c.t;
  const parts = toss.key.split(':');
  const id = parts[1] ?? '';
  const loser = otherTeam(toss.winner);
  const out = (won: string, lost: string) => ({ [toss.winner]: won, [loser]: lost }) as Record<TeamSlot, string>;
  switch (toss.purpose) {
    case 'phaseFirst':
      return out(describeRight(c, { kind: 'goFirst', phaseId: id }), describeRight(c, { kind: 'goSecond', phaseId: id }));
    case 'phaseChooser':
      return out(describeRight(c, { kind: 'chooseFirst', phaseId: id }), sideText(c, 'room.toss.outcome.otherChooses', { phase: blockLabel(c, id) }));
    case 'rightsClash': {
      // Both teams requested the same right: the winner gets it, the other team the other right.
      const revealed = [...history].reverse().find((e) => e.type === 'rightsRevealed' && e.blockId === id);
      const choice = revealed?.type === 'rightsRevealed' ? revealed.requests.team1 : 0;
      return out(rightAt(c, id, choice), rightAt(c, id, choice === 0 ? 1 : 0));
    }
    case 'side': {
      const set = setNo(Number(id));
      return out(t('room.toss.outcome.killerFirst', { set }), t('room.toss.outcome.survivorFirst', { set }));
    }
  }
}

// ----------------------------------------------------------------------------- ruleset summary

function describeFirst(c: DescribeCtx, f: FirstSource): string {
  const t = c.t;
  switch (f.type) {
    case 'team':
      return t('room.rules.first.team', { team: teamName(c, f.team) });
    case 'toss':
      return t('room.rules.first.toss');
    case 'choice':
      return f.chooser.type === 'team' ? t('room.rules.first.choiceTeam', { team: teamName(c, f.chooser.team) }) : t('room.rules.first.choiceToss');
    case 'right':
      return t('room.rules.first.right');
    case 'samePhase':
      return t('room.rules.first.same', { phase: blockLabel(c, f.phaseId) });
    case 'oppositePhase':
      return t('room.rules.first.opposite', { phase: blockLabel(c, f.phaseId) });
  }
}

function describeSteps(c: DescribeCtx, steps: readonly Step[]): string {
  const t = c.t;
  const out: string[] = [];
  let i = 0;
  while (i < steps.length) {
    const s = steps[i]!;
    if (s.type === 'ban' || s.type === 'pick') {
      const roles: string[] = [];
      let j = i;
      while (j < steps.length && steps[j]!.type === s.type) {
        const x = steps[j] as Extract<Step, { type: 'ban' | 'pick' }>;
        roles.push(t(x.actor === 'first' ? 'room.rules.roleF' : 'room.rules.roleS'));
        j++;
      }
      out.push(t(s.type === 'ban' ? 'room.rules.steps.ban' : 'room.rules.steps.pick', { n: roles.length, order: roles.join(' ') }));
      i = j;
    } else if (s.type === 'randomBan') {
      let j = i;
      while (j < steps.length && steps[j]!.type === 'randomBan') j++;
      out.push(t('room.rules.steps.random', { n: j - i }));
      i = j;
    } else {
      out.push(t(k(`room.rules.steps.last.${s.credit}`)));
      i++;
    }
  }
  return out.join(t('room.list.sep'));
}

function describeSide(c: DescribeCtx, s: SideRule): string {
  const t = c.t;
  if (s.type === 'choice') {
    const who = s.chooser === 'picker' || s.chooser === 'opponent' ? t(k(`room.rules.side.who.${s.chooser}`)) : teamName(c, s.chooser);
    return t('room.rules.side.choice', { who });
  }
  return t(k(`room.rules.side.${s.type}`));
}

/** `count`: how many maps the rule is for, where known. */
function describeMapRule(c: DescribeCtx, rule: MapRule, count = Infinity): string {
  const t = c.t;
  const who = (x: SetTeam) => t(k(`room.rules.side.who.${x}`));
  if (rule.type !== 'veto') return t('room.rules.map.pick', { who: who(rule.type) });
  if (rule.bans >= count - 1) return t('room.rules.map.vetoAll', { n: count - 1, first: who(rule.first) });
  return t('room.rules.map.veto', { n: rule.bans, first: who(rule.first), who: who(rule.pick) });
}

function describeClash(c: DescribeCtx, b: RightsBlock): string {
  const t = c.t;
  if (b.clash.type === 'priority') return t('room.rules.clash.priority', { team: teamName(c, b.clash.team) });
  return t(k(`room.rules.clash.${b.clash.type}`));
}

export interface RuleLine {
  title: string;
  text: string;
}

/**
 * Human-readable ruleset: sequence blocks, sides, timer, pool size. With `hideOpenSides`, a ruleset
 * that leaves every starting side out of the draft says nothing about sides.
 */
export function rulesetSummary(c: DescribeCtx, hideOpenSides = false): RuleLine[] {
  const t = c.t;
  const r = c.ruleset;
  const lines: RuleLine[] = [
    { title: t('room.rules.sets'), text: t('room.rules.setsValue', { n: r.setCount }) },
    { title: t('room.rules.pool'), text: t('room.rules.poolValue', { n: r.pool.length }) },
  ];
  for (const b of r.blocks) {
    if (b.type === 'rights') {
      lines.push({
        title: blockLabel(c, b.id),
        text: `${t('room.rules.rights', { a: describeRight(c, b.rights[0]), b: describeRight(c, b.rights[1]) })} ${describeClash(c, b)}`,
      });
    } else {
      const p = b as PhaseBlock;
      const timer = p.timerSec === null ? ` ${t('room.rules.timerOffHere')}` : p.timerSec ? ` ${t('room.rules.timerHere', { s: p.timerSec })}` : '';
      const repeat = p.repeat && p.repeat.times > 1 ? ` ${t(p.repeat.swap ? 'room.rules.repeatSwap' : 'room.rules.repeat', { n: p.repeat.times })}` : '';
      lines.push({ title: blockLabel(c, p.id), text: `${describeFirst(c, p.first)}${t('room.list.sep')}${describeSteps(c, p.steps)}${repeat}${timer}` });
    }
  }
  if (needsMapDraft(r)) {
    lines.push({ title: t('room.rules.maps'), text: t(k(`room.rules.maps.${mapTiming(r)}`)) });
    const counts = killersByMapCount(r).map((x) => x.count).filter((n) => n > 1);
    // Rules from before they went by the number of maps have one per set.
    const perSet = !!r.mapDraft && 'sets' in r.mapDraft;
    const rules = perSet
      ? Array.from({ length: r.setCount }, (_, i) => describeMapRule(c, mapRuleOf(r, i, 0)))
      : counts.map((n) => describeMapRule(c, mapRuleOf(r, 0, n), n));
    if (!perSet) rules.forEach((x, i) => lines.push({ title: t('room.rules.mapCount', { n: counts[i]! }), text: x }));
    else if (rules.every((x) => x === rules[0])) lines.push({ title: t('room.rules.mapRule'), text: t('room.rules.allSets', { rule: rules[0]! }) });
    else rules.forEach((x, i) => lines.push({ title: t('room.rules.mapSet', { set: i + 1 }), text: x }));
  }
  const sides = hideOpenSides && r.sides.every((s) => s.type === 'none') ? [] : r.sides.map((s) => describeSide(c, s));
  if (sides.length && sides.every((s) => s === sides[0])) lines.push({ title: t('room.rules.sidesTitle'), text: t('room.rules.allSets', { rule: sides[0]! }) });
  else sides.forEach((s, i) => lines.push({ title: t('room.rules.sideSet', { set: i + 1 }), text: s }));
  lines.push({
    title: t('room.rules.timer'),
    text: r.timer.defaultSec ? t('room.rules.timerValue', { s: r.timer.defaultSec }) : t('room.rules.timerOff'),
  });
  return lines;
}

// ----------------------------------------------------------------------------- formatting

export function fmtDateTime(lang: Lang, ms: number): string {
  return new Intl.DateTimeFormat(lang === 'ja' ? 'ja-JP' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(ms);
}

export function fmtTime(lang: Lang, ms: number): string {
  return new Intl.DateTimeFormat(lang === 'ja' ? 'ja-JP' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(ms);
}

/** "Banned maps: Coal Tower 1, Ormond" of a set's map draft, or null. */
export function bannedMaps(c: Pick<DescribeCtx, 'roster' | 'lang' | 't'>, s: DraftSet): string | null {
  const maps = mapNames(c, s.mapDraft?.bans.map((b) => b.map) ?? []);
  return maps && c.t('room.set.mapBans', { maps });
}

/** "Set 1: The Nurse — Coal Tower 1 — Team A starts on killer (picked by Team A)" */
export function describeSet(c: DescribeCtx, s: DraftSet): string {
  const t = c.t;
  const parts = [t('room.setN', { n: s.index + 1 }) + t('room.list.colon') + (s.killer ? killerName(c, s.killer) : '—')];
  const m = mapName(c, s.map);
  if (m) parts.push(m);
  const banned = bannedMaps(c, s);
  if (banned) parts.push(banned);
  if (s.killerFirst) parts.push(t('room.set.killerFirst', { team: teamName(c, s.killerFirst) }));
  if (s.pickedBy) parts.push(t('room.set.pickedBy', { team: teamName(c, s.pickedBy) }));
  if (s.overridden) parts.push(t('room.set.overridden'));
  return parts.join(' — ');
}

/** Plain text of a result, for Discord and the like (no names but the sides', no links but the result's own). */
export function resultAsText(c: DescribeCtx, doc: ResultDoc, url: string): string {
  const t = c.t;
  const hist = publicHistory(doc.history);
  const out: string[] = [];
  out.push(`**${doc.roomTitle}**`);
  out.push(`${teamName(c, 'team1')} vs ${teamName(c, 'team2')}`);
  out.push(`${t('result.completed')}${t('room.list.colon')}${fmtDateTime(c.lang, doc.completedAt)}`);
  out.push('');
  out.push(`__${t('result.sets')}__`);
  for (const s of doc.sets) out.push(describeSet(c, s));
  const bans = finalDraftEntries(doc.history).flatMap((e) => (e.type === 'ban' ? [e] : []));
  if (bans.length) {
    out.push('');
    out.push(`__${t('result.bans')}__`);
    for (const slot of ['team1', 'team2'] as const) {
      const list = bans.filter((b) => b.team === slot && !b.random).map((b) => killerName(c, b.killer));
      if (list.length) out.push(`${teamName(c, slot)}${t('room.list.colon')}${list.join(t('room.list.sep'))}`);
    }
    const rnd = bans.filter((b) => b.random || !b.team).map((b) => killerName(c, b.killer));
    if (rnd.length) out.push(`${t('result.randomBans')}${t('room.list.colon')}${rnd.join(t('room.list.sep'))}`);
  }
  out.push('');
  out.push(`__${t('result.history')}__`);
  hist.forEach((h, i) => out.push(`${i + 1}. ${describeHistory(c, h)}`));
  out.push('');
  out.push(url);
  return out.join('\n');
}
