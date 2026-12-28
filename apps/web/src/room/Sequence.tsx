import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import {
  actingTeams,
  killersByMapCount,
  mapsOf,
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
import { useRecentChange } from './AnnounceProvider';
import { useRoomModel } from './context';
import { blockLabel, describeDraftEntry, describePending, killerName, mapName, sideText, type DescribeCtx } from './describe';
import { MapStepCard } from './MapLabels';
import { Portrait, TeamBadge, teamIdx, TeamName } from './ui';

type Kind = 'ban' | 'pick' | 'random' | 'last' | 'rights' | 'first' | 'side' | 'toss' | 'override' | 'mapBan' | 'mapPick' | 'mapAuto';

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
  /** Name of the banned, picked or left over map, once known. */
  map?: string;
  /** The phase or rights block the turn belongs to, where known. */
  block?: string | null;
  /** 0-based set index for picks, lastKiller and side steps. */
  setIndex?: number;
  /** Role when the acting team is not yet decided (upcoming ban/pick). */
  role?: Role;
  /** Index in the draft history, for past steps. */
  step?: number;
  /** 1-based step number for killer selection turns (ban/pick/random/last). */
  orderNum?: number;
}

const isKillerStep = (k: Kind) => k === 'ban' || k === 'pick' || k === 'random' || k === 'last';
const isPickLike = (k: Kind) => k === 'pick' || k === 'last';

type TimelineScale = 'compact' | 'normal' | 'comfortable' | 'spacious';

interface ScaleStyle {
  legend: string;
  legendRow: string;
  legendBadge: string;
  legendArrow: string;
  axisLabel: string;
  list: string;
  nodePad: string;
  phaseBreak: string;
  lane: string;
  axis: string;
  colBan: string;
  colPick: string;
  colEvent: string;
  pickSlot: string;
  pickTag: string;
  pickNowLabel: string;
  pickUpcoming: string;
  banSlot: string;
  banX: string;
  banNow: string;
  banUpcoming: string;
  /** Extra dimming of a banned portrait, on top of grayscale. */
  banDim: string;
  stepNum: string;
  centerPick: string;
  centerBan: string;
  centerBanX: string;
  centerUpcoming: string;
  mapText: string;
  pill: string;
  pillBadge: string;
}

const SCALE_STYLES: Record<TimelineScale, ScaleStyle> = {
  compact: {
    legend: 'px-2 py-2.5 lg:px-3',
    legendRow: 'h-9 gap-1.5 text-xs',
    legendBadge: '!size-3.5 !text-[10px]',
    legendArrow: 'text-[10px]',
    axisLabel: 'h-5 text-[10px]',
    list: 'px-3 py-2.5',
    nodePad: 'px-0.5',
    phaseBreak: 'ml-1.5 pl-2',
    lane: 'h-9',
    axis: 'h-5',
    colBan: 'min-w-[2.25rem]',
    colPick: 'min-w-[3.25rem]',
    colEvent: 'min-w-[2.75rem]',
    pickSlot: 'h-9 w-11 rounded border-[1.5px]',
    pickTag: 'text-[10px]',
    pickNowLabel: 'text-[10px]',
    pickUpcoming: 'h-9 w-11 rounded border-[1.5px] text-[10px]',
    banSlot: 'h-8 w-8 rounded',
    banX: 'text-[10px]',
    banNow: 'h-8 w-8 rounded text-[10px]',
    banUpcoming: 'h-8 w-8 rounded text-[10px]',
    banDim: '',
    stepNum: 'text-[10px]',
    centerPick: 'h-7 w-10 rounded',
    centerBan: 'h-6 w-7 rounded',
    centerBanX: 'text-[10px]',
    centerUpcoming: 'h-5 px-1.5 text-[10px]',
    mapText: 'text-[10px]',
    pill: 'px-1.5 py-0.5 text-[10px]',
    pillBadge: '!size-3.5 !text-[10px]',
  },
  normal: {
    legend: 'px-2.5 py-2.5 lg:px-3',
    legendRow: 'h-11 gap-1.5 text-xs lg:gap-2 lg:text-sm',
    legendBadge: '!size-3.5 !text-[10px] lg:!size-4',
    legendArrow: 'text-[10px]',
    axisLabel: 'h-6 text-[10px]',
    list: 'px-3 py-2.5',
    nodePad: 'px-0.5 lg:px-1',
    phaseBreak: 'ml-2 pl-2.5',
    lane: 'h-11',
    axis: 'h-6',
    colBan: 'min-w-[2.75rem]',
    colPick: 'min-w-[3.75rem]',
    colEvent: 'min-w-[3.25rem]',
    pickSlot: 'h-11 w-14 rounded-md border-2',
    pickTag: 'text-[10px]',
    pickNowLabel: 'text-[10px]',
    pickUpcoming: 'h-11 w-14 rounded-md border-[1.5px] text-[11px]',
    banSlot: 'h-9 w-9 rounded-md lg:h-10 lg:w-10',
    banX: 'text-xs',
    banNow: 'h-9 w-9 rounded-md text-xs lg:h-10 lg:w-10',
    banUpcoming: 'h-9 w-9 rounded-md text-xs lg:h-10 lg:w-10',
    banDim: 'brightness-75',
    stepNum: 'text-[11px]',
    centerPick: 'h-9 w-12 rounded-md',
    centerBan: 'h-8 w-9 rounded-md',
    centerBanX: 'text-[11px]',
    centerUpcoming: 'h-6 px-2 text-[11px]',
    mapText: 'text-[11px]',
    pill: 'px-2 py-1 text-[11px]',
    pillBadge: '!size-3.5 !text-[10px]',
  },
  comfortable: {
    legend: 'px-2.5 py-2.5 lg:px-3',
    legendRow: 'h-14 gap-2 text-sm',
    legendBadge: '!size-4 !text-[10px]',
    legendArrow: 'text-[11px]',
    axisLabel: 'h-7 text-[10px]',
    list: 'px-3.5 py-2.5',
    nodePad: 'px-1',
    phaseBreak: 'ml-2.5 pl-3',
    lane: 'h-14',
    axis: 'h-7',
    colBan: 'min-w-[3.5rem]',
    colPick: 'min-w-[4.5rem]',
    colEvent: 'min-w-[3.75rem]',
    pickSlot: 'h-14 w-16 rounded-md border-2',
    pickTag: 'text-[11px]',
    pickNowLabel: 'text-xs',
    pickUpcoming: 'h-14 w-16 rounded-md border-[1.5px] text-xs',
    banSlot: 'h-12 w-12 rounded-md',
    banX: 'text-sm',
    banNow: 'h-12 w-12 rounded-md text-sm',
    banUpcoming: 'h-12 w-12 rounded-md text-sm',
    banDim: 'brightness-75',
    stepNum: 'text-xs',
    centerPick: 'h-10 w-14 rounded-md',
    centerBan: 'h-9 w-10 rounded-md',
    centerBanX: 'text-xs',
    centerUpcoming: 'h-7 px-2 text-xs',
    mapText: 'text-xs',
    pill: 'px-2.5 py-1 text-xs',
    pillBadge: '!size-3.5 !text-[10px]',
  },
  spacious: {
    legend: 'px-3.5 py-3',
    legendRow: 'h-[4.25rem] gap-2 text-sm',
    legendBadge: '!size-4 !text-[10px]',
    legendArrow: 'text-xs',
    axisLabel: 'h-7 text-[11px]',
    list: 'px-4 py-3',
    nodePad: 'px-1.5',
    phaseBreak: 'ml-3 pl-3.5',
    lane: 'h-[4.25rem]',
    axis: 'h-7',
    colBan: 'min-w-[4.125rem]',
    colPick: 'min-w-[5.25rem]',
    colEvent: 'min-w-[4.25rem]',
    pickSlot: 'h-[4.125rem] w-[4.75rem] rounded-lg border-2',
    pickTag: 'text-xs',
    pickNowLabel: 'text-xs',
    pickUpcoming: 'h-[4.125rem] w-[4.75rem] rounded-lg border-[1.5px] text-xs',
    banSlot: 'h-[3.625rem] w-[3.625rem] rounded-lg',
    banX: 'text-base',
    banNow: 'h-[3.625rem] w-[3.625rem] rounded-lg text-base',
    banUpcoming: 'h-[3.625rem] w-[3.625rem] rounded-lg text-base',
    banDim: 'brightness-75',
    stepNum: 'text-xs',
    centerPick: 'h-11 w-16 rounded-lg',
    centerBan: 'h-10 w-12 rounded-lg',
    centerBanX: 'text-sm',
    centerUpcoming: 'h-7 px-2.5 text-xs',
    mapText: 'text-xs',
    pill: 'px-2.5 py-1 text-xs',
    pillBadge: '!size-3.5 !text-[10px]',
  },
};

/**
 * Picks a balanced timeline size from the viewport dimensions and killer pool size:
 * reallocates obvious spare vertical space below a small pool to the timeline, while staying
 * compact for large pools and capping growth so the timeline never overwhelms the room.
 */
function pickTimelineScale(vw: number, vh: number, poolCount: number, maxMaps: number): TimelineScale {
  const isDesktop = vw >= 1024;
  // Matches KillerPool's tiles: at least 5.25rem wide, or 7rem with maps, and a gap of 0.375rem.
  const poolInnerW = Math.max(200, vw - 36);
  const cols = Math.max(2, Math.floor((poolInnerW + 6) / (maxMaps ? 118 : 90)));
  const poolRows = Math.max(1, Math.ceil(poolCount / cols));
  // A map name mostly takes one or two lines.
  const poolNeededH = poolRows * (108 + maxMaps * 26) + 56;
  const chromeH = isDesktop ? 336 : 276;
  const baseTimelineH = isDesktop ? 128 : 104;
  const spareY = vh - chromeH - poolNeededH - baseTimelineH;

  if (!isDesktop) {
    // Mobile/tablet: keep pool above the fold; only scale up when the pool clearly leaves room.
    if (vw >= 768 && spareY >= 140) return 'comfortable';
    if (spareY >= 30) return 'normal';
    return 'compact';
  }
  if (spareY >= 260) return 'spacious';
  if (spareY >= 100) return 'comfortable';
  if (spareY >= 0) return 'normal';
  return 'compact';
}

function useTimelineScale(poolCount: number, maxMaps: number): TimelineScale {
  const [vp, setVp] = useState(() =>
    typeof window === 'undefined' ? { w: 1366, h: 768 } : { w: window.innerWidth, h: window.innerHeight },
  );
  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return pickTimelineScale(vp.w, vp.h, poolCount, maxMaps);
}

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
  const maxMaps = useMemo(() => Math.max(0, ...killersByMapCount(view.ruleset).map((x) => x.count)), [view.ruleset]);
  const scale = useTimelineScale(view.ruleset.pool.length, maxMaps);
  const sz = SCALE_STYLES[scale];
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

  const recent = useRecentChange();

  const scroller = useRef<HTMLOListElement>(null);
  const currentIdx = items.findIndex((x) => x.state === 'current');
  const focusIdx = currentIdx >= 0 ? currentIdx : items.filter((x) => x.state === 'past').length - 1;
  // Also changes when the last step settles in place (same index, another element).
  const focusKey = items[focusIdx]?.key;
  const fade = useTimelineScroll(scroller, focusIdx, focusKey, items.length, scale);

  // The step whose details are shown, and the one step button reachable with Tab.
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [rovingKey, setRovingKey] = useState<string | null>(null);
  useEffect(() => {
    setOpenKey(null);
    setRovingKey(null);
  }, [focusKey, items.length]);
  const openItem = openKey === null ? undefined : items.find((x) => x.key === openKey);
  const tabKey = items.some((x) => x.key === rovingKey) ? rovingKey : (focusKey ?? items[0]?.key);
  const closeDetail = useCallback(() => setOpenKey(null), []);
  const detailId = useId();

  if (!draft) return null;
  const acting = view.status === 'drafting' ? actingTeams(draft.pending) : [];
  const t1Active = acting.includes('team1');
  const t2Active = acting.includes('team2');
  const hasActing = acting.length > 0;

  return (
    <nav aria-label={t('room.seq.label')} className="relative flex border-b border-border bg-surface" data-testid="sequence" data-scale={scale}>
      {/* Left team legend */}
      {/* Phones show the team badges only, to leave the width to the timeline. */}
      <div aria-hidden className={`flex max-w-[40vw] min-w-24 shrink-0 flex-col justify-between border-r border-border max-sm:w-9 max-sm:min-w-0 max-sm:px-1! sm:max-w-56 lg:min-w-36 lg:max-w-72 ${sz.legend}`}>
        <div
          className={`flex min-w-0 items-center rounded-r px-1.5 font-bold transition max-sm:justify-center max-sm:px-0 ${sz.legendRow} ${
            t1Active
              ? 'border-l-[3px] border-team1 bg-team1/18 ring-1 ring-inset ring-team1/35'
              : hasActing
                ? 'border-l-[3px] border-transparent opacity-50'
                : 'border-l-[3px] border-transparent'
          }`}
        >
          <TeamBadge slot="team1" className={sz.legendBadge} />
          <span className="truncate text-team1 max-sm:hidden">{teamNames[0]}</span>
          {t1Active && (
            <span className={`ml-auto shrink-0 animate-pulse pl-1 text-team1 max-sm:hidden ${sz.legendArrow}`}>▶</span>
          )}
        </div>
        <div className={`flex items-center px-1.5 font-semibold tracking-wider text-faint uppercase max-sm:invisible max-sm:overflow-hidden max-sm:px-0 ${sz.axisLabel}`}>{t('room.seq.order')}</div>
        <div
          className={`flex min-w-0 items-center rounded-r px-1.5 font-bold transition max-sm:justify-center max-sm:px-0 ${sz.legendRow} ${
            t2Active
              ? 'border-l-[3px] border-team2 bg-team2/18 ring-1 ring-inset ring-team2/35'
              : hasActing
                ? 'border-l-[3px] border-transparent opacity-50'
                : 'border-l-[3px] border-transparent'
          }`}
        >
          <TeamBadge slot="team2" className={sz.legendBadge} />
          <span className="truncate text-team2 max-sm:hidden">{teamNames[1]}</span>
          {t2Active && (
            <span className={`ml-auto shrink-0 animate-pulse pl-1 text-team2 max-sm:hidden ${sz.legendArrow}`}>▶</span>
          )}
        </div>
      </div>

      {/* Horizontal timeline */}
      <ol
        ref={scroller}
        tabIndex={0}
        aria-label={t('room.seq.list')}
        onScroll={fade.update}
        data-fade-left={fade.left || undefined}
        data-fade-right={fade.right || undefined}
        style={{ maskImage: fade.mask }}
        className={`flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:thin] focus-visible:-outline-offset-2! ${sz.list}`}
      >
        {items.map((x, i) => {
          const prev = i > 0 ? items[i - 1] : null;
          const phaseBreak = !!(i > 0 && x.block && prev?.block && x.block !== prev.block);
          return (
            <TimelineNode
              key={x.key}
              item={x}
              phaseBreak={phaseBreak}
              sz={sz}
              detailId={x.key === openKey ? detailId : undefined}
              tabbable={x.key === tabKey}
              fresh={!!recent && x.step !== undefined && x.step >= recent.fromStep}
              onFocus={setRovingKey}
              onToggle={(key) => setOpenKey((k) => (k === key ? null : key))}
            />
          );
        })}
      </ol>

      {openItem && <StepDetail key={openItem.key} id={detailId} item={openItem} list={scroller} onClose={closeDetail} />}
    </nav>
  );
}

/**
 * Keeps the current turn (or the last step done) centered, scrolling the timeline only, never the
 * page, and tells which sides have more to scroll to: only those fade out.
 */
function useTimelineScroll(
  scroller: RefObject<HTMLOListElement | null>,
  focusIdx: number,
  focusKey: string | undefined,
  count: number,
  scale: TimelineScale,
) {
  const [sides, setSides] = useState({ left: false, right: false });
  const update = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollWidth - el.clientWidth - el.scrollLeft > 1;
    setSides((s) => (s.left === left && s.right === right ? s : { left, right }));
  }, [scroller]);

  const focus = useRef(focusIdx);
  focus.current = focusIdx;
  const center = useCallback(
    (behavior: ScrollBehavior) => {
      const el = scroller.current;
      const node = el?.children[focus.current];
      if (!el || !node) return;
      // Measured from the rectangles: offsetLeft counts from another box than the scrolled one.
      const er = el.getBoundingClientRect();
      const nr = node.getBoundingClientRect();
      const nodeLeft = nr.left - er.left - el.clientLeft + el.scrollLeft;
      const target = nodeLeft - (el.clientWidth - nr.width) / 2;
      el.scrollTo({ left: Math.max(0, Math.min(target, el.scrollWidth - el.clientWidth)), behavior });
      update();
    },
    [scroller, update],
  );

  // At once on the first show and on a size change; a new turn slides into place.
  const shownScale = useRef<TimelineScale | null>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    const node = el?.children[focusIdx] as HTMLElement | undefined;
    if (!el || !node) return;
    const jump = shownScale.current !== scale || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    shownScale.current = scale;
    center(jump ? 'auto' : 'smooth');

    // Center again when the list or the step changes size. The observer also reports once on
    // starting, which must not cut the slide short.
    const size = () => `${el.clientWidth} ${node.offsetWidth}`;
    let last = size();
    const observer = new ResizeObserver(() => {
      const next = size();
      if (next === last) return;
      last = next;
      center('auto');
    });
    observer.observe(el);
    observer.observe(node);
    return () => observer.disconnect();
  }, [scroller, center, focusIdx, focusKey, count, scale]);

  // A late web font moves the steps without resizing the list.
  useEffect(() => {
    let mounted = true;
    void document.fonts?.ready.then(() => {
      if (mounted) center('auto');
    });
    return () => {
      mounted = false;
    };
  }, [center]);

  // The steps themselves can change width with any new view.
  useLayoutEffect(update);

  const mask =
    sides.left || sides.right
      ? `linear-gradient(to right, transparent, #000 ${sides.left ? 16 : 0}px, #000 calc(100% - ${sides.right ? 16 : 0}px), transparent)`
      : undefined;
  return { ...sides, mask, update };
}

/** Small card below the timeline about one step: the icon large, and what happens in words. */
function StepDetail({
  id,
  item: x,
  list,
  onClose,
}: {
  id: string;
  item: SeqItem;
  list: RefObject<HTMLOListElement | null>;
  onClose: () => void;
}) {
  const t = useT();
  const { roster, d, teamNames } = useRoomModel();
  const card = useRef<HTMLDivElement>(null);

  // Under its step, inside the timeline's width; it follows while the timeline scrolls.
  useLayoutEffect(() => {
    const ol = list.current;
    const el = card.current;
    const box = el?.offsetParent;
    if (!ol || !el || !box) return;
    const place = () => {
      const step = ol.querySelector(`[data-step-key="${x.key}"]`)?.getBoundingClientRect();
      if (!step) return;
      const nav = box.getBoundingClientRect();
      const left = step.left + step.width / 2 - nav.left - el.offsetWidth / 2;
      el.style.left = `${Math.max(4, Math.min(left, nav.width - el.offsetWidth - 4))}px`;
    };
    place();
    ol.addEventListener('scroll', place);
    window.addEventListener('resize', place);
    return () => {
      ol.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  }, [list, x.key]);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      // The step buttons open, switch and close the card themselves.
      if (!target || card.current?.contains(target) || target.closest('[data-step-key]')) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [onClose]);

  const banned = x.kind === 'ban' || x.kind === 'random' || x.kind === 'mapBan';
  return (
    <div
      ref={card}
      id={id}
      role="dialog"
      aria-label={x.title}
      data-testid="timeline-detail"
      data-esc-layer
      className="absolute top-full z-20 mt-1 flex w-72 max-w-[calc(100%-0.5rem)] items-start gap-3 rounded-lg border border-border-strong bg-surface-2 p-3 text-sm shadow-[0_16px_40px_rgb(0_0_0/0.7)]"
    >
      {x.killer ? (
        <Portrait roster={roster} slug={x.killer} lang={d.lang} className={`size-16 ${banned ? 'grayscale' : ''}`} />
      ) : (
        <span aria-hidden className={`flex size-16 shrink-0 items-center justify-center rounded bg-surface-3 text-2xl font-black ${banned ? 'text-ban' : isPickLike(x.kind) || x.kind === 'mapPick' ? 'text-pick-text' : 'text-muted'}`}>
          {KIND_MARK[x.kind]}
        </span>
      )}
      <div className="min-w-0 space-y-1">
        <p className="text-xs font-semibold text-muted">
          {x.state === 'past' ? t('room.seq.done') : x.state === 'current' ? t('room.seq.now') : t('room.seq.next')}
          {x.orderNum !== undefined && <span className="ml-1.5 font-mono">#{x.orderNum}</span>}
        </p>
        {x.state === 'current' && x.team && <TeamName slot={x.team} names={teamNames} className="max-w-full" />}
        <p className="font-semibold wrap-anywhere">{x.title}</p>
      </div>
    </div>
  );
}

const KIND_MARK: Record<Kind, string> = {
  ban: '✕',
  random: '✕',
  mapBan: '✕',
  pick: '✓',
  last: '✓',
  mapPick: '✓',
  mapAuto: '✓',
  rights: '★',
  first: '⇅',
  side: '⇄',
  toss: '◎',
  override: '✎',
};

function TimelineNode({
  item: x,
  phaseBreak,
  sz,
  detailId,
  tabbable,
  fresh,
  onFocus,
  onToggle,
}: {
  item: SeqItem;
  phaseBreak: boolean;
  sz: ScaleStyle;
  /** Id of the detail card while it shows this step. */
  detailId: string | undefined;
  tabbable: boolean;
  /** Just settled: pops in. */
  fresh: boolean;
  onFocus: (key: string) => void;
  onToggle: (key: string) => void;
}) {
  const t = useT();
  const { roster, d } = useRoomModel();
  const isNow = x.state === 'current';
  const killerStep = isKillerStep(x.kind);
  // Team-assigned killer steps and settled map bans and picks sit in the top (team1) or bottom (team2) lane.
  // Neutral/undecided killer steps and non-killer events sit on the center axis.
  const laneSlot = killerStep || x.map ? x.team : null;
  const colWidth = !killerStep ? sz.colEvent : isPickLike(x.kind) ? sz.colPick : sz.colBan;

  const setTag = x.setIndex !== undefined ? t('room.seq.setTag', { n: x.setIndex + 1 }) : null;

  const renderTeamSlot = () => {
    if (x.map) return <MapStepCard name={x.map} banned={x.kind === 'mapBan'} className={`max-w-40 py-0.5 ${sz.mapText}`} />;
    if (isPickLike(x.kind)) {
      if (x.killer) {
        return (
          <div className={`relative overflow-hidden border-pick bg-surface-2 ${sz.pickSlot}`}>
            <Portrait roster={roster} slug={x.killer} lang={d.lang} className="size-full rounded-none" />
            {setTag && (
              <span className={`absolute top-0.5 left-0.5 rounded-[2px] bg-bg/85 px-1 leading-tight font-extrabold text-pick-text ${sz.pickTag}`}>
                {setTag}
              </span>
            )}
          </div>
        );
      }
      if (isNow) {
        return (
          <div className={`pb-slot-pulse-pick flex flex-col items-center justify-center border-2 border-pick bg-pick/25 leading-none ${sz.pickSlot}`}>
            <span className={`font-extrabold tracking-wide text-fg uppercase ${sz.pickNowLabel}`}>{t('room.seq.pick')}</span>
            {setTag && <span className={`font-bold text-pick-text ${sz.pickTag}`}>{setTag}</span>}
          </div>
        );
      }
      return (
        <div className={`flex items-center justify-center border-dashed border-pick/65 bg-pick/8 font-bold text-pick-text ${sz.pickUpcoming}`}>
          {setTag ?? t('room.seq.pick')}
        </div>
      );
    }

    // Ban (small slot)
    if (x.killer) {
      return (
        <div className={`relative overflow-hidden border border-border bg-surface-2 ${sz.banSlot}`}>
          <Portrait roster={roster} slug={x.killer} lang={d.lang} className={`size-full rounded-none grayscale ${sz.banDim}`} />
          <span
            aria-hidden
            className={`absolute right-0.5 -bottom-0.5 leading-none font-black text-ban drop-shadow-[0_1px_2px_rgb(0_0_0)] ${sz.banX}`}
          >
            ✕
          </span>
        </div>
      );
    }
    if (isNow) {
      return (
        <div className={`pb-slot-pulse-ban flex items-center justify-center border-2 border-ban bg-ban/25 font-extrabold text-fg ${sz.banNow}`}>
          ✕
        </div>
      );
    }
    const teamDash = x.team === 'team1' ? 'border-team1/50' : 'border-team2/50';
    return (
      <div className={`flex items-center justify-center border border-dashed text-faint ${sz.banUpcoming} ${teamDash}`}>
        ✕
      </div>
    );
  };

  const renderCenterNode = () => {
    // Team-assigned killer step: show step number on the axis.
    if (laneSlot && !x.map) {
      const nowBadge =
        laneSlot === 'team1'
          ? 'rounded bg-team1 px-1.5 py-0.5 font-extrabold text-black ring-2 ring-team1/40'
          : 'rounded bg-team2 px-1.5 py-0.5 font-extrabold text-black ring-2 ring-team2/40';
      return (
        <span
          className={`relative z-10 font-mono leading-none font-semibold ${sz.stepNum} ${
            isNow ? nowBadge : x.state === 'past' ? 'bg-surface px-1 text-muted' : 'bg-surface px-1 text-faint'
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
            <div className={`relative z-10 overflow-hidden border border-pick bg-surface-2 ${sz.centerPick}`}>
              <Portrait roster={roster} slug={x.killer} lang={d.lang} className="size-full rounded-none" />
              {setTag && (
                <span className={`absolute top-0 left-0.5 rounded-[2px] bg-bg/85 px-0.5 font-bold text-pick-text ${sz.pickTag}`}>{setTag}</span>
              )}
            </div>
          );
        }
        return (
          <div className={`relative z-10 overflow-hidden border border-border bg-surface-2 ${sz.centerBan}`}>
            <Portrait roster={roster} slug={x.killer} lang={d.lang} className={`size-full rounded-none grayscale ${sz.banDim}`} />
            <span aria-hidden className={`absolute right-0.5 -bottom-0.5 font-black text-ban drop-shadow-[0_1px_2px_rgb(0_0_0)] ${sz.centerBanX}`}>
              ✕
            </span>
          </div>
        );
      }

      const roleShort = x.role === 'first' ? t('room.seq.shortFirst') : x.role === 'second' ? t('room.seq.shortSecond') : null;
      if (isPickLike(x.kind)) {
        const prefix = x.kind === 'last' ? t('room.seq.shortLast') : roleShort;
        return (
          <div className={`relative z-10 flex flex-col items-center justify-center border-[1.5px] border-dashed border-pick/65 bg-surface leading-none font-bold whitespace-nowrap text-pick-text ${sz.centerBan} !w-auto min-w-9 px-1`}>
            <span className={sz.centerBanX}>{setTag ?? t('room.seq.pick')}</span>
            {prefix && <span className="mt-0.5 text-[10px] font-semibold tracking-wide text-muted uppercase">{prefix}</span>}
          </div>
        );
      }
      // Upcoming undecided ban or randomBan
      const banPrefix = x.kind === 'random' ? t('room.seq.shortRandom') : roleShort;
      return (
        <div className={`relative z-10 flex flex-col items-center justify-center border border-dashed border-border-strong bg-surface leading-none font-bold whitespace-nowrap text-muted ${sz.centerBan}`}>
          <span className={`text-ban/80 ${sz.centerBanX}`}>✕</span>
          {banPrefix && <span className="mt-0.5 text-[10px] font-semibold tracking-wide uppercase">{banPrefix}</span>}
        </div>
      );
    }

    // Non-killer event (rights, toss, first, side, map, override)
    const pillTone = isNow
      ? 'border-2 border-fg bg-surface-3 text-fg shadow-[0_0_8px_rgb(255_255_255/0.2)]'
      : x.state === 'past'
        ? 'border border-border bg-surface-2 text-faint'
        : 'border border-dashed border-border-strong bg-surface text-muted';
    const prefix = x.kind === 'rights' ? '★ ' : x.kind === 'first' ? '⇅ ' : '';
    return (
      <span className={`relative z-10 inline-flex items-center gap-1 rounded-full leading-none font-bold whitespace-nowrap ${sz.pill} ${pillTone} ${x.map && !laneSlot ? '!border-pick' : ''}`}>
        {x.team && !laneSlot && <TeamBadge slot={x.team} className={sz.pillBadge} />}
        <span>
          {prefix}
          {x.label}
        </span>
        {x.map && !laneSlot && (
          <span className={`text-fg ${sz.mapText}`} data-testid="timeline-map" data-map-step="auto">
            {x.map}
          </span>
        )}
      </span>
    );
  };

  const colHighlight = isNow
    ? laneSlot === 'team1'
      ? 'rounded-md bg-gradient-to-b from-team1/20 via-team1/8 to-transparent'
      : laneSlot === 'team2'
        ? 'rounded-md bg-gradient-to-t from-team2/20 via-team2/8 to-transparent'
        : 'rounded-md bg-accent/14'
    : '';
  const connectorTone = isNow
    ? laneSlot === 'team1'
      ? 'h-2 w-0.5 bg-team1'
      : 'h-2 w-0.5 bg-team2'
    : 'h-1.5 w-px bg-border-strong';
  const axisLine =
    x.state === 'upcoming'
      ? 'before:border-t before:border-dashed before:border-border'
      : 'before:h-[1.5px] before:bg-border-strong';

  return (
    <li
      title={x.title}
      aria-current={isNow ? 'step' : undefined}
      className={`relative flex shrink-0 flex-col items-center justify-between ${sz.nodePad} ${colWidth} ${colHighlight} ${
        phaseBreak ? `border-l border-border-strong ${sz.phaseBreak}` : ''
      }`}
      style={fresh ? { animation: 'pb-pop-in .35s ease-out' } : undefined}
      data-recent={fresh || undefined}
    >
      {isNow && laneSlot === 'team1' && <span aria-hidden className="pointer-events-none absolute inset-x-1 top-0 h-0.5 rounded-full bg-team1" />}
      {isNow && laneSlot === 'team2' && <span aria-hidden className="pointer-events-none absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-team2" />}

      {/* Top lane (Team 1) */}
      <div className={`relative flex items-center justify-center ${sz.lane}`}>
        {laneSlot === 'team1' && (
          <>
            {renderTeamSlot()}
            <span aria-hidden className={`absolute -bottom-1 left-1/2 -translate-x-1/2 ${connectorTone}`} />
          </>
        )}
      </div>

      {/* Center axis */}
      <div className={`relative flex w-full items-center justify-center before:absolute before:inset-x-0 before:top-1/2 ${axisLine} ${sz.axis}`}>
        {renderCenterNode()}
      </div>

      {/* Bottom lane (Team 2) */}
      <div className={`relative flex items-center justify-center ${sz.lane}`}>
        {laneSlot === 'team2' && (
          <>
            <span aria-hidden className={`absolute -top-1 left-1/2 -translate-x-1/2 ${connectorTone}`} />
            {renderTeamSlot()}
          </>
        )}
      </div>

      {/* The whole column is the button for the step's details. */}
      <button
        type="button"
        data-step-key={x.key}
        tabIndex={tabbable ? 0 : -1}
        aria-expanded={!!detailId}
        aria-controls={detailId}
        onClick={() => onToggle(x.key)}
        onFocus={() => onFocus(x.key)}
        onKeyDown={moveBetweenSteps}
        className="absolute inset-0 z-20 cursor-pointer rounded-md hover:bg-white/5 focus-visible:-outline-offset-2!"
      >
        <SrState x={x} />
      </button>
    </li>
  );
}

/** Arrow keys, Home and End move between the step buttons: only one of them is in the Tab order. */
function moveBetweenSteps(e: KeyboardEvent<HTMLButtonElement>) {
  const steps = [...(e.currentTarget.closest('ol')?.querySelectorAll<HTMLButtonElement>('button[data-step-key]') ?? [])];
  const i = steps.indexOf(e.currentTarget);
  const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: steps.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  steps[to]?.focus();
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
  if ((kind === 'pick' || kind === 'last' || kind === 'side' || kind === 'mapBan' || kind === 'mapPick' || kind === 'mapAuto') && set !== undefined) return t(`room.seq.${kind}Set` as never, { n: set + 1 });
  return t(`room.seq.${kind}` as never);
}

function pastItem(d: DescribeCtx, e: DraftHistoryEntry, i: number): SeqItem | null {
  const t = d.t;
  const base = { key: `h${i}`, step: i, state: 'past' as const, title: describeDraftEntry(d, e) };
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
    case 'mapBan':
    case 'mapPick':
    case 'mapAuto':
      return {
        ...base,
        kind: e.type,
        label: label(t, e.type, e.setIndex),
        team: e.type === 'mapAuto' ? null : e.team,
        detail: mapName(d, e.map) ?? e.map,
        map: mapName(d, e.map) ?? e.map,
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
    case 'selectMap': {
      const kind = p.kind === 'ban' ? 'mapBan' : 'mapPick';
      return { ...base, kind, label: label(t, kind, p.setIndex), team: p.team, detail: d.teamNames[teamIdx(p.team)], block: p.phaseId, setIndex: p.setIndex };
    }
    case 'rights':
      return { ...base, kind: 'rights', label: label(t, 'rights'), team: null, detail: sideText(d, 'room.bothTeams'), block: p.blockId };
    case 'confirmToss': {
      // A rights clash toss belongs to its rights block; a phase toss to its phase.
      const id = p.purpose === 'side' ? undefined : p.key.split(':')[1];
      return { ...base, kind: 'toss', label: label(t, 'toss'), team: p.winner, detail: d.teamNames[teamIdx(p.winner)], block: id };
    }
  }
}

/** How many maps the killer of a set has; null while the killer is open. */
function mapCountOf(d: DescribeCtx, draft: DraftView, setIndex: number): number | null {
  const killer = draft.sets[setIndex]?.killer;
  return killer ? mapsOf(d.ruleset.killerMaps, killer).length : null;
}

/** Index of the preview item matching the pending item (upcoming items follow it), or -1. `mapCount`: of the pending map step's killer. */
function matchPreview(items: PreviewItem[], p: PendingItem, mapCount: number | null): number {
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
      case 'selectMap':
        return (x.kind === 'mapBan' || x.kind === 'mapPick') && x.setIndex === p.setIndex && x.mapStep === p.stepIndex && x.mapCounts!.includes(mapCount!);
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
  // Map steps of a set whose killer is known: only those its maps call for, and by the right team.
  const mapSet = x.kind === 'mapBan' || x.kind === 'mapPick' ? draft.sets[x.setIndex!] : undefined;
  if (mapSet?.killer && !x.mapCounts!.includes(mapCountOf(d, draft, x.setIndex!)!)) return null;
  if (mapSet?.pickedBy && a.type === 'dynamic') team = a.desc === 'picker' ? mapSet.pickedBy : otherTeam(mapSet.pickedBy);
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
    mapBan: 'mapBan',
    mapPick: 'mapPick',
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
    title: `${lbl} — ${detail}${x.conditional && !mapSet?.killer ? ` ${t('room.seq.maybe')}` : ''}`,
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

/** Returns 1-based current step and total steps in the timeline, for progress indicators. */
export function useDraftStepProgress(): { current: number; total: number } | null {
  const m = useRoomModel();
  const { view, d } = m;
  const draft = view.draft;
  const preview = usePreview(view.ruleset);
  return useMemo(() => {
    if (!draft || view.status !== 'drafting' || !draft.pending) return null;
    const items = buildItems(d, draft, preview);
    const idx = items.findIndex((x) => x.state === 'current');
    if (idx < 0 || items.length === 0) return null;
    return { current: idx + 1, total: items.length };
  }, [d, draft, preview, view.status]);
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
  // Nothing but this set's map is open again after a staff change.
  const at = p.type === 'selectMap' && p.redraft ? -1 : matchPreview(preview, p, p.type === 'selectMap' ? mapCountOf(d, draft, p.setIndex) : null);
  const mapCounts = killersByMapCount(d.ruleset).filter((x) => x.count > 1).length;
  const open = new Set<number>();
  if (at >= 0)
    preview.slice(at + 1).forEach((x, i) => {
      // From where the map rules part, an open killer decides how the set goes on: one item stands for it.
      if (x.mapCounts && x.mapCounts.length < mapCounts && !draft.sets[x.setIndex!]?.killer) {
        if (open.has(x.setIndex!)) return;
        open.add(x.setIndex!);
        const lbl = label(d.t, 'mapAuto', x.setIndex);
        const detail = d.t('room.seq.mapDepends');
        out.push({ key: `u${i}`, state: 'upcoming', kind: 'mapAuto', label: lbl, team: null, detail, setIndex: x.setIndex, title: `${lbl} — ${detail}`, block: x.blockId });
        return;
      }
      const y = upcomingItem(d, x, i, draft);
      if (y) out.push(y);
    });
  return out;
}
