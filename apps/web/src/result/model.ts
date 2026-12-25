// Shared view-model builders for a finished draft: used by the result page and the PNG renderer so
// both represent the timeline, killer pool and resolved rights identically.
import { mapsOf, sortByLocalName, type DraftHistoryEntry, type DraftSet, type TeamSlot } from '@pb/core';
import { blockLabel, describeDraftEntry, describeRight, killerName, mapName, rightsBlock, type DescribeCtx } from '../room/describe';

export type ResultTimelineKind = 'ban' | 'pick' | 'random' | 'last' | 'rights' | 'first' | 'side' | 'toss' | 'override' | 'mapBan' | 'mapPick' | 'mapAuto';

export interface ResultTimelineItem {
  kind: ResultTimelineKind;
  team: TeamSlot | null;
  /** Short chip/slot label ("Ban", "Pick S1", "★ Rights", "Toss"…). */
  label: string;
  /** Full localized sentence for tooltips, assistive tech and mobile neutral pills. */
  description: string;
  killer?: string;
  killerName?: string;
  /** Name of the map banned, picked or left over. */
  mapName?: string;
  setIndex?: number;
  block?: string | null;
  blockTitle?: string | null;
  /** True when this item starts a new phase/rights block after an earlier block. */
  phaseBreak: boolean;
  /** 1-based sequence number across killer selection steps (ban/pick/random/last). */
  orderNum?: number;
}

export interface ResultPoolItem {
  killer: string;
  name: string;
  /** Names of all the maps the killer could be played on, whatever the draft made of them. */
  maps: string[];
  use:
    | { kind: 'ban'; team: TeamSlot | null; orderNum?: number }
    | { kind: 'pick'; team: TeamSlot | null; set: number; orderNum?: number }
    | null;
}

export const isKillerStep = (k: ResultTimelineKind): boolean => k === 'ban' || k === 'pick' || k === 'random' || k === 'last';
export const isPickLike = (k: ResultTimelineKind): boolean => k === 'pick' || k === 'last';
/** A map banned or picked by a team: it sits in that team's lane, like a killer. */
export const isTeamMapStep = (k: ResultTimelineKind): boolean => k === 'mapBan' || k === 'mapPick';

function tossBlockId(e: Extract<DraftHistoryEntry, { type: 'toss' }>): string | null {
  if (e.purpose === 'side') return null;
  return e.key.split(':')[1] ?? null;
}

export function buildResultTimeline(d: DescribeCtx, entries: readonly DraftHistoryEntry[]): ResultTimelineItem[] {
  const { t } = d;
  const raw: Omit<ResultTimelineItem, 'phaseBreak'>[] = [];

  for (const e of entries) {
    const description = describeDraftEntry(d, e);
    switch (e.type) {
      case 'ban': {
        const kName = killerName(d, e.killer);
        raw.push(
          e.random || !e.team
            ? {
                kind: 'random',
                team: null,
                label: t('room.seq.random'),
                description,
                killer: e.killer,
                killerName: kName,
                block: e.phaseId,
                blockTitle: blockLabel(d, e.phaseId),
              }
            : {
                kind: 'ban',
                team: e.team,
                label: t('room.seq.ban'),
                description,
                killer: e.killer,
                killerName: kName,
                block: e.phaseId,
                blockTitle: blockLabel(d, e.phaseId),
              },
        );
        break;
      }
      case 'pick':
        raw.push({
          kind: 'pick',
          team: e.team,
          label: t('room.seq.pickSet', { n: e.setIndex + 1 }),
          description,
          killer: e.killer,
          killerName: killerName(d, e.killer),
          setIndex: e.setIndex,
          block: e.phaseId,
          blockTitle: blockLabel(d, e.phaseId),
        });
        break;
      case 'lastKiller':
        raw.push({
          kind: 'last',
          team: e.team,
          label: t('room.seq.lastSet', { n: e.setIndex + 1 }),
          description,
          killer: e.killer,
          killerName: killerName(d, e.killer),
          setIndex: e.setIndex,
          block: e.phaseId,
          blockTitle: blockLabel(d, e.phaseId),
        });
        break;
      case 'mapBan':
      case 'mapPick':
      case 'mapAuto':
        raw.push({
          kind: e.type,
          team: e.type === 'mapAuto' ? null : e.team,
          label: t(`room.seq.${e.type}Set`, { n: e.setIndex + 1 }),
          description,
          mapName: mapName(d, e.map) ?? e.map,
          setIndex: e.setIndex,
        });
        break;
      case 'side':
        raw.push({
          kind: 'side',
          team: e.killerFirst,
          label: t('room.seq.sideSet', { n: e.setIndex + 1 }),
          description,
          setIndex: e.setIndex,
        });
        break;
      case 'first':
        raw.push({
          kind: 'first',
          team: e.team,
          label: t('room.seq.first'),
          description,
          block: e.phaseId,
          blockTitle: blockLabel(d, e.phaseId),
        });
        break;
      case 'toss': {
        const block = tossBlockId(e);
        raw.push({
          kind: 'toss',
          team: e.winner,
          label: t('room.seq.toss'),
          description,
          block,
          blockTitle: block ? blockLabel(d, block) : null,
        });
        break;
      }
      case 'rightsResolved':
        raw.push({
          kind: 'rights',
          team: null,
          label: `★ ${t('room.seq.rights')}`,
          description,
          block: e.blockId,
          blockTitle: blockLabel(d, e.blockId),
        });
        break;
      case 'override':
        raw.push({
          kind: 'override',
          team: null,
          label: t('room.seq.override'),
          description,
          setIndex: e.setIndex,
        });
        break;
      case 'rightsRevealed':
        break;
    }
  }

  let n = 0;
  let lastBlock: string | null = null;
  return raw.map((item) => {
    const orderNum = isKillerStep(item.kind) ? ++n : undefined;
    const phaseBreak = !!(item.block && lastBlock && item.block !== lastBlock);
    if (item.block) lastBlock = item.block;
    return { ...item, phaseBreak, orderNum };
  });
}

/** The whole pool in localized alphabetical order, each killer marked with its final outcome. */
export function buildResultPool(
  d: DescribeCtx,
  entries: readonly DraftHistoryEntry[],
  sets: readonly DraftSet[],
  timeline?: readonly ResultTimelineItem[],
): ResultPoolItem[] {
  const orderByKiller = new Map<string, number>();
  for (const item of timeline ?? []) {
    if (item.killer && item.orderNum !== undefined) orderByKiller.set(item.killer, item.orderNum);
  }
  const use = new Map<string, ResultPoolItem['use']>();
  for (const e of entries) {
    if (e.type === 'ban') {
      use.set(e.killer, { kind: 'ban', team: e.random ? null : e.team, orderNum: orderByKiller.get(e.killer) });
    }
  }
  // From the sets, not the log: staff may have replaced a set's killer via override.
  for (const s of sets) {
    if (s.killer) {
      use.set(s.killer, { kind: 'pick', team: s.pickedBy, set: s.index, orderNum: orderByKiller.get(s.killer) });
    }
  }
  const killers = d.ruleset.pool.map((id) => d.roster.killer(id) ?? { id, name: id });
  return sortByLocalName(killers, d.lang).map((k) => ({
    killer: k.id,
    name: killerName(d, k.id),
    maps: mapsOf(d.ruleset.killerMaps, k.id).map((x) => mapName(d, x) ?? x),
    use: use.get(k.id) ?? null,
  }));
}

/** Rights held by each team at the end of the draft (empty arrays when the ruleset has no rights blocks). */
export function buildResolvedRights(d: DescribeCtx, entries: readonly DraftHistoryEntry[]): Record<TeamSlot, string[]> {
  const byTeam: Record<TeamSlot, string[]> = { team1: [], team2: [] };
  for (const e of entries) {
    if (e.type !== 'rightsResolved') continue;
    const b = rightsBlock(d.ruleset, e.blockId);
    if (!b) continue;
    for (const i of [0, 1] as const) {
      byTeam[e.holders[i]].push(describeRight(d, b.rights[i]));
    }
  }
  return byTeam;
}

/** Split measured timeline nodes into balanced rows that fit within `maxW`, preferring phase breaks. */
export function packTimelineRows<T extends { w: number; phaseBreak: boolean }>(
  nodes: readonly T[],
  maxW: number,
  nodeGap: number,
  phaseGap: number,
): T[][] {
  if (!nodes.length) return [];
  let total = 0;
  nodes.forEach((n, i) => {
    if (i > 0) total += nodeGap + (n.phaseBreak ? phaseGap : 0);
    total += n.w;
  });
  if (total <= maxW) return [nodes.map((n, i) => (i === 0 && n.phaseBreak ? { ...n, phaseBreak: false } : n))];

  const gapBefore = (n: T) => nodeGap + (n.phaseBreak ? phaseGap : 0);
  /** Fill rows up to `width`; with `target`, also end a row early at a phase break once it is nearly that full. */
  const pack = (width: number, target?: number, maxRows = Infinity): T[][] => {
    const rows: T[][] = [];
    let cur: T[] = [];
    let curW = 0;
    for (const n of nodes) {
      const add = cur.length === 0 ? n.w : gapBefore(n) + n.w;
      const overflow = cur.length > 0 && curW + add > width;
      const atPhase = target !== undefined && cur.length > 0 && n.phaseBreak && curW >= target * 0.72 && rows.length < maxRows - 1;
      if (overflow || atPhase) {
        rows.push(cur);
        cur = [{ ...n, phaseBreak: false }];
        curW = n.w;
      } else {
        cur.push(cur.length === 0 ? { ...n, phaseBreak: false } : n);
        curW += add;
      }
    }
    if (cur.length) rows.push(cur);
    return rows;
  };

  // The fewest rows that fit, then the narrowest width that still gives that many: rows come out
  // about equally full, so the last one is never a lone leftover.
  const rowCount = pack(maxW).length;
  let lo = Math.max(...nodes.map((n) => n.w));
  let hi = maxW;
  while (hi - lo > 1) {
    const mid = (lo + hi) / 2;
    if (pack(mid).length <= rowCount) hi = mid;
    else lo = mid;
  }
  const even = pack(hi);
  // Rows that end at a phase break read better, as long as that costs no extra row.
  const byPhase = pack(maxW, total / rowCount, rowCount);
  if (byPhase.length > rowCount) return even;
  const rowW = (row: readonly T[]) => row.reduce((w, n, i) => w + n.w + (i > 0 ? gapBefore(n) : 0), 0);
  const shortest = (rows: readonly T[][]) => Math.min(...rows.map(rowW));
  return shortest(byPhase) >= shortest(even) * 0.6 ? byPhase : even;
}
