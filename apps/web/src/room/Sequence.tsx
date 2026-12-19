import { useEffect, useMemo, useRef, type RefObject } from 'react';
import {
  otherTeam,
  previewRuleset,
  roleTeam,
  type DraftHistoryEntry,
  type DraftView,
  type PendingItem,
  type PreviewItem,
  type Ruleset,
  type TeamSlot,
} from '@pb/core';
import type { TFn } from '../i18n';
import { useT } from '../i18n';
import { useRoomModel } from './context';
import { blockLabel, describeDraftEntry, describePending, killerName, sideText, type DescribeCtx } from './describe';
import { useSeqView } from './seqView';
import { Portrait, TeamBadge, teamIdx } from './ui';

type Kind = 'ban' | 'pick' | 'random' | 'last' | 'rights' | 'first' | 'side' | 'toss' | 'override';

interface SeqItem {
  key: string;
  state: 'past' | 'current' | 'upcoming';
  kind: Kind;
  /** Short label (BAN, PICK S2…). */
  label: string;
  team: TeamSlot | null;
  /** Second line: killer, team or role. */
  detail: string;
  /** Full sentence for assistive tech and the tooltip. */
  title: string;
  /** The banned or picked killer, once known. */
  killer?: string;
  /** The phase or rights block the turn belongs to, where known. */
  block?: string | null;
}

/**
 * Past (history), current (pending) and upcoming (preview) turns above the pool, shown the way this
 * browser chose: hidden (the default), as one lane per team, or as a strip with killer portraits.
 */
export function SequenceStrip() {
  const t = useT();
  const m = useRoomModel();
  const { view, d } = m;
  const [mode] = useSeqView();
  const draft = view.draft;
  const preview = usePreview(view.ruleset);
  // An abandoned draft has no current or upcoming turn: only what was done.
  const ended = view.status === 'abandoned';
  const items = useMemo(() => (draft ? buildItems(d, ended ? { ...draft, pending: null } : draft, preview) : []), [d, draft, preview, ended]);
  const scroller = useRef<HTMLOListElement>(null);
  const currentIdx = items.findIndex((x) => x.state === 'current');
  const focusIdx = currentIdx >= 0 ? currentIdx : items.filter((x) => x.state === 'past').length - 1;

  // Keep the current turn in view (horizontal scroll only; never scroll the page).
  useEffect(() => {
    const el = scroller.current;
    const node = el?.children[focusIdx] as HTMLElement | undefined;
    if (!el || !node) return;
    el.scrollTo({ left: node.offsetLeft - el.clientWidth / 2 + node.clientWidth / 2, behavior: 'smooth' });
  }, [focusIdx, items.length, mode]);

  if (!draft || mode === 'off') return null;
  return (
    <nav aria-label={t('room.seq.label')} className="border-b border-border bg-surface" data-testid="sequence" data-view={mode}>
      {mode === 'lanes' ? <Lanes items={items} scroller={scroller} /> : <PortraitStrip items={items} scroller={scroller} />}
    </nav>
  );
}

type ListProps = { items: SeqItem[]; scroller: RefObject<HTMLOListElement | null> };

const isBan = (k: Kind) => k === 'ban' || k === 'random';
const labelTone = (k: Kind) => (isBan(k) ? 'text-ban' : k === 'pick' || k === 'last' ? 'text-pick' : '');
const teamBorder = (team: TeamSlot | null) => (team === 'team1' ? 'border-l-team1' : team === 'team2' ? 'border-l-team2' : 'border-l-faint');
const stateLook = (s: SeqItem['state']) =>
  s === 'current' ? 'bg-surface-3 ring-2 ring-fg' : s === 'past' ? 'bg-surface-2 opacity-70' : 'border border-dashed border-border bg-transparent text-muted';

function SrState({ x }: { x: SeqItem }) {
  const t = useT();
  return (
    <span className="sr-only">
      {x.state === 'past' ? t('room.seq.done') : x.state === 'current' ? t('room.seq.now') : t('room.seq.next')}: {x.title}
    </span>
  );
}

/** One horizontal strip; banned and picked killers show as portraits. */
function PortraitStrip({ items, scroller }: ListProps) {
  const { roster, d } = useRoomModel();
  return (
    <ol ref={scroller} className="flex gap-1 overflow-x-auto px-2 py-1.5 [scrollbar-width:thin]">
      {items.map((x) => (
        <li
          key={x.key}
          title={x.title}
          aria-current={x.state === 'current' ? 'step' : undefined}
          className={`relative flex min-h-[4.25rem] shrink-0 flex-col justify-center rounded border-l-4 text-[11px] leading-tight ${teamBorder(x.team)} ${
            x.killer ? 'w-16 items-center gap-0.5 bg-surface-2 px-0.5 py-1' : `w-[5.5rem] px-1.5 py-0.5 ${stateLook(x.state)}`
          }`}
        >
          {x.killer ? (
            <>
              <Portrait roster={roster} slug={x.killer} lang={d.lang} className={`size-10 ${isBan(x.kind) ? 'grayscale' : 'ring-2 ring-pick'}`} />
              <span className={`max-w-full truncate text-[10px] font-bold tracking-wide uppercase ${labelTone(x.kind)}`}>{x.label}</span>
            </>
          ) : (
            <>
              <span className="flex min-w-0 items-center gap-1 whitespace-nowrap">
                {x.team && <TeamBadge slot={x.team} className="!size-3 !text-[8px]" />}
                <span className={`truncate font-bold tracking-wide uppercase ${labelTone(x.kind)}`}>{x.label}</span>
              </span>
              <span className="truncate">{x.detail}</span>
            </>
          )}
          <SrState x={x} />
        </li>
      ))}
    </ol>
  );
}

const LANES: readonly (TeamSlot | null)[] = ['team1', null, 'team2'];

/** One row per team plus a neutral row (random bans, rights, turns whose team is not known yet); one column per turn. */
function Lanes({ items, scroller }: ListProps) {
  const t = useT();
  const { d, teamNames } = useRoomModel();
  // A labelled divider where the phase or rights block changes; the label spans the block's columns.
  const groups = useMemo(() => {
    const out: { label: string; span: number }[] = [];
    let last: string | null = null;
    let open: { label: string; span: number } | null = null;
    for (const x of items) {
      if (x.block && x.block !== last) {
        last = x.block;
        open = { label: blockLabel(d, x.block), span: 1 };
        out.push(open);
      } else {
        if (open) open.span++;
        out.push({ label: '', span: 0 });
      }
    }
    return out;
  }, [items, d]);
  const detail = (x: SeqItem) => {
    if (x.killer) return killerName(d, x.killer).replace(/^The\s+/i, '');
    if (x.state === 'current') return t('room.seq.now');
    // The lane already names the team.
    return x.team && x.detail === teamNames[teamIdx(x.team)] ? '' : x.detail;
  };
  return (
    <div className="flex">
      <div aria-hidden className="flex w-20 shrink-0 flex-col gap-1 border-r border-border py-1.5 pr-2 pl-2 sm:w-28 sm:pl-3">
        <div className="h-4" />
        {LANES.map((lane) => (
          <div key={lane ?? 'neutral'} className="flex h-9 min-w-0 items-center gap-1.5 text-xs font-bold">
            {lane ? (
              <>
                <TeamBadge slot={lane} />
                <span className={`truncate ${lane === 'team1' ? 'text-team1' : 'text-team2'}`}>{teamNames[teamIdx(lane)]}</span>
              </>
            ) : (
              <span className="truncate text-[11px] font-semibold tracking-wide text-muted uppercase">{t('room.seq.neutral')}</span>
            )}
          </div>
        ))}
      </div>
      <ol ref={scroller} className="flex min-w-0 flex-1 overflow-x-auto py-1.5 pr-2 [scrollbar-width:thin]">
        {items.map((x, i) => {
          const g = groups[i] ?? { label: '', span: 0 };
          return (
            <li
              key={x.key}
              title={x.title}
              aria-current={x.state === 'current' ? 'step' : undefined}
              className={`relative flex w-20 shrink-0 flex-col gap-1 ${g.label && i > 0 ? 'ml-1 border-l border-border-strong' : ''}`}
            >
              <span
                aria-hidden
                className="h-4 truncate pl-1 text-[10px] font-bold tracking-wide text-muted uppercase"
                style={g.label ? { width: `${g.span * 5}rem` } : undefined}
              >
                {g.label}
              </span>
              {LANES.map((lane) => (
                <div key={lane ?? 'neutral'} className={`flex h-9 pl-1 ${lane === 'team1' ? 'bg-team1/8' : lane === 'team2' ? 'bg-team2/8' : ''}`}>
                  {x.team === lane && (
                    <div
                      aria-hidden
                      className={`flex w-full min-w-0 flex-col justify-center rounded border-l-4 px-1.5 text-[11px] leading-tight ${teamBorder(x.team)} ${stateLook(x.state)}`}
                    >
                      <span className={`truncate font-bold tracking-wide uppercase ${labelTone(x.kind)}`}>{x.label}</span>
                      <span className="truncate">{detail(x)}</span>
                    </div>
                  )}
                </div>
              ))}
              <SrState x={x} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function usePreview(r: Ruleset): PreviewItem[] {
  return useMemo(() => {
    try {
      return previewRuleset(r).items;
    } catch {
      return [];
    }
  }, [r]);
}

function label(t: TFn, kind: Kind, set?: number): string {
  if ((kind === 'pick' || kind === 'last' || kind === 'side') && set !== undefined) return t(`room.seq.${kind}Set` as never, { n: set + 1 });
  return t(`room.seq.${kind}` as never);
}

function pastItem(d: DescribeCtx, e: DraftHistoryEntry, i: number): SeqItem | null {
  const t = d.t;
  const base = { key: `h${i}`, state: 'past' as const, title: describeDraftEntry(d, e) };
  switch (e.type) {
    case 'ban':
      return e.random || !e.team
        ? { ...base, kind: 'random', label: label(t, 'random'), team: null, detail: killerName(d, e.killer), killer: e.killer, block: e.phaseId }
        : { ...base, kind: 'ban', label: label(t, 'ban'), team: e.team, detail: killerName(d, e.killer), killer: e.killer, block: e.phaseId };
    case 'pick':
      return { ...base, kind: 'pick', label: label(t, 'pick', e.setIndex), team: e.team, detail: killerName(d, e.killer), killer: e.killer, block: e.phaseId };
    case 'lastKiller':
      return { ...base, kind: 'last', label: label(t, 'last', e.setIndex), team: e.team, detail: killerName(d, e.killer), killer: e.killer, block: e.phaseId };
    case 'side':
      return { ...base, kind: 'side', label: label(t, 'side', e.setIndex), team: e.killerFirst, detail: d.teamNames[e.killerFirst === 'team1' ? 0 : 1] };
    case 'first':
      return { ...base, kind: 'first', label: label(t, 'first'), team: e.team, detail: blockLabel(d, e.phaseId), block: e.phaseId };
    case 'toss':
      return { ...base, kind: 'toss', label: label(t, 'toss'), team: e.winner, detail: d.teamNames[e.winner === 'team1' ? 0 : 1] };
    case 'rightsResolved':
      return { ...base, kind: 'rights', label: label(t, 'rights'), team: null, detail: blockLabel(d, e.blockId), block: e.blockId };
    case 'override':
      return { ...base, kind: 'override', label: label(t, 'override'), team: null, detail: t('room.setN', { n: e.setIndex + 1 }) };
    case 'rightsRevealed':
      return null;
  }
}

function currentItem(d: DescribeCtx, p: PendingItem): SeqItem {
  const t = d.t;
  const txt = describePending(d, p);
  const base = { key: 'current', state: 'current' as const, title: txt.action };
  switch (p.type) {
    case 'select':
      return {
        ...base,
        kind: p.kind,
        label: label(t, p.kind, p.kind === 'pick' ? p.setIndex : undefined),
        team: p.team,
        detail: d.teamNames[p.team === 'team1' ? 0 : 1],
        block: p.phaseId,
      };
    case 'chooseFirst':
      return { ...base, kind: 'first', label: label(t, 'first'), team: p.team, detail: d.teamNames[p.team === 'team1' ? 0 : 1], block: p.phaseId };
    case 'chooseSide':
      return { ...base, kind: 'side', label: label(t, 'side', p.setIndex), team: p.team, detail: d.teamNames[p.team === 'team1' ? 0 : 1] };
    case 'rights':
      return { ...base, kind: 'rights', label: label(t, 'rights'), team: null, detail: sideText(d, 'room.bothTeams'), block: p.blockId };
    case 'confirmToss': {
      // A rights clash toss belongs to its rights block; a phase toss to its phase.
      const id = p.purpose === 'side' ? undefined : p.key.split(':')[1];
      return { ...base, kind: 'toss', label: label(t, 'toss'), team: p.winner, detail: d.teamNames[p.winner === 'team1' ? 0 : 1], block: id };
    }
  }
}

/** Index of the preview item matching the pending item (upcoming items follow it), or -1. */
function matchPreview(items: PreviewItem[], p: PendingItem): number {
  if (p.type === 'confirmToss') {
    const id = p.key.split(':')[1];
    return items.findIndex((x) => {
      switch (p.purpose) {
        case 'phaseFirst':
        case 'phaseChooser':
          // A chooser toss is followed by the winner's choice, still upcoming.
          return x.kind === 'firstToss' && x.blockId === id;
        case 'rightsClash':
          return x.kind === 'rights' && x.blockId === id;
        case 'side':
          return x.kind === 'sideToss' && x.setIndex === Number(id);
      }
    });
  }
  return items.findIndex((x) => {
    switch (p.type) {
      case 'select':
        return (x.kind === 'ban' || x.kind === 'pick') && x.blockId === p.phaseId && x.stepIndex === p.stepIndex;
      case 'chooseFirst':
        return x.kind === 'firstChoice' && x.blockId === p.phaseId;
      case 'chooseSide':
        return x.kind === 'sideChoice' && x.setIndex === p.setIndex;
      case 'rights':
        return x.kind === 'rights' && x.blockId === p.blockId;
    }
  });
}

function upcomingItem(d: DescribeCtx, x: PreviewItem, i: number, draft: DraftView): SeqItem | null {
  const t = d.t;
  let team: TeamSlot | null = null;
  let detail = '';
  const a = x.actor;
  if (a.type === 'team') team = a.team;
  else if (a.type === 'role') {
    const first = knownFirst(d.ruleset, draft, a.phaseId);
    if (first) team = roleTeam(first, a.role);
    else detail = t(a.role === 'first' ? 'room.seq.roleFirst' : 'room.seq.roleSecond', { phase: blockLabel(d, a.phaseId) });
  } else if (a.type === 'both') detail = sideText(d, 'room.bothTeams');
  else if (a.type === 'auto') detail = t('room.seq.auto');
  else detail = t(`room.seq.dyn.${a.desc}` as never);
  if (team) detail = d.teamNames[team === 'team1' ? 0 : 1];
  const kindMap: Partial<Record<PreviewItem['kind'], Kind>> = {
    rights: 'rights',
    firstToss: 'toss',
    firstChoice: 'first',
    ban: 'ban',
    pick: 'pick',
    randomBan: 'random',
    lastKiller: 'last',
    sideToss: 'toss',
    sideChoice: 'side',
  };
  const kind = kindMap[x.kind];
  if (!kind) return null; // fixed First / fixed sides: nothing to show
  const setIdx = x.kind === 'sideToss' ? undefined : x.setIndex;
  const lbl = label(t, kind, setIdx);
  return { key: `u${i}`, state: 'upcoming', kind, label: lbl, team, detail, title: `${lbl} — ${detail}`, block: x.blockId };
}

/** First team of a phase if already determined: entered, fixed, or settled by a resolved right. */
function knownFirst(r: Ruleset, draft: DraftView, phaseId: string, depth = 0): TeamSlot | null {
  const entered = draft.phaseFirst[phaseId];
  if (entered) return entered;
  const b = r.blocks.find((x) => x.id === phaseId);
  if (!b || b.type !== 'phase' || depth > r.blocks.length) return null;
  switch (b.first.type) {
    case 'team':
      return b.first.team;
    case 'samePhase':
      return knownFirst(r, draft, b.first.phaseId, depth + 1);
    case 'oppositePhase': {
      const f = knownFirst(r, draft, b.first.phaseId, depth + 1);
      return f ? otherTeam(f) : null;
    }
    case 'right':
      for (const res of Object.values(draft.rights)) {
        const rb = r.blocks.find((x) => x.id === res.blockId);
        if (rb?.type !== 'rights') continue;
        for (const i of [0, 1] as const) {
          const right = rb.rights[i];
          if (right.phaseId !== phaseId) continue;
          if (right.kind === 'goFirst') return res.holders[i];
          if (right.kind === 'goSecond') return otherTeam(res.holders[i]);
        }
      }
      return null;
    default:
      return null;
  }
}

function buildItems(d: DescribeCtx, draft: DraftView, preview: PreviewItem[]): SeqItem[] {
  const out: SeqItem[] = [];
  draft.history.forEach((e, i) => {
    const x = pastItem(d, e, i);
    if (x) out.push(x);
  });
  const p = draft.pending;
  if (!p) return out;
  out.push(currentItem(d, p));
  const at = matchPreview(preview, p);
  if (at >= 0)
    preview.slice(at + 1).forEach((x, i) => {
      const y = upcomingItem(d, x, i, draft);
      if (y) out.push(y);
    });
  return out;
}
