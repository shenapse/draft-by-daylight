import type { DraftSet, Lang, RosterIndex, SideRule } from '@pb/core';
import { useT } from '../i18n';
import { killerName, mapName, type DescribeCtx } from './describe';
import { Hint, Portrait, TeamBadge, TeamName } from './ui';

/** Ordered sets with killer, map and the team that starts on killer. */
export function SetsRow({
  sets,
  d,
  roster,
  setCount,
  sides,
  className = '',
  large,
  hero,
  recent,
}: {
  sets: DraftSet[] | null;
  d: DescribeCtx;
  roster: RosterIndex;
  setCount: number;
  /** The ruleset's side rules: sets whose rule is `none` show no pending starting side. */
  sides: readonly SideRule[];
  className?: string;
  large?: boolean;
  /** The finished draft: the sets are the content of the screen. */
  hero?: boolean;
  /** Sets (0-based) just filled: pointed out. */
  recent?: readonly number[];
}) {
  const t = useT();
  const list: DraftSet[] =
    sets ?? Array.from({ length: setCount }, (_, i) => ({ index: i, killer: null, pickedBy: null, map: null, killerFirst: null, overridden: false }));
  return (
    <section aria-label={t('room.sets')} className={className}>
      <ol
        className={`grid ${
          hero
            ? 'grid-cols-1 justify-center gap-3 sm:grid-cols-[repeat(auto-fit,minmax(15rem,22rem))]'
            : large
              ? 'grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3'
              : 'grid-flow-col auto-cols-[minmax(11rem,1fr)] gap-1.5 overflow-x-auto'
        }`}
      >
        {list.map((s) => (
          <SetCard key={s.index} s={s} d={d} roster={roster} lang={d.lang} large={large} hero={hero} sideOpen={sides[s.index]?.type !== 'none'} recent={recent?.includes(s.index)} />
        ))}
      </ol>
    </section>
  );
}

function SetCard({
  s,
  d,
  roster,
  lang,
  large,
  hero,
  sideOpen,
  recent,
}: {
  s: DraftSet;
  d: DescribeCtx;
  roster: RosterIndex;
  lang: Lang;
  large?: boolean;
  hero?: boolean;
  /** The draft still decides this set's starting side. */
  sideOpen: boolean;
  recent?: boolean;
}) {
  const t = useT();
  const map = mapName(d, s.map);
  const pickedBy = s.pickedBy && t('room.set.pickedBy', { team: d.teamNames[s.pickedBy === 'team1' ? 0 : 1] });
  const pic = hero ? 'size-24 sm:size-28' : large ? 'size-16' : 'size-11';
  return (
    <li
      className={`flex min-w-0 items-center rounded-md border bg-surface-2 ${
        hero ? 'gap-3.5 rounded-xl border-pick/50 p-3.5' : large ? 'gap-2 border-border p-2.5' : 'gap-2 border-border p-1.5'
      } ${recent ? 'pb-recent-set' : ''}`}
      data-recent={recent || undefined}
    >
      {s.killer ? (
        <Portrait roster={roster} slug={s.killer} lang={lang} className={pic} />
      ) : (
        <span aria-hidden className={`${pic} shrink-0 rounded border border-dashed border-border-strong`} />
      )}
      <div className={`min-w-0 flex-1 leading-snug ${hero ? 'space-y-0.5 text-sm' : 'text-xs'}`}>
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-muted">{t('room.setN', { n: s.index + 1 })}</span>
          {s.pickedBy && pickedBy && (
            // The padding widens the tap target without moving anything.
            <Hint
              text={pickedBy}
              label={pickedBy}
              className="-m-1"
              buttonClassName="inline-flex items-center gap-0.5 rounded p-1 text-[10px] text-muted underline decoration-dotted underline-offset-2 hover:text-fg"
            >
              <TeamBadge slot={s.pickedBy} className="!size-3 !text-[8px]" />
              {t('room.set.picked')}
            </Hint>
          )}
          {s.overridden && <span className="text-[10px] text-warn">{t('room.set.overridden')}</span>}
        </div>
        <div className={`truncate font-semibold ${hero ? 'text-xl' : large ? 'text-base' : 'text-sm'}`}>{s.killer ? killerName(d, s.killer) : '—'}</div>
        {map ? <div className="text-muted wrap-anywhere">{map}</div> : s.mapDraft && <div className="text-faint wrap-anywhere">{t('room.set.mapTbd')}</div>}
        {s.killerFirst ? (
          <div className={`flex min-w-0 gap-x-1 ${hero ? 'flex-wrap items-baseline' : 'items-center'}`}>
            <span className="shrink-0 text-muted">{t('room.set.killerFirstLabel')}</span>
            <TeamName slot={s.killerFirst} names={d.teamNames} />
          </div>
        ) : (
          s.killer && sideOpen && <div className="text-faint">{t('room.set.sideTbd')}</div>
        )}
      </div>
    </li>
  );
}
