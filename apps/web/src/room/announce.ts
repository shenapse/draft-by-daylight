// What the room announces when the history grows: one card per team action, with the automatic
// entries that followed it below. Pure: the queue is in announceQueue.ts, the card in ActionAnnouncer.tsx.
import type { DraftHistoryEntry, PendingItem, RoomHistoryEntry, TeamSlot } from '@pb/core';
import { describeDraftEntry, describeHistory, describeRight, killerName, mapName, rightsBlock, teamName, type DescribeCtx } from './describe';

/** Who is looking: their own actions get the compact card. */
export interface AnnounceViewer {
  myTeam: TeamSlot | null;
  isCaptain: boolean;
  isStaff: boolean;
  /** Staff: the team they act for. */
  actingFor?: TeamSlot | null;
}

export interface Announcement {
  tone: 'ban' | 'pick' | 'neutral' | 'warn';
  /** Sign in front of the tag (✕, ✓…). */
  mark: string;
  /** What kind of action it is ("Ban", "Pick · Set 1"). */
  tag: string;
  /** The team that acted (or is credited). */
  team: TeamSlot | null;
  killer?: string;
  map?: string;
  /** The killer's or map's name, or a sentence. */
  text: string;
  detail?: string;
  /** Revealed rights requests, one line per team. */
  rights?: { team: TeamSlot; text: string }[];
  /** Automatic entries that followed, at most SUBS_MAX; `more` counts the rest. */
  subs: string[];
  more: number;
  /** Earlier actions left out (seen in one go after a reconnect or in a hidden tab). */
  skipped: number;
  /** The viewer's own action. */
  compact: boolean;
  /** Short notice (a hidden request was submitted). */
  notice?: boolean;
  /** Everything as sentences, for assistive tech. */
  speech: string;
}

const SUBS_MAX = 2;
/** Actions kept from one update; earlier ones are only counted. */
const HEADS_MAX = 2;

/** A decision of a team (or staff), as opposed to what the draft settles by itself. An undo removes the latest one. */
export function isAction(e: DraftHistoryEntry): boolean {
  switch (e.type) {
    case 'ban':
      return !e.random && !!e.team;
    case 'pick':
    case 'mapBan':
    case 'mapPick':
    case 'override':
      return true;
    case 'first':
    case 'side':
      return e.via === 'choice';
    default:
      return false;
  }
}

const isHead = (e: DraftHistoryEntry) => isAction(e) || e.type === 'rightsRevealed';

/** The coin toss card (TossReveal) has shown these, with what each team gets. */
const shownByToss = (e: DraftHistoryEntry) => e.type === 'toss' || ((e.type === 'first' || e.type === 'side') && e.via === 'toss');

const actorOf = (e: DraftHistoryEntry): TeamSlot | null =>
  e.type === 'first' || e.type === 'side' ? (e.chooser ?? null) : 'team' in e ? e.team : null;

type RoomEvent = Extract<RoomHistoryEntry, { type: 'undo' | 'restarted' }>;
type Revealed = Extract<DraftHistoryEntry, { type: 'rightsRevealed' }>;
type Resolved = Extract<DraftHistoryEntry, { type: 'rightsResolved' }>;

interface Group {
  head: DraftHistoryEntry | RoomEvent;
  /** For revealed requests: who holds what, once known. */
  resolved?: Resolved;
  /** Both requested the same right and a coin toss follows. */
  clashToss?: boolean;
  autos: DraftHistoryEntry[];
}

/** The cards for newly added history entries, oldest first. */
export function buildAnnouncements(d: DescribeCtx, added: readonly RoomHistoryEntry[], viewer: AnnounceViewer): Announcement[] {
  const groups: Group[] = [];
  // A clash settled by a toss: the toss card has already said who gets which right.
  let afterClash = false;
  for (const h of added) {
    if (h.type === 'undo' || h.type === 'restarted') {
      groups.push({ head: h, autos: [] });
      continue;
    }
    if (h.type !== 'draft') continue;
    const e = h.entry;
    const last = groups.at(-1);
    if (shownByToss(e)) {
      if (e.type === 'toss' && e.purpose === 'rightsClash' && last?.head.type === 'rightsRevealed') last.clashToss = true;
    } else if (e.type === 'rightsResolved' && last?.head.type === 'rightsRevealed' && last.head.blockId === e.blockId) last.resolved = e;
    else if (e.type === 'rightsResolved' && e.resolvedBy === 'toss') afterClash = true;
    else if (afterClash && e.type === 'first' && e.via === 'right') continue;
    else if (isHead(e) || !last) groups.push({ head: e, autos: [] });
    else last.autos.push(e);
  }
  return groups.map((g) => {
    const subs = g.autos.map((e) => describeDraftEntry(d, e));
    const spoken = [g.head, ...(g.resolved ? [g.resolved] : [])].map((e) =>
      e.type === 'undo' || e.type === 'restarted' ? describeHistory(d, e) : describeDraftEntry(d, e),
    );
    return {
      subs: subs.slice(0, SUBS_MAX),
      more: Math.max(0, subs.length - SUBS_MAX),
      skipped: 0,
      compact: isOwn(g.head, viewer),
      speech: joinSentences(d, [...spoken, ...subs]),
      ...headline(d, g),
    };
  });
}

/** Japanese sentences end in 。 and need no space between them. */
const joinSentences = (d: DescribeCtx, s: readonly string[]) => s.join(d.lang === 'ja' ? '' : ' ');

function isOwn(head: Group['head'], v: AnnounceViewer): boolean {
  if (head.type === 'restarted') return v.isStaff;
  if (v.isStaff) return head.byStaff;
  if (!v.isCaptain || !v.myTeam || head.byStaff) return false;
  // An undo is news to whoever asked for it, not to whoever just approved it.
  return (head.type === 'undo' ? head.approvedBy : isAction(head) ? actorOf(head) : null) === v.myTeam;
}

type Headline = Pick<Announcement, 'tone' | 'mark' | 'tag' | 'team' | 'killer' | 'map' | 'text' | 'detail' | 'rights'>;

function headline(d: DescribeCtx, g: Group): Headline {
  const t = d.t;
  const e = g.head;
  if (e.type === 'restarted') return { tone: 'warn', mark: '⟲', tag: t('room.announce.restarted'), team: null, text: t('history.restarted') };
  if (e.type === 'undo') {
    const undone = e.undone.find(isAction) ?? e.undone[0];
    return {
      tone: 'warn',
      mark: '↶',
      tag: t('room.announce.undo'),
      team: null,
      text: undone ? describeDraftEntry(d, undone) : '—',
      detail: e.byStaff
        ? t('room.announce.undo.staff')
        : e.requestedBy && e.approvedBy
          ? t('room.announce.undo.approved', { requester: teamName(d, e.requestedBy), approver: teamName(d, e.approvedBy) })
          : undefined,
    };
  }
  const staff = e.byStaff ? t('history.byStaffSuffix') : undefined;
  switch (e.type) {
    case 'ban': {
      const base = { mark: '✕', team: e.team, killer: e.killer, text: killerName(d, e.killer), detail: staff };
      return isAction(e)
        ? { ...base, tone: 'ban', tag: t('room.selectConfirm.banBadge') }
        : { ...base, tone: 'neutral', tag: t('room.announce.randomBan') };
    }
    case 'pick':
      return { tone: 'pick', mark: '✓', tag: t('room.selectConfirm.pickBadge', { set: e.setIndex + 1 }), team: e.team, killer: e.killer, text: killerName(d, e.killer), detail: staff };
    case 'lastKiller':
      return { tone: 'neutral', mark: '✓', tag: t('room.announce.lastKiller', { set: e.setIndex + 1 }), team: e.team, killer: e.killer, text: killerName(d, e.killer) };
    case 'mapBan':
    case 'mapPick':
    case 'mapAuto': {
      const where = t('room.announce.mapDetail', { set: e.setIndex + 1, killer: killerName(d, e.killer) });
      const base = { map: e.map, text: mapName(d, e.map) ?? e.map, detail: staff ? `${where} ${staff}` : where };
      if (e.type === 'mapAuto') return { ...base, tone: 'neutral', mark: '✓', tag: t('room.announce.mapAuto'), team: null };
      return e.type === 'mapBan'
        ? { ...base, tone: 'ban', mark: '✕', tag: t('room.announce.mapBan'), team: e.team }
        : { ...base, tone: 'pick', mark: '✓', tag: t('room.announce.mapPick'), team: e.team };
    }
    case 'first':
      return { tone: 'neutral', mark: '⇅', tag: t('room.announce.first'), team: actorOf(e), text: describeDraftEntry(d, e) };
    case 'side':
      return { tone: 'neutral', mark: '⇄', tag: t('room.announce.side', { set: e.setIndex + 1 }), team: actorOf(e), text: describeDraftEntry(d, e) };
    case 'override':
      return { tone: 'neutral', mark: '✎', tag: t('room.announce.override', { set: e.setIndex + 1 }), team: null, killer: e.killer, text: describeDraftEntry(d, e) };
    case 'rightsRevealed':
      return {
        tone: 'neutral',
        mark: '★',
        tag: t('room.announce.rights'),
        team: null,
        text: '',
        rights: rightsLines(d, e, g.resolved),
        detail: g.resolved
          ? g.resolved.resolvedBy === 'distinct'
            ? undefined
            : t(`history.resolvedBy.${g.resolved.resolvedBy}`)
          : t(g.clashToss ? 'room.announce.rights.clashToss' : 'room.announce.rights.clashResubmit'),
      };
    case 'rightsResolved':
    case 'toss':
      return { tone: 'neutral', mark: '★', tag: t('room.announce.rights'), team: null, text: describeDraftEntry(d, e) };
  }
}

function rightsLines(d: DescribeCtx, e: Revealed, resolved?: Resolved): NonNullable<Announcement['rights']> {
  const rights = rightsBlock(d.ruleset, e.blockId)?.rights;
  const name = (i: number) => (rights?.[i] ? describeRight(d, rights[i]) : `#${i + 1}`);
  return (['team1', 'team2'] as const).map((team) => {
    const requested = e.requests[team];
    if (!resolved) return { team, text: d.t('room.announce.rights.requested', { right: name(requested) }) };
    const holds = resolved.holders.indexOf(team);
    return {
      team,
      text:
        holds === requested
          ? d.t('room.announce.rights.granted', { right: name(holds) })
          : d.t('room.announce.rights.other', { requested: name(requested), right: name(holds) }),
    };
  });
}

/** More than two actions at once: the last two, the last one counting those left out. */
export function collapseAnnouncements(list: readonly Announcement[]): Announcement[] {
  if (list.length <= HEADS_MAX) return [...list];
  const dropped = list.slice(0, -HEADS_MAX).reduce((n, a) => n + 1 + a.skipped, 0);
  return list.slice(-HEADS_MAX).map((a, i) => (i === HEADS_MAX - 1 ? { ...a, skipped: a.skipped + dropped } : a));
}

/** Teams other than the viewer's whose hidden rights request came in with this update, as notices (never what they asked for). */
export function submissionNotices(d: DescribeCtx, before: PendingItem | null, after: PendingItem | null, viewer: AnnounceViewer): Announcement[] {
  if (before?.type !== 'rights' || after?.type !== 'rights' || before.blockId !== after.blockId || before.round !== after.round) return [];
  const mine = viewer.isStaff ? viewer.actingFor : viewer.myTeam;
  return (['team1', 'team2'] as const)
    .filter((team) => team !== mine && !before.submitted[team] && after.submitted[team])
    .map((team) => {
      const text = d.t('room.announce.rightsSubmitted', { team: teamName(d, team) });
      return { tone: 'neutral', mark: '🔒', tag: '', team, text, subs: [], more: 0, skipped: 0, compact: false, notice: true, speech: text };
    });
}

/**
 * The latest action, for the chip that always shows it: index into the history, or -1. What followed
 * an action by itself (same time) does not take its place; a killer or map settled later does.
 */
export function lastActionIndex(history: readonly RoomHistoryEntry[]): number {
  let auto = -1;
  for (let i = history.length - 1; i >= 0; i--) {
    const h = history[i]!;
    if (h.type === 'undo' || h.type === 'restarted' || (h.type === 'draft' && isHead(h.entry))) return auto >= 0 && history[auto]!.at > h.at ? auto : i;
    if (h.type !== 'draft' || !('killer' in h.entry)) continue;
    if (auto < 0 || h.at === history[auto]!.at) auto = i;
  }
  return auto;
}

function lastIndexOf<T>(xs: readonly T[], test: (x: T) => boolean): number {
  let i = xs.length - 1;
  while (i >= 0 && !test(xs[i]!)) i--;
  return i;
}

/** What the latest history update changed, to point it out on the board. */
export interface RecentChange {
  /** Room history entries from this index on are new. */
  fromHistory: number;
  /** Draft history entries from this index on are new. */
  fromStep: number;
  /** Killers of the latest action and what followed it. */
  killers: Record<string, 'ban' | 'pick'>;
  /** Sets (0-based) that got their killer or map. */
  sets: number[];
}

export function recentChange(history: readonly RoomHistoryEntry[], from: number, draftLength: number): RecentChange {
  const added = history.slice(from);
  // Entries before an undo or restart no longer stand as they were added.
  const cut = lastIndexOf(added, (h) => h.type === 'undo' || h.type === 'restarted');
  const entries = added.slice(cut + 1).flatMap((h) => (h.type === 'draft' ? [h.entry] : []));
  const out: RecentChange = { fromHistory: from, fromStep: draftLength - entries.length, killers: {}, sets: [] };
  for (const e of entries.slice(Math.max(0, lastIndexOf(entries, isHead)))) {
    if (e.type === 'ban') out.killers[e.killer] = 'ban';
    else if (e.type === 'pick' || e.type === 'lastKiller') out.killers[e.killer] = 'pick';
    else if (e.type === 'override' && e.killer) out.killers[e.killer] = 'pick';
    if (e.type === 'pick' || e.type === 'lastKiller' || e.type === 'override' || e.type === 'mapPick' || e.type === 'mapAuto') out.sets.push(e.setIndex);
  }
  return out;
}
