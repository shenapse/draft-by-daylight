import { useEffect, useMemo, useRef } from 'react';
import {
  actingTeams,
  otherTeam,
  previewRuleset,
  roleTeam,
  type DraftHistoryEntry,
  type DraftView,
  type PendingItem,
  type PreviewItem,
  type Role,
  type Ruleset,
  type TeamSlot,
} from '@pb/core';
import type { TFn } from '../i18n';
import { useT } from '../i18n';
import { useRoomModel } from './context';
import { blockLabel, describeDraftEntry, describePending, killerName, sideText, type DescribeCtx } from './describe';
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
  /** 0-based set index for picks, lastKiller and side steps. */
  setIndex?: number;
  /** Role when the acting team is not yet decided (upcoming ban/pick). */
  role?: Role;
  /** 1-based step number for killer selection turns (ban/pick/random/last). */
  orderNum?: number;
}

const isKillerStep = (k: Kind) => k === 'ban' || k === 'pick' || k === 'random' || k === 'last';
const isPickLike = (k: Kind) => k === 'pick' || k === 'last';

/**
 * Always-visible Dota-style horizontal timeline above the killer pool.
 * Top lane = Team 1, center axis = step numbers & neutral/undecided events, bottom lane = Team 2.
 * Small slots = bans, large slots = picks / last killer.
 */
export function SequenceStrip() {
  const t = useT();
  const m = useRoomModel();
  const { view, d, teamNames } = m;
  const draft = view.draft;
  const preview = usePreview(view.ruleset);
  // An abandoned draft has no current or upcoming turn: only what was done.
  const ended = view.status === 'abandoned';
  const items = useMemo(() => {
    if (!draft) return [];
    const list = buildItems(d, ended ? { ...draft, pending: null } : draft, preview);
    let n = 0;
    for (const item of list) {
      if (isKillerStep(item.kind)) item.orderNum = ++n;
    }
    return list;
  }, [d, draft, preview, ended]);

  const scroller = useRef<HTMLOListElement>(null);
  const currentIdx = items.findIndex((x) => x.state === 'current');
  const focusIdx = currentIdx >= 0 ? currentIdx : items.filter((x) => x.state === 'past').length - 1;

  // Keep the current turn in view (horizontal scroll only; never scroll the page).
  useEffect(() => {
    const el = scroller.current;
    const node = el?.children[focusIdx] as HTMLElement | undefined;
    if (!el || !node) return;
    el.scrollTo({ left: node.offsetLeft - el.clientWidth / 2 + node.clientWidth / 2, behavior: 'smooth' });
  }, [focusIdx, items.length]);

  if (!draft) return null;
  const acting = view.status === 'drafting' ? actingTeams(draft.pending) : [];

  return (
    <nav aria-label={t('room.seq.label')} className="flex border-b border-border bg-surface" data-testid="sequence">
      {/* Left team legend */}
      <div
        aria-hidden
        className="flex w-24 shrink-0 flex-col justify-between border-r border-border px-2 py-1.5 sm:w-32 lg:w-36 lg:px-3 lg:py-2 2xl:w-44 2xl:py-2.5"
      >
        <div className="flex h-9 min-w-0 items-center gap-1.5 text-xs font-bold lg:h-11 lg:gap-2 lg:text-sm 2xl:h-14">
          <TeamBadge slot="team1" className="!size-3.5 !text-[9px] lg:!size-4 lg:!text-[10px]" />
          <span className="truncate text-team1">{teamNames[0]}</span>
          {acting.includes('team1') && <span className="ml-auto shrink-0 text-[9px] text-team1 lg:text-[11px]">◀</span>}
        </div>
        <div className="flex h-5 items-center text-[9px] font-semibold tracking-wider text-faint uppercase lg:h-6 lg:text-[10px] 2xl:h-7">
          {t('room.seq.order')}
        </div>
        <div className="flex h-9 min-w-0 items-center gap-1.5 text-xs font-bold lg:h-11 lg:gap-2 lg:text-sm 2xl:h-14">
          <TeamBadge slot="team2" className="!size-3.5 !text-[9px] lg:!size-4 lg:!text-[10px]" />
          <span className="truncate text-team2">{teamNames[1]}</span>
          {acting.includes('team2') && <span className="ml-auto shrink-0 text-[9px] text-team2 lg:text-[11px]">◀</span>}
        </div>
      </div>

      {/* Horizontal timeline */}
      <ol ref={scroller} className="flex min-w-0 flex-1 items-stretch overflow-x-auto px-2.5 py-1.5 lg:px-3 lg:py-2 2xl:px-4 2xl:py-2.5 [scrollbar-width:thin]">
        {items.map((x, i) => {
          const prev = i > 0 ? items[i - 1] : null;
          const phaseBreak = !!(i > 0 && x.block && prev?.block && x.block !== prev.block);
          return <TimelineNode key={x.key} item={x} phaseBreak={phaseBreak} />;
        })}
      </ol>
    </nav>
  );
}

function TimelineNode({ item: x, phaseBreak }: { item: SeqItem; phaseBreak: boolean }) {
  const t = useT();
  const { roster, d } = useRoomModel();
  const isNow = x.state === 'current';
  const killerStep = isKillerStep(x.kind);
  // Team-assigned killer steps sit in the top (team1) or bottom (team2) lane.
  // Neutral/undecided killer steps and non-killer events sit on the center axis.
  const laneSlot = killerStep && x.team !== null ? x.team : null;
  const colWidth = !killerStep
    ? 'min-w-[2.75rem] lg:min-w-[3.25rem] 2xl:min-w-[3.75rem]'
    : isPickLike(x.kind)
      ? 'min-w-[3.25rem] lg:min-w-[3.875rem] 2xl:min-w-[4.5rem]'
      : 'min-w-[2.25rem] lg:min-w-[2.875rem] 2xl:min-w-[3.5rem]';

  const setTag = x.setIndex !== undefined ? t('room.seq.setTag', { n: x.setIndex + 1 }) : null;

  const renderTeamSlot = () => {
    if (isPickLike(x.kind)) {
      if (x.killer) {
        return (
          <div className="relative h-9 w-11 overflow-hidden rounded border-[1.5px] border-pick bg-surface-2 lg:h-11 lg:w-14 lg:rounded-md lg:border-2 2xl:h-14 2xl:w-16">
            <Portrait roster={roster} slug={x.killer} lang={d.lang} className="size-full rounded-none" />
            {setTag && (
              <span className="absolute top-0.5 left-0.5 rounded-[2px] bg-bg/85 px-1 text-[8px] leading-tight font-extrabold text-pick-text lg:text-[10px] 2xl:text-[11px]">
                {setTag}
              </span>
            )}
          </div>
        );
      }
      if (isNow) {
        return (
          <div className="flex h-9 w-11 flex-col items-center justify-center rounded border-2 border-fg bg-pick/20 leading-none shadow-[0_0_10px_rgb(48_164_108/0.5)] lg:h-11 lg:w-14 lg:rounded-md 2xl:h-14 2xl:w-16">
            <span className="text-[9px] font-extrabold tracking-wide text-fg uppercase lg:text-[10px] 2xl:text-xs">{t('room.seq.pick')}</span>
            {setTag && <span className="text-[8px] font-bold text-pick-text lg:text-[10px]">{setTag}</span>}
          </div>
        );
      }
      return (
        <div className="flex h-9 w-11 items-center justify-center rounded border-[1.5px] border-dashed border-pick/65 bg-pick/8 text-[9px] font-bold text-pick-text lg:h-11 lg:w-14 lg:rounded-md lg:text-[11px] 2xl:h-14 2xl:w-16 2xl:text-xs">
          {setTag ?? t('room.seq.pick')}
        </div>
      );
    }

    // Ban (small slot)
    if (x.killer) {
      return (
        <div className="relative h-7 w-7 overflow-hidden rounded border border-border bg-surface-2 lg:h-10 lg:w-10 lg:rounded-md 2xl:h-12 2xl:w-12">
          <Portrait roster={roster} slug={x.killer} lang={d.lang} className="size-full rounded-none brightness-75 grayscale" />
          <span
            aria-hidden
            className="absolute right-0.5 -bottom-0.5 text-[10px] leading-none font-black text-ban drop-shadow-[0_1px_2px_rgb(0_0_0)] lg:text-xs 2xl:text-sm"
          >
            ✕
          </span>
        </div>
      );
    }
    if (isNow) {
      return (
        <div className="flex h-7 w-7 items-center justify-center rounded border-2 border-fg bg-ban/20 text-[10px] font-extrabold text-fg shadow-[0_0_10px_rgb(229_72_77/0.5)] lg:h-10 lg:w-10 lg:rounded-md lg:text-xs 2xl:h-12 2xl:w-12 2xl:text-sm">
          ✕
        </div>
      );
    }
    const teamDash = x.team === 'team1' ? 'border-team1/50' : 'border-team2/50';
    return (
      <div
        className={`flex h-7 w-7 items-center justify-center rounded border border-dashed text-[10px] text-faint lg:h-10 lg:w-10 lg:rounded-md lg:text-xs 2xl:h-12 2xl:w-12 2xl:text-sm ${teamDash}`}
      >
        ✕
      </div>
    );
  };

  const renderCenterNode = () => {
    // Team-assigned killer step: show step number on the axis.
    if (laneSlot) {
      return (
        <span
          className={`relative z-10 font-mono text-[10px] leading-none font-semibold lg:text-[11px] 2xl:text-xs ${
            isNow ? 'rounded bg-fg px-1 py-0.5 font-extrabold text-bg' : 'bg-surface px-1 text-faint'
          }`}
        >
          {x.orderNum}
        </span>
      );
    }

    // Center-axis killer step (randomBan, unassigned lastKiller, or upcoming step whose team isn't known yet).
    if (killerStep) {
      if (x.killer) {
        // Past randomBan or uncredited lastKiller
        if (isPickLike(x.kind)) {
          return (
            <div className="relative z-10 h-7 w-10 overflow-hidden rounded border border-pick bg-surface-2 lg:h-9 lg:w-12 lg:rounded-md 2xl:h-10 2xl:w-14">
              <Portrait roster={roster} slug={x.killer} lang={d.lang} className="size-full rounded-none" />
              {setTag && (
                <span className="absolute top-0 left-0.5 rounded-[2px] bg-bg/85 px-0.5 text-[8px] font-bold text-pick-text lg:text-[9px]">{setTag}</span>
              )}
            </div>
          );
        }
        return (
          <div className="relative z-10 h-6 w-7 overflow-hidden rounded border border-border bg-surface-2 lg:h-8 lg:w-9 lg:rounded-md 2xl:h-9 2xl:w-10">
            <Portrait roster={roster} slug={x.killer} lang={d.lang} className="size-full rounded-none brightness-75 grayscale" />
            <span
              aria-hidden
              className="absolute right-0.5 -bottom-0.5 text-[9px] font-black text-ban drop-shadow-[0_1px_2px_rgb(0_0_0)] lg:text-[11px]"
            >
              ✕
            </span>
          </div>
        );
      }

      const roleShort = x.role === 'first' ? t('room.seq.shortFirst') : x.role === 'second' ? t('room.seq.shortSecond') : null;
      if (isPickLike(x.kind)) {
        const prefix = x.kind === 'last' ? t('room.seq.shortLast') : roleShort;
        return (
          <div className="relative z-10 flex h-5 items-center justify-center gap-0.5 rounded border-[1.5px] border-dashed border-pick/65 bg-surface px-1.5 text-[9px] font-bold whitespace-nowrap text-pick-text lg:h-6 lg:px-2 lg:text-[11px] 2xl:h-7 2xl:text-xs">
            {prefix && <span>{prefix}</span>}
            <span>{setTag ?? t('room.seq.pick')}</span>
          </div>
        );
      }
      // Upcoming undecided ban or randomBan
      const banPrefix = x.kind === 'random' ? t('room.seq.shortRandom') : roleShort;
      return (
        <div className="relative z-10 flex h-5 items-center justify-center rounded border border-dashed border-border-strong bg-surface px-1 text-[9px] font-bold whitespace-nowrap text-muted lg:h-6 lg:px-1.5 lg:text-[11px] 2xl:h-7 2xl:text-xs">
          {banPrefix ? `${banPrefix}✕` : '✕'}
        </div>
      );
    }

    // Non-killer event (rights, toss, first, side, override)
    const pillTone = isNow
      ? 'border-2 border-fg bg-surface-3 text-fg shadow-[0_0_8px_rgb(255_255_255/0.2)]'
      : x.state === 'past'
        ? 'border border-border bg-surface-3/80 text-muted opacity-70'
        : 'border border-dashed border-border-strong bg-surface text-muted';
    const prefix = x.kind === 'rights' ? '★ ' : '';
    return (
      <span
        className={`relative z-10 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] leading-none font-bold whitespace-nowrap lg:px-2 lg:py-1 lg:text-[11px] 2xl:px-2.5 2xl:text-xs ${pillTone}`}
      >
        {x.team && <TeamBadge slot={x.team} className="!size-2.5 !text-[7px] lg:!size-3 lg:!text-[8px]" />}
        <span>
          {prefix}
          {x.label}
        </span>
      </span>
    );
  };

  return (
    <li
      title={x.title}
      aria-current={isNow ? 'step' : undefined}
      className={`relative flex shrink-0 flex-col items-center justify-between px-0.5 lg:px-1 ${colWidth} ${
        phaseBreak ? 'ml-1.5 border-l border-border-strong pl-2 lg:ml-2 lg:pl-2.5' : ''
      }`}
    >
      {/* Top lane (Team 1) */}
      <div className="relative flex h-9 items-center justify-center lg:h-11 2xl:h-14">
        {laneSlot === 'team1' && (
          <>
            {renderTeamSlot()}
            <span
              aria-hidden
              className={`absolute -bottom-1 left-1/2 -translate-x-1/2 ${isNow ? 'h-1.5 w-0.5 bg-fg' : 'h-1.5 w-px bg-border-strong'}`}
            />
          </>
        )}
      </div>

      {/* Center axis */}
      <div className="relative flex h-5 w-full items-center justify-center before:absolute before:inset-x-0 before:top-1/2 before:h-px before:bg-border lg:h-6 2xl:h-7">
        {renderCenterNode()}
      </div>

      {/* Bottom lane (Team 2) */}
      <div className="relative flex h-9 items-center justify-center lg:h-11 2xl:h-14">
        {laneSlot === 'team2' && (
          <>
            <span
              aria-hidden
              className={`absolute -top-1 left-1/2 -translate-x-1/2 ${isNow ? 'h-1.5 w-0.5 bg-fg' : 'h-1.5 w-px bg-border-strong'}`}
            />
            {renderTeamSlot()}
          </>
        )}
      </div>

      <SrState x={x} />
    </li>
  );
}

function SrState({ x }: { x: SeqItem }) {
  const t = useT();
  return (
    <span className="sr-only">
      {x.state === 'past' ? t('room.seq.done') : x.state === 'current' ? t('room.seq.now') : t('room.seq.next')}: {x.title}
    </span>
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
      return {
        ...base,
        kind: 'pick',
        label: label(t, 'pick', e.setIndex),
        team: e.team,
        detail: killerName(d, e.killer),
        killer: e.killer,
        block: e.phaseId,
        setIndex: e.setIndex,
      };
    case 'lastKiller':
      return {
        ...base,
        kind: 'last',
        label: label(t, 'last', e.setIndex),
        team: e.team,
        detail: killerName(d, e.killer),
        killer: e.killer,
        block: e.phaseId,
        setIndex: e.setIndex,
      };
    case 'side':
      return {
        ...base,
        kind: 'side',
        label: label(t, 'side', e.setIndex),
        team: e.killerFirst,
        detail: d.teamNames[teamIdx(e.killerFirst)],
        setIndex: e.setIndex,
      };
    case 'first':
      return { ...base, kind: 'first', label: label(t, 'first'), team: e.team, detail: blockLabel(d, e.phaseId), block: e.phaseId };
    case 'toss':
      return { ...base, kind: 'toss', label: label(t, 'toss'), team: e.winner, detail: d.teamNames[teamIdx(e.winner)] };
    case 'rightsResolved':
      return { ...base, kind: 'rights', label: label(t, 'rights'), team: null, detail: blockLabel(d, e.blockId), block: e.blockId };
    case 'override':
      return { ...base, kind: 'override', label: label(t, 'override'), team: null, detail: t('room.setN', { n: e.setIndex + 1 }), setIndex: e.setIndex };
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
        detail: d.teamNames[teamIdx(p.team)],
        block: p.phaseId,
        setIndex: p.kind === 'pick' ? p.setIndex : undefined,
      };
    case 'chooseFirst':
      return { ...base, kind: 'first', label: label(t, 'first'), team: p.team, detail: d.teamNames[teamIdx(p.team)], block: p.phaseId };
    case 'chooseSide':
      return { ...base, kind: 'side', label: label(t, 'side', p.setIndex), team: p.team, detail: d.teamNames[teamIdx(p.team)], setIndex: p.setIndex };
    case 'rights':
      return { ...base, kind: 'rights', label: label(t, 'rights'), team: null, detail: sideText(d, 'room.bothTeams'), block: p.blockId };
    case 'confirmToss': {
      // A rights clash toss belongs to its rights block; a phase toss to its phase.
      const id = p.purpose === 'side' ? undefined : p.key.split(':')[1];
      return { ...base, kind: 'toss', label: label(t, 'toss'), team: p.winner, detail: d.teamNames[teamIdx(p.winner)], block: id };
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
  let role: Role | undefined;
  let detail = '';
  const a = x.actor;
  if (a.type === 'team') team = a.team;
  else if (a.type === 'role') {
    const first = knownFirst(d.ruleset, draft, a.phaseId);
    if (first) team = roleTeam(first, a.role);
    else {
      role = a.role;
      detail = t(a.role === 'first' ? 'room.seq.roleFirst' : 'room.seq.roleSecond', { phase: blockLabel(d, a.phaseId) });
    }
  } else if (a.type === 'both') detail = sideText(d, 'room.bothTeams');
  else if (a.type === 'auto') detail = t('room.seq.auto');
  else detail = t(`room.seq.dyn.${a.desc}` as never);
  if (team) detail = d.teamNames[teamIdx(team)];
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
  return {
    key: `u${i}`,
    state: 'upcoming',
    kind,
    label: lbl,
    team,
    role,
    setIndex: setIdx,
    detail,
    title: `${lbl} — ${detail}`,
    block: x.blockId,
  };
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
