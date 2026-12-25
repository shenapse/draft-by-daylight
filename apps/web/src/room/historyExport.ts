// Action history as structured data: a JSON document for tools and a CSV table for spreadsheets.
// Both carry the same localized sentence as the history panel, next to the raw fields.
import type { DraftHistoryEntry, RoomHistoryEntry, TeamSlot } from '@pb/core';
import { blockLabel, describeDraftEntry, describeHistory, killerName, mapName, teamName, type DescribeCtx } from './describe';

export interface HistoryMeta {
  /** Room title. */
  room: string;
  /** The shared result's link, when exporting from a result page. */
  resultUrl?: string;
}

/** Version of the JSON layout below; bump on breaking changes. */
export const HISTORY_FILE_VERSION = 1;

type Flat = { at: number } & Record<string, unknown> & { type: string };

/** A room entry with a draft entry's fields lifted to the top level, and where it came from. */
function flatten(h: RoomHistoryEntry): { category: 'draft' | 'room'; e: Flat } {
  if (h.type === 'draft') return { category: 'draft', e: { ...h.entry, at: h.at } };
  return { category: 'room', e: { ...h } };
}

/** Readable names next to the slugs and ids that need the ruleset or roster to make sense. */
function withNames(c: DescribeCtx, e: Flat): Record<string, unknown> {
  const out: Record<string, unknown> = { ...e };
  if (typeof e.killer === 'string') out.killerName = killerName(c, e.killer);
  if (typeof e.previousKiller === 'string') out.previousKillerName = killerName(c, e.previousKiller);
  if (typeof e.map === 'string') out.mapName = mapName(c, e.map);
  const block = typeof e.phaseId === 'string' ? e.phaseId : typeof e.blockId === 'string' ? e.blockId : null;
  if (block) out.phaseName = blockLabel(c, block);
  if (!c.includeNames) delete out.participantName;
  return out;
}

function draftEntryJson(c: DescribeCtx, e: DraftHistoryEntry) {
  return { ...withNames(c, e as Flat), at: new Date(e.at).toISOString(), text: describeDraftEntry(c, e) };
}

/** The history as a JSON document. Times are ISO 8601 (UTC); set indexes are 0-based, as in the protocol. */
export function historyJson(c: DescribeCtx, history: readonly RoomHistoryEntry[], meta: HistoryMeta, now = Date.now()): string {
  const entries = history.map((h, i) => {
    const { category, e } = flatten(h);
    const out: Record<string, unknown> = { n: i + 1, category, ...withNames(c, e), at: new Date(h.at).toISOString(), text: describeHistory(c, h) };
    if (h.type === 'undo') out.undone = h.undone.map((u) => draftEntryJson(c, u));
    return out;
  });
  const doc = {
    kind: 'history',
    version: HISTORY_FILE_VERSION,
    room: meta.room,
    teams: { team1: c.teamNames[0], team2: c.teamNames[1] },
    ...(meta.resultUrl ? { result: meta.resultUrl } : {}),
    lang: c.lang,
    exportedAt: new Date(now).toISOString(),
    entries,
  };
  return JSON.stringify(doc, null, 2);
}

/** The team an entry is about: who acted, won the toss, starts as killer, or asked. */
function entryTeam(e: Flat): TeamSlot | null {
  switch (e.type) {
    case 'toss':
      return e.winner as TeamSlot;
    case 'side':
      return e.killerFirst as TeamSlot;
    case 'undo':
    case 'abandoned':
      return (e.requestedBy as TeamSlot | null) ?? null;
    case 'finalizeConfirmed':
      return e.by === 'staff' ? null : (e.by as TeamSlot);
    case 'override':
      return (e.killerFirst as TeamSlot | undefined) ?? null;
    default:
      return e.team === 'team1' || e.team === 'team2' ? e.team : null;
  }
}

const CSV_COLUMNS = ['n', 'time', 'category', 'type', 'team', 'killer', 'set', 'phase', 'by_staff', 'description', 'map'] as const;

function csvCell(v: string | number | boolean | null | undefined): string {
  const s = v == null ? '' : String(v);
  // Quote when needed; prefix a quote to cells a spreadsheet would read as a formula.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The history as CSV, one row per entry. Times are ISO 8601 (UTC); sets are numbered from 1. */
export function historyCsv(c: DescribeCtx, history: readonly RoomHistoryEntry[]): string {
  const rows = history.map((h, i) => {
    const { category, e } = flatten(h);
    const team = entryTeam(e);
    const block = typeof e.phaseId === 'string' ? e.phaseId : typeof e.blockId === 'string' ? e.blockId : null;
    const byStaff = e.byStaff === true || (e.type === 'finalizeConfirmed' && e.by === 'staff');
    return [
      i + 1,
      new Date(h.at).toISOString(),
      category,
      e.type,
      team ? teamName(c, team) : '',
      typeof e.killer === 'string' ? killerName(c, e.killer) : '',
      typeof e.setIndex === 'number' ? e.setIndex + 1 : '',
      block ? blockLabel(c, block) : '',
      byStaff,
      describeHistory(c, h),
      typeof e.map === 'string' ? mapName(c, e.map) : '',
    ].map(csvCell);
  });
  return [CSV_COLUMNS.join(','), ...rows.map((r) => r.join(','))].join('\r\n') + '\r\n';
}
