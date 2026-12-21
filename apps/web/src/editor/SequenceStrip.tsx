// A ruleset's bans and picks at a glance: one mark per step, in the order they happen.
import { useMemo } from 'react';
import type { Ruleset } from '@pb/core';
import { cx } from '../components/ui';
import { useI18n } from '../i18n';
import { safePreview } from './model';

interface Mark {
  ban: boolean;
  /** 0: First acts, 1: Second acts, null: nobody chooses (a random ban, the last killer left). */
  lane: 0 | 1 | null;
}

/** The steps that take a killer out of the pool, grouped by phase. */
function marksOf(ruleset: Ruleset): Mark[][] {
  const p = safePreview(ruleset);
  if (!p.ok) return [];
  const groups: Mark[][] = [];
  let block: string | null | undefined;
  for (const it of p.value.items) {
    const ban = it.kind === 'ban' || it.kind === 'randomBan';
    if (!ban && it.kind !== 'pick' && it.kind !== 'lastKiller') continue;
    if (it.blockId !== block || !groups.length) groups.push([]);
    block = it.blockId;
    const a = it.actor;
    const lane = a.type === 'role' ? (a.role === 'first' ? 0 : 1) : a.type === 'team' ? (a.team === 'team1' ? 0 : 1) : null;
    groups[groups.length - 1]!.push({ ban, lane });
  }
  return groups;
}

// Shape as well as color: bans are squares, picks are dots.
const BAN = 'rounded-[2px] bg-ban';
const PICK = 'rounded-full bg-pick';

/**
 * Two lanes, First above Second, read left to right. Purely a picture: the text next to it says
 * the same, and the label sums it up for screen readers.
 */
export function SequenceStrip({ ruleset, className }: { ruleset: Ruleset; className?: string }) {
  const { t } = useI18n();
  const groups = useMemo(() => marksOf(ruleset), [ruleset]);
  const all = groups.flat();
  if (!all.length) return null;
  const bans = all.filter((m) => m.ban).length;
  return (
    <div role="img" aria-label={t('home.strip.label', { bans, picks: all.length - bans })} className={cx('grid gap-1.5', className)}>
      <div className="flex items-stretch gap-2">
        <div className="grid shrink-0 grid-rows-2 gap-0.5 text-[10px] leading-3 text-faint">
          <span>{t('editor.role.first')}</span>
          <span>{t('editor.role.second')}</span>
        </div>
        {/* The marks shrink to fit: a long draft stays on one line. */}
        <div className="flex min-w-0 flex-1 gap-0.5">
          {groups.map((g, i) =>
            g.map((m, k) => (
              <span key={`${i}-${k}`} className={cx('grid max-w-3 min-w-0 flex-1 grid-rows-2 gap-0.5', i > 0 && k === 0 && 'ml-1')}>
                {m.lane === null ? (
                  <span className={cx('row-span-2 opacity-60', m.ban ? BAN : PICK)} />
                ) : (
                  ([0, 1] as const).map((lane) => (
                    <span key={lane} className={cx('aspect-square', lane === m.lane ? (m.ban ? BAN : PICK) : 'rounded-[2px] bg-white/5')} />
                  ))
                )}
              </span>
            )),
          )}
        </div>
      </div>
      <p className="flex gap-3 text-[11px] leading-3 text-muted">
        <span className="flex items-center gap-1">
          <span className={cx('size-2.5', BAN)} />
          {t('editor.pv.tagBan')}
        </span>
        <span className="flex items-center gap-1">
          <span className={cx('size-2.5', PICK)} />
          {t('editor.pv.tagPick')}
        </span>
      </p>
    </div>
  );
}
