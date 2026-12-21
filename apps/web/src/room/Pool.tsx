import { useMemo, useState } from 'react';
import { localName, matchesSearch, sortByLocalName, type TeamSlot } from '@pb/core';
import { useT } from '../i18n';
import { useRoomModel } from './context';
import { killerName } from './describe';
import { Portrait, TeamBadge } from './ui';

export type KillerState =
  | { s: 'available' }
  | { s: 'banned'; by: TeamSlot | null }
  | { s: 'picked'; by: TeamSlot | null; set: number };

export interface PoolTapBlocked {
  killer: string;
  state: KillerState;
}

/**
 * The killer pool: localized alphabetical order, search by name or alias. Unavailable killers stay
 * in place, dimmed and marked. Only the acting captain (or staff acting for a team) can select;
 * tapping a tile when not allowed reports the tap so the room can explain the current state.
 */
export function KillerPool({
  selectable,
  selectKind = null,
  selected,
  onSelect,
  onBlockedTap,
  teammateChoice,
}: {
  /** The viewer may select a killer now (select step for their team). */
  selectable: boolean;
  /** Whether the current selectable step is a ban or a pick, for hover guidance. */
  selectKind?: 'ban' | 'pick' | null;
  selected: string | null;
  onSelect: (killer: string) => void;
  /** Called when the viewer taps a tile they cannot select right now. */
  onBlockedTap?: (info: PoolTapBlocked) => void;
  /** The captain's tentative selection, shown to teammates. */
  teammateChoice: string | null;
}) {
  const t = useT();
  const m = useRoomModel();
  const { view, d } = m;
  const [q, setQ] = useState('');
  const draft = view.draft;
  const killers = useMemo(
    () => sortByLocalName(view.ruleset.pool.map((slug) => m.roster.killer(slug) ?? { id: slug, name: slug, aliases: [], portrait: null }), d.lang),
    [view.ruleset.pool, m.roster, d.lang],
  );
  const states = useMemo(() => {
    const map = new Map<string, KillerState>();
    for (const b of draft?.bans ?? []) map.set(b.killer, { s: 'banned', by: b.by });
    for (const s of draft?.sets ?? []) if (s.killer) map.set(s.killer, { s: 'picked', by: s.pickedBy, set: s.index });
    // A killer neither available nor used is held by a random ban revealed before an undo: it stays banned.
    if (draft) {
      const available = new Set(draft.available);
      for (const k of view.ruleset.pool) if (!available.has(k) && !map.has(k)) map.set(k, { s: 'banned', by: null });
    }
    return map;
  }, [draft, view.ruleset.pool]);
  const randomBans = draft?.bans.filter((b) => b.by === null) ?? [];
  const visible = killers.filter((k) => matchesSearch(k, q));
  const available = draft?.available.length ?? killers.length;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{t('room.pool.search')}</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('room.pool.search')}
            className="h-8 w-full rounded-md border border-border-strong bg-bg px-2 text-sm placeholder:text-faint"
          />
        </label>
        <span className="text-xs text-muted">{t('room.pool.remaining', { n: available, total: killers.length })}</span>
        {randomBans.length > 0 && (
          <span className="text-xs text-muted">
            <span className="text-ban">⚄ {t('room.pool.randomBans')}</span>{' '}
            {randomBans.map((b) => killerName(d, b.killer)).join(t('room.list.sep'))}
          </span>
        )}
      </div>
      <ul
        aria-label={t('room.pool.label')}
        className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-1.5 overflow-y-auto p-0.5"
      >
        {visible.map((k) => {
          const st = states.get(k.id) ?? { s: 'available' };
          const unavailable = st.s !== 'available';
          const isSel = selected === k.id;
          const isMate = !isSel && teammateChoice === k.id;
          const name = localName(k, d.lang);
          const status =
            st.s === 'banned'
              ? st.by
                ? t('room.pool.bannedBy', { team: m.teamNames[st.by === 'team1' ? 0 : 1] })
                : t('room.pool.bannedRandom')
              : st.s === 'picked'
                ? t('room.pool.pickedFor', { n: st.set + 1 })
                : '';
          const canPickThis = selectable && !unavailable;
          const hoverTone = canPickThis
            ? selectKind === 'ban'
              ? 'cursor-pointer hover:border-ban hover:bg-ban/15 hover:shadow-[0_0_12px_rgb(229_72_77/0.25)]'
              : selectKind === 'pick'
                ? 'cursor-pointer hover:border-pick hover:bg-pick/15 hover:shadow-[0_0_12px_rgb(48_164_108/0.25)]'
                : 'cursor-pointer hover:border-border-strong hover:bg-surface-3'
            : unavailable
              ? 'cursor-default opacity-45'
              : 'cursor-default opacity-80 hover:border-border-strong hover:opacity-95';
          return (
            <li key={k.id}>
              <button
                type="button"
                data-pool-tile
                aria-disabled={!canPickThis || undefined}
                aria-pressed={selectable ? isSel : undefined}
                aria-label={[name, status, isMate ? t('room.pool.captainChoice') : ''].filter(Boolean).join(' — ')}
                onClick={() => (canPickThis ? onSelect(k.id) : onBlockedTap?.({ killer: k.id, state: st }))}
                className={`group relative flex w-full flex-col items-center gap-0.5 rounded-md border p-1 text-center transition ${
                  isSel
                    ? 'border-fg bg-surface-3 ring-2 ring-fg'
                    : isMate
                      ? 'border-dashed border-warn bg-surface-2 ring-1 ring-warn'
                      : 'border-border bg-surface-2'
                } ${hoverTone}`}
              >
                <Portrait roster={m.roster} slug={k.id} lang={d.lang} className={`aspect-square w-full max-w-16 text-base ${unavailable ? 'grayscale' : ''}`} />
                <span className="line-clamp-2 min-h-[2lh] text-[11px] leading-tight">
                  {name}
                </span>
                {st.s !== 'available' && (
                  <span
                    className={`absolute top-0.5 left-0.5 flex items-center gap-0.5 rounded px-1 text-[9px] font-bold text-white uppercase ${
                      st.s === 'banned' ? 'bg-ban' : 'bg-pick'
                    }`}
                  >
                    {st.by && <TeamBadge slot={st.by} className="!size-2.5 !text-[7px]" />}
                    {st.s === 'banned' ? t('room.pool.banned') : t('room.pool.picked')}
                  </span>
                )}
                {canPickThis && !isSel && selectKind && (
                  <span
                    aria-hidden
                    className={`pointer-events-none absolute top-0.5 right-0.5 hidden rounded px-1 text-[9px] font-extrabold uppercase group-hover:inline-block ${
                      selectKind === 'ban' ? 'bg-ban text-white' : 'bg-pick text-black'
                    }`}
                  >
                    {selectKind === 'ban' ? t('room.pool.hoverBan') : t('room.pool.hoverPick')}
                  </span>
                )}
                {isMate && (
                  <span className="absolute top-0.5 right-0.5 rounded bg-warn px-1 text-[9px] font-bold text-black">{t('room.pool.captainChoiceShort')}</span>
                )}
                {isSel && <span className="absolute top-0.5 right-0.5 rounded bg-fg px-1 text-[9px] font-bold text-bg">✓</span>}
              </button>
            </li>
          );
        })}
        {visible.length === 0 && <li className="col-span-full p-4 text-center text-sm text-muted">{t('room.pool.noMatch')}</li>}
      </ul>
    </div>
  );
}
