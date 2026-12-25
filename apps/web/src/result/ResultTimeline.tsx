import { useEffect, useMemo, useRef, useState } from 'react';
import { TEAM_SLOTS, type RosterIndex, type TeamSlot } from '@pb/core';
import type { DescribeCtx } from '../room/describe';
import { MapStepCard } from '../room/MapLabels';
import { Portrait, TeamBadge, TeamName } from '../room/ui';
import { isKillerStep, isPickLike, isTeamMapStep, packTimelineRows, type ResultTimelineItem } from './model';

const CJK_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;

const DESKTOP_LEGEND_W = 168;
const DESKTOP_TRACK_PAD_X = 28;
const DESKTOP_NODE_GAP = 6;
const DESKTOP_PHASE_GAP = 16;
/** Matches the map card's max-w-32. */
const MAP_CARD_MAX_W = 128;

interface DesktopNode {
  item: ResultTimelineItem;
  idx: number;
  w: number;
  phaseBreak: boolean;
}

/** Approximate width of a timeline node on desktop so rows pack cleanly without horizontal overflow. */
function estimateNodeWidth(item: ResultTimelineItem): number {
  if (isKillerStep(item.kind)) return isPickLike(item.kind) ? 68 : 50;
  const textW = (s: string) => Math.ceil([...s].reduce((w, ch) => w + (CJK_RE.test(ch) ? 12 : 7), 0));
  if (isTeamMapStep(item.kind)) return Math.max(textW(item.label) + 22, Math.min(MAP_CARD_MAX_W, textW(item.mapName ?? '') + 30));
  const badgeW = item.team ? 16 : 0;
  const iconW = item.kind === 'toss' ? 14 : 0;
  const mapW = item.mapName ? textW(item.mapName) + 6 : 0;
  return Math.max(54, textW(item.label) + 22 + badgeW + iconW + mapW);
}

function nodeTooltip(item: ResultTimelineItem): string {
  return item.killerName ? `${item.label}: ${item.killerName} — ${item.description}` : item.description;
}

export function ResultTimeline({
  items,
  rights,
  d,
  roster,
}: {
  items: readonly ResultTimelineItem[];
  rights: Record<TeamSlot, string[]>;
  d: DescribeCtx;
  roster: RosterIndex;
}) {
  const { t, teamNames } = d;
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerW, setContainerW] = useState(960);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setContainerW(el.clientWidth);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rows = useMemo(() => {
    const trackW = Math.max(320, containerW - DESKTOP_LEGEND_W - DESKTOP_TRACK_PAD_X);
    const measured: DesktopNode[] = items.map((item, idx) => ({
      item,
      idx,
      w: estimateNodeWidth(item),
      phaseBreak: item.phaseBreak,
    }));
    return packTimelineRows(measured, trackW, DESKTOP_NODE_GAP, DESKTOP_PHASE_GAP);
  }, [items, containerW]);

  if (!items.length) return null;

  const hasRights = rights.team1.length > 0 || rights.team2.length > 0;
  const multiBlock = d.ruleset.blocks.length > 1;

  return (
    <section aria-label={t('result.timeline')} className="space-y-2.5" data-testid="result-timeline">
      <h2 className="text-lg font-semibold">{t('result.timeline')}</h2>

      {/* Desktop (md+): PNG-matching 2-lane horizontal timeline wrapped into balanced rows */}
      <div ref={containerRef} className="hidden space-y-2.5 md:block" data-testid="result-timeline-desktop">
        {rows.map((row, ri) => (
          <div key={ri} className="flex overflow-hidden rounded-lg border border-border bg-surface">
            <div aria-hidden className="flex w-40 shrink-0 flex-col justify-between border-r border-border px-3 py-2.5 lg:w-44">
              <div className="flex h-14 min-w-0 items-center gap-2 text-sm font-bold">
                <TeamBadge slot="team1" />
                <span className="truncate text-team1">{teamNames[0]}</span>
              </div>
              <div className="flex h-6 items-center text-[10px] font-semibold tracking-wider text-faint uppercase">
                {t('room.seq.order')}
              </div>
              <div className="flex h-14 min-w-0 items-center gap-2 text-sm font-bold">
                <TeamBadge slot="team2" />
                <span className="truncate text-team2">{teamNames[1]}</span>
              </div>
            </div>

            <ol className="flex min-w-0 flex-1 items-stretch gap-1.5 overflow-x-auto px-3.5 py-2.5 [scrollbar-width:thin]">
              {row.map((node) => (
                <DesktopTimelineNode
                  key={node.idx}
                  item={node.item}
                  phaseBreak={node.phaseBreak}
                  d={d}
                  roster={roster}
                />
              ))}
            </ol>
          </div>
        ))}
      </div>

      {/* Mobile (< md): Vertical 2-lane chronological timeline with sticky team header and inline names */}
      <div className="rounded-lg border border-border bg-surface md:hidden" data-testid="result-timeline-mobile">
        <div
          aria-hidden
          className="sticky top-0 z-20 grid grid-cols-[minmax(0,1fr)_2.25rem_minmax(0,1fr)] items-center gap-1 rounded-t-lg border-b border-border bg-surface/95 px-2.5 py-2 backdrop-blur-sm"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <TeamBadge slot="team1" className="!size-3.5 !text-[9px]" />
            <span className="truncate text-xs font-bold text-team1">{teamNames[0]}</span>
          </div>
          <span className="text-center text-[9px] font-semibold tracking-wider text-faint uppercase">{t('room.seq.order')}</span>
          <div className="flex min-w-0 items-center justify-end gap-1.5">
            <span className="truncate text-right text-xs font-bold text-team2">{teamNames[1]}</span>
            <TeamBadge slot="team2" className="!size-3.5 !text-[9px]" />
          </div>
        </div>

        <ol className="relative flex flex-col gap-1.5 px-2 py-2.5 before:pointer-events-none before:absolute before:inset-y-2.5 before:left-1/2 before:w-px before:-translate-x-1/2 before:bg-border">
          {items.map((item, idx) => {
            const showPhaseHeader = multiBlock && item.blockTitle && (item.phaseBreak || (idx === 0 && !!item.block));
            return (
              <MobileTimelineNode
                key={idx}
                item={item}
                phaseHeader={showPhaseHeader ? item.blockTitle! : null}
                d={d}
                roster={roster}
              />
            );
          })}
        </ol>
      </div>

      {hasRights && (
        <div
          className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border bg-surface px-3 py-2 text-xs"
          data-testid="result-rights-bar"
        >
          {TEAM_SLOTS.map((slot) =>
            rights[slot].length > 0 ? (
              <div key={slot} className="flex min-w-0 items-center gap-1.5">
                <TeamName slot={slot} names={teamNames} className="shrink-0" />
                <span className="sr-only">{t('room.rightsHeld')}:</span>
                <span className="min-w-0 text-muted">{rights[slot].map((h) => `★ ${h}`).join(' · ')}</span>
              </div>
            ) : null,
          )}
        </div>
      )}
    </section>
  );
}

function DesktopTimelineNode({
  item,
  phaseBreak,
  d,
  roster,
}: {
  item: ResultTimelineItem;
  phaseBreak: boolean;
  d: DescribeCtx;
  roster: RosterIndex;
}) {
  const { t } = d;
  const killerStep = isKillerStep(item.kind);
  const mapStep = isTeamMapStep(item.kind);
  const pickLike = isPickLike(item.kind) || item.kind === 'mapPick';
  const laneSlot = killerStep || mapStep ? item.team : null;
  const setTag = item.setIndex !== undefined ? t('room.seq.setTag', { n: item.setIndex + 1 }) : null;
  const colWidth = !killerStep ? 'min-w-[3.25rem]' : pickLike ? 'min-w-[4rem]' : 'min-w-[2.875rem]';

  const renderTeamSlot = () => {
    if (mapStep) return <MapStepCard name={item.mapName ?? ''} banned={!pickLike} className="max-h-14 max-w-32 py-1 text-[11px]" />;
    if (pickLike) {
      return (
        <div className="relative h-14 w-16 overflow-hidden rounded-md border-2 border-pick bg-surface-2">
          {item.killer && <Portrait roster={roster} slug={item.killer} lang={d.lang} className="size-full rounded-none" />}
          {setTag && (
            <span className="absolute top-0.5 left-0.5 rounded-[2px] bg-bg/85 px-1 text-[10px] leading-tight font-extrabold text-pick-text">
              {setTag}
            </span>
          )}
        </div>
      );
    }
    return (
      <div className="relative size-11 overflow-hidden rounded-md border border-ban/50 bg-surface-2">
        {item.killer && (
          <Portrait roster={roster} slug={item.killer} lang={d.lang} className="size-full rounded-none brightness-75 grayscale" />
        )}
        <span aria-hidden className="absolute right-0.5 -bottom-0.5 text-xs leading-none font-black text-ban drop-shadow-[0_1px_2px_rgb(0_0_0)]">
          ✕
        </span>
      </div>
    );
  };

  const renderCenter = () => {
    if (laneSlot && !mapStep) {
      return <span className="relative z-10 bg-surface px-1 font-mono text-xs leading-none font-semibold text-faint">{item.orderNum}</span>;
    }
    if (killerStep) {
      if (pickLike) {
        return (
          <div className="relative z-10 h-11 w-14 overflow-hidden rounded-md border-2 border-pick bg-surface-2">
            {item.killer && <Portrait roster={roster} slug={item.killer} lang={d.lang} className="size-full rounded-none" />}
            {setTag && (
              <span className="absolute top-0.5 left-0.5 rounded-[2px] bg-bg/85 px-1 text-[10px] leading-tight font-extrabold text-pick-text">
                {setTag}
              </span>
            )}
          </div>
        );
      }
      return (
        <div className="relative z-10 size-10 overflow-hidden rounded-md border border-border-strong bg-surface-2">
          {item.killer && (
            <Portrait roster={roster} slug={item.killer} lang={d.lang} className="size-full rounded-none brightness-75 grayscale" />
          )}
          <span aria-hidden className="absolute right-0.5 -bottom-0.5 text-xs leading-none font-black text-fg drop-shadow-[0_1px_2px_rgb(0_0_0)]">
            ⚄
          </span>
        </div>
      );
    }
    return (
      <span
        className={`relative z-10 inline-flex items-center gap-1 rounded-full border bg-surface-3 px-2.5 py-1 text-[11px] leading-none font-bold whitespace-nowrap text-muted ${
          item.kind === 'mapAuto' ? 'border-pick' : 'border-border'
        }`}
      >
        {item.kind === 'toss' && <span aria-hidden>⚄</span>}
        {item.team && !laneSlot && <TeamBadge slot={item.team} className="!size-3 !text-[8px]" />}
        <span>{item.label}</span>
        {item.kind === 'mapAuto' && <span className="text-fg" data-testid="timeline-map" data-map-step="auto">{item.mapName}</span>}
      </span>
    );
  };

  return (
    <li
      title={nodeTooltip(item)}
      className={`relative flex shrink-0 flex-col items-center justify-between px-0.5 ${colWidth} ${
        phaseBreak ? 'ml-2 border-l border-border-strong pl-2.5' : ''
      }`}
    >
      <div className="relative flex h-14 items-center justify-center">
        {laneSlot === 'team1' && (
          <>
            {renderTeamSlot()}
            <span
              aria-hidden
              className={`absolute -bottom-1 left-1/2 h-1.5 -translate-x-1/2 ${pickLike ? 'w-0.5 bg-pick' : 'w-px bg-border-strong'}`}
            />
          </>
        )}
      </div>

      <div className="relative flex h-6 w-full items-center justify-center before:absolute before:inset-x-0 before:top-1/2 before:h-px before:bg-border">
        {renderCenter()}
      </div>

      <div className="relative flex h-14 items-center justify-center">
        {laneSlot === 'team2' && (
          <>
            <span
              aria-hidden
              className={`absolute -top-1 left-1/2 h-1.5 -translate-x-1/2 ${pickLike ? 'w-0.5 bg-pick' : 'w-px bg-border-strong'}`}
            />
            {renderTeamSlot()}
          </>
        )}
      </div>

      <span className="sr-only">{item.description}</span>
    </li>
  );
}

function MobileTimelineNode({
  item,
  phaseHeader,
  d,
  roster,
}: {
  item: ResultTimelineItem;
  phaseHeader: string | null;
  d: DescribeCtx;
  roster: RosterIndex;
}) {
  const { t } = d;
  const killerStep = isKillerStep(item.kind);
  const mapStep = isTeamMapStep(item.kind);
  const pickLike = isPickLike(item.kind) || item.kind === 'mapPick';
  const laneSlot = killerStep || mapStep ? item.team : null;
  const setTag = item.setIndex !== undefined ? t('room.seq.setTag', { n: item.setIndex + 1 }) : null;

  const renderLaneChip = () => {
    if (mapStep)
      return (
        <div className="space-y-0.5">
          <span className="block text-[10px] font-semibold text-muted">{item.label}</span>
          <MapStepCard name={item.mapName ?? ''} banned={!pickLike} className="py-1 text-xs" />
        </div>
      );
    if (pickLike) {
      return (
        <div className="flex min-w-0 items-center gap-1.5 rounded-md border-2 border-pick bg-surface-2 p-1">
          {item.killer && <Portrait roster={roster} slug={item.killer} lang={d.lang} className="size-10 rounded-sm" />}
          <div className="min-w-0 flex-1">
            {setTag && (
              <span className="inline-block rounded-[2px] bg-pick px-1 text-[9px] leading-tight font-extrabold text-black">
                {setTag}
              </span>
            )}
            <span className="block line-clamp-2 text-xs leading-tight font-semibold text-fg">{item.killerName}</span>
          </div>
        </div>
      );
    }
    return (
      <div className="flex min-w-0 items-center gap-1.5 rounded-md border border-ban/40 bg-surface-2/90 px-1.5 py-1">
        <div className="relative size-8 shrink-0 overflow-hidden rounded-sm border border-border bg-surface-3">
          {item.killer && (
            <Portrait roster={roster} slug={item.killer} lang={d.lang} className="size-full rounded-none brightness-75 grayscale" />
          )}
          <span aria-hidden className="absolute right-0.5 -bottom-0.5 text-[11px] leading-none font-black text-ban drop-shadow-[0_1px_2px_rgb(0_0_0)]">
            ✕
          </span>
        </div>
        <span className="min-w-0 flex-1 line-clamp-2 text-xs leading-tight text-muted">{item.killerName}</span>
      </div>
    );
  };

  return (
    <li className="relative flex flex-col gap-1.5">
      {phaseHeader && (
        <div aria-hidden className="relative z-10 my-0.5 flex items-center gap-2">
          <span className="h-px flex-1 bg-border-strong" />
          <span className="rounded border border-border bg-surface-2 px-2 py-0.5 text-[10px] font-semibold text-muted">
            {phaseHeader}
          </span>
          <span className="h-px flex-1 bg-border-strong" />
        </div>
      )}

      {laneSlot ? (
        <div className="grid grid-cols-[minmax(0,1fr)_2.25rem_minmax(0,1fr)] items-center">
          <div>{laneSlot === 'team1' && renderLaneChip()}</div>
          <div className="relative flex items-center justify-center">
            <span
              aria-hidden
              className={`absolute top-1/2 -translate-y-1/2 ${
                laneSlot === 'team1' ? 'right-1/2 left-0' : 'right-0 left-1/2'
              } ${pickLike ? 'h-0.5 bg-pick' : 'h-px bg-border-strong'}`}
            />
            {item.orderNum !== undefined && (
              <span className="relative z-10 rounded border border-border bg-surface px-1 py-0.5 font-mono text-[10px] leading-none font-semibold text-faint">
                {item.orderNum}
              </span>
            )}
          </div>
          <div>{laneSlot === 'team2' && renderLaneChip()}</div>
        </div>
      ) : killerStep ? (
        <div className="relative z-10 flex justify-center py-0.5">
          <div
            className={`inline-flex max-w-[92%] items-center gap-2 rounded-md bg-surface-2 px-2 py-1 ${
              pickLike ? 'border-2 border-pick' : 'border border-border-strong'
            }`}
          >
            {item.orderNum !== undefined && (
              <span className="font-mono text-[10px] font-semibold text-faint">{item.orderNum}</span>
            )}
            <div className="relative size-8 shrink-0 overflow-hidden rounded-sm border border-border bg-surface-3">
              {item.killer && (
                <Portrait
                  roster={roster}
                  slug={item.killer}
                  lang={d.lang}
                  className={`size-full rounded-none ${pickLike ? '' : 'brightness-75 grayscale'}`}
                />
              )}
              {!pickLike && (
                <span aria-hidden className="absolute right-0.5 -bottom-0.5 text-[11px] leading-none font-black text-fg drop-shadow-[0_1px_2px_rgb(0_0_0)]">
                  ⚄
                </span>
              )}
            </div>
            <div className="min-w-0 text-xs leading-tight">
              <span className="block text-[10px] font-semibold text-muted">{item.label}</span>
              <span className="block truncate font-semibold text-fg">{item.killerName}</span>
            </div>
          </div>
        </div>
      ) : item.kind === 'mapAuto' ? (
        <div className="relative z-10 flex justify-center py-0.5">
          <div className="max-w-[94%] rounded-md border-2 border-pick bg-surface-2 px-2.5 py-1 text-center text-xs leading-tight">
            <span className="block text-[10px] font-semibold text-muted">{item.label}</span>
            <span className="block font-semibold text-fg wrap-anywhere" data-testid="timeline-map" data-map-step="auto">
              {item.mapName}
            </span>
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex justify-center py-0.5">
          <div className="inline-flex max-w-[94%] items-center gap-1.5 rounded-lg border border-border bg-surface-3 px-2.5 py-1 text-xs leading-snug text-muted">
            {item.kind === 'toss' && <span aria-hidden>⚄</span>}
            {item.team && <TeamBadge slot={item.team} className="!size-3 !text-[8px]" />}
            <span>{item.description}</span>
          </div>
        </div>
      )}

      <span className="sr-only">{item.description}</span>
    </li>
  );
}
