import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { localName, mapsOf, matchesSearch, sortByLocalName, type TeamSlot } from '@pb/core';
import { useT } from '../i18n';
import { useRecentChange } from './AnnounceProvider';
import { useRoomModel } from './context';
import { killerName, mapName } from './describe';
import { MapOptions } from './MapLabels';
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
 * in place, dimmed and marked, but the maps every killer can be played on stay readable. Only the acting captain (or staff acting for a team) can select;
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
  const recent = useRecentChange()?.killers;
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
  // Nobody here can select now: the whole grid reads as switched off, not as a menu.
  const inert = !selectable && view.status === 'drafting';
  const listRef = useRef<HTMLUListElement>(null);
  // All the maps of each killer, banned or not: the pool says what there is, the timeline what became of it.
  const maps = useMemo(
    () => killers.map((k) => mapsOf(view.ruleset.killerMaps, k.id).map((x) => mapName(d, x) ?? x)),
    [killers, view.ruleset.killerMaps, d],
  );
  const mapsByKiller = useMemo(() => new Map(killers.map((k, i) => [k.id, maps[i]!])), [killers, maps]);
  const hasMaps = maps.some((x) => x.length > 0);
  const tile = useFitTile(listRef, maps);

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
        ref={listRef}
        aria-label={t('room.pool.label')}
        data-inert={inert || undefined}
        data-tile={tile ?? undefined}
        className={`grid min-h-0 flex-1 auto-rows-min gap-1.5 overflow-y-auto p-0.5 ${
          hasMaps ? 'grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))]'
        }`}
        style={tile ? { gridTemplateColumns: `repeat(auto-fill, minmax(${tile}px, 1fr))` } : undefined}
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
          const killerMaps = mapsByKiller.get(k.id) ?? [];
          const dim = canPickThis ? '' : unavailable ? (inert ? 'opacity-30' : 'opacity-45') : inert && !isMate ? 'opacity-50 saturate-50' : 'opacity-80';
          const hoverTone = canPickThis
            ? selectKind === 'ban'
              ? 'cursor-pointer hover:border-ban hover:bg-ban/15 hover:shadow-[0_0_12px_rgb(229_72_77/0.25)]'
              : selectKind === 'pick'
                ? 'cursor-pointer hover:border-pick hover:bg-pick/15 hover:shadow-[0_0_12px_rgb(48_164_108/0.25)]'
                : 'cursor-pointer hover:border-border-strong hover:bg-surface-3'
            : unavailable
              ? 'cursor-default'
              : inert && !isMate
                ? 'cursor-not-allowed'
                : 'cursor-default';
          return (
            <li
              key={k.id}
              // On the list item: the tile itself is dimmed once taken.
              className={`rounded-md ${hasMaps ? 'flex' : ''} ${recent?.[k.id] === 'ban' ? 'pb-recent-ban' : recent?.[k.id] === 'pick' ? 'pb-recent-pick' : ''}`}
              data-recent={recent?.[k.id]}
            >
              <button
                type="button"
                data-pool-tile
                aria-disabled={!canPickThis || undefined}
                aria-pressed={selectable ? isSel : undefined}
                aria-label={[name, killerMaps.join(t('room.list.sep')), status, isMate ? t('room.pool.captainChoice') : ''].filter(Boolean).join(' — ')}
                onClick={() => (canPickThis ? onSelect(k.id) : onBlockedTap?.({ killer: k.id, state: st }))}
                className={`group relative flex w-full flex-col items-center gap-0.5 rounded-md border p-1 text-center transition ${
                  isSel
                    ? 'border-fg bg-surface-3 ring-2 ring-fg'
                    : isMate
                      ? 'border-dashed border-warn bg-surface-2 ring-1 ring-warn'
                      : 'border-border bg-surface-2'
                } ${hoverTone} ${hasMaps ? '' : dim}`}
              >
                <span className={`relative block w-full max-w-16 ${hasMaps ? dim : ''}`} style={tile ? { maxWidth: tile - 10 } : undefined}>
                  <Portrait roster={m.roster} slug={k.id} lang={d.lang} className={`aspect-square w-full text-base ${unavailable ? 'grayscale' : ''}`} />
                  {canPickThis && !isSel && selectKind && (
                    <span
                      aria-hidden
                      className={`pointer-events-none absolute inset-x-0 bottom-0 hidden items-center justify-center gap-1 rounded-b py-0.5 text-[11px] font-extrabold uppercase group-hover:flex group-focus-visible:flex group-active:flex ${
                        selectKind === 'ban' ? 'bg-ban-strong text-white' : 'bg-pick text-black'
                      }`}
                    >
                      {selectKind === 'ban' ? '✕' : '✓'} {selectKind === 'ban' ? t('room.pool.hoverBan') : t('room.pool.hoverPick')}
                    </span>
                  )}
                </span>
                <span className={`line-clamp-2 min-h-[2lh] leading-tight ${tile && tile >= 120 ? 'text-[13px]' : 'text-[11px]'} ${hasMaps ? dim : ''}`}>
                  {name}
                </span>
                <MapOptions maps={killerMaps} className={tile && tile >= 120 ? 'text-xs' : 'text-[11px]'} />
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

const TILE_MIN = 84;
/** Room for a map name in at most a few lines. */
const TILE_MIN_MAPS = 112;
const TILE_MAX = 176;
const TILE_GAP = 6;
/** Tile height for a tile width: square portrait, two lines of name, padding and border. */
const tileHeight = (w: number) => w + (w >= 120 ? 34 : 28);

/** Estimated height of a killer's maps in a tile (MapOptions), wrapping word by word, or anywhere in Japanese. */
function mapsHeight(w: number, maps: readonly string[]): number {
  const px = w >= 120 ? 12 : 11;
  const max = w - 20;
  let h = 0;
  for (const name of maps) {
    let lines = 1;
    let x = 0;
    for (const word of name.match(/[\u2E80-\uFFEF]|[^\s\u2E80-\uFFEF]+\s*/g) ?? []) {
      const ww = word.length * px * (/[\u2E80-\uFFEF]/.test(word) ? 1 : 0.6);
      if (x > 0 && x + ww > max) {
        lines++;
        x = 0;
      }
      x += ww;
    }
    h += lines * px * 1.25 + 6;
  }
  return h;
}

/**
 * The widest tile at which every killer still fits the list without scrolling, so a small pool fills
 * the panel instead of sitting in one corner. Only where the list has a fixed height (the desktop
 * one-screen layout); null keeps the default size (and scrolling) everywhere else.
 */
function useFitTile(ref: RefObject<HTMLUListElement | null>, maps: readonly (readonly string[])[]): number | null {
  const [tile, setTile] = useState<number | null>(null);
  useEffect(() => {
    const count = maps.length;
    const min = maps.some((x) => x.length > 0) ? TILE_MIN_MAPS : TILE_MIN;
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const measure = () => {
      if (!desktop.matches || count === 0) return setTile(null);
      const W = el.clientWidth - 4;
      const H = el.clientHeight - 4;
      let best: number | null = null;
      for (let cols = 1; cols <= count; cols++) {
        const w = Math.floor((W - TILE_GAP * (cols - 1)) / cols);
        if (w < min) break;
        const width = Math.min(w, TILE_MAX);
        const rows = Math.ceil(count / cols);
        let needed = rows * tileHeight(width) + TILE_GAP * (rows - 1);
        for (let i = 0; i < count; i += cols) needed += Math.max(...maps.slice(i, i + cols).map((x) => mapsHeight(width, x)));
        if (needed <= H) {
          best = width;
          break;
        }
      }
      setTile(best);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    desktop.addEventListener('change', measure);
    return () => {
      ro.disconnect();
      desktop.removeEventListener('change', measure);
    };
  }, [ref, maps]);
  return tile;
}
