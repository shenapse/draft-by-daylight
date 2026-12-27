// A set's map draft: the maps of its killer, what is banned, and (for who acts) one to choose.
import { useEffect, useState } from 'react';
import type { PendingItem } from '@pb/core';
import { MapFilter } from '../components/MapFilter';
import { useT } from '../i18n';
import { useRoomModel } from './context';
import { describePending, killerName, mapName, teamName } from './describe';
import { Button, onRadioKeys, Portrait, TeamBadge } from './ui';

export function MapAction({ p, inModal = false }: { p: Extract<PendingItem, { type: 'selectMap' }>; inModal?: boolean }) {
  const t = useT();
  const m = useRoomModel();
  const { view, d } = m;
  // The choice belongs to one step: a new turn starts from the server's tentative map, if any.
  const [local, setLocal] = useState<{ key: string; map: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setLocal((x) => (x && x.key !== m.pKey ? null : x)), [m.pKey]);

  const set = view.draft?.sets[p.setIndex];
  const candidates = set?.mapDraft?.candidates ?? p.options;
  const bans = new Map((set?.mapDraft?.bans ?? []).map((b) => [b.map, b.by]));
  const isBan = p.kind === 'ban';
  const what = describePending(d, p).action;
  const tentative = view.tentativeMap && p.options.includes(view.tentativeMap) ? view.tentativeMap : null;

  if (!m.actorTeam) {
    return (
      <div className="flex w-full flex-col gap-1.5" data-testid="map-waiting">
        {m.myTeam === p.team && tentative && <span className="text-sm text-fg">{t('room.captainConsidering', { killer: mapName(d, tentative)! })}</span>}
        <ul aria-label={t('room.map.list')} className="flex flex-wrap gap-1.5 text-xs">
          {candidates.map((id) => {
            const by = bans.get(id);
            return (
              <li
                key={id}
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${
                  by ? 'border-ban/40 text-muted' : m.myTeam === p.team && id === tentative ? 'border-accent text-fg' : 'border-border text-fg'
                }`}
              >
                {by && <TeamBadge slot={by} className="!size-3 !text-[8px]" />}
                {by && <span aria-hidden className="font-black text-ban">✕</span>}
                <span className={by ? 'line-through' : ''}>{mapName(d, id)}</span>
                {by && <span className="sr-only">{t('room.map.bannedBy', { team: teamName(d, by) })}</span>}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  const choice = local?.key === m.pKey ? local.map : m.isCaptain && !m.onBehalfOf ? tentative : null;
  const choose = (map: string) => {
    setLocal({ key: m.pKey, map });
    // Teammates see the captain's tentative choice. Staff choices stay local.
    if (!m.onBehalfOf) void m.send({ type: 'tentativeMap', map }, { quiet: true });
  };
  return (
    <div className={`flex w-full flex-col ${inModal ? 'min-h-0 gap-3' : 'gap-2'}`} data-testid="action-map">
      <div className="flex items-center gap-2.5">
        {set?.killer && <Portrait roster={m.roster} slug={set.killer} lang={d.lang} className="size-11" />}
        <div className="min-w-0">
          <p className="text-base font-bold text-fg">{what}</p>
          <p className="truncate text-xs text-muted">
            {set?.killer ? killerName(d, set.killer) : ''}
            {p.redraft && <span className="text-warn"> · {t('room.map.redraft')}</span>}
          </p>
        </div>
      </div>
      <MapFilter key={m.pKey} ids={candidates} index={m.roster}>
        {(visible) => (
          <>
            <div role="radiogroup" aria-label={what} onKeyDown={onRadioKeys} className="grid max-h-[50dvh] min-h-28 auto-rows-max grid-cols-2 gap-2 overflow-y-auto p-0.5 sm:grid-cols-3">
              {visible.map((id) => {
                const by = bans.get(id);
                const on = choice === id;
                const image = m.roster.map(id)?.image;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={!!by}
                    onClick={() => choose(id)}
                    className={`relative flex min-w-0 flex-col overflow-hidden rounded-lg border-2 text-left transition ${
                      on
                        ? isBan
                          ? 'border-ban ring-2 ring-ban'
                          : 'border-pick ring-2 ring-pick'
                        : by
                          ? 'border-border opacity-50'
                          : 'border-border-strong bg-surface-2 hover:bg-surface-3'
                    }`}
                  >
                    {image ? <img src={image} alt="" className={`h-16 w-full object-cover ${by ? 'grayscale' : ''}`} /> : <span aria-hidden className="h-16 w-full bg-surface-3" />}
                    <span className="px-2 py-1.5 text-xs leading-tight font-semibold">
                      <span className={by ? 'line-through' : ''}>{mapName(d, id)}</span>
                      {by && <span className="block font-normal text-ban">✕ {t('room.map.bannedBy', { team: teamName(d, by) })}</span>}
                    </span>
                    {on && (
                      <span aria-hidden className={`absolute top-1 right-1 rounded px-1 text-sm font-black ${isBan ? 'bg-ban-strong text-white' : 'bg-pick text-black'}`}>
                        {isBan ? '✕' : '✓'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <Button
              size="lg"
              variant={isBan ? 'danger' : 'primary'}
              // Long map names take a second line on a phone instead of running out of the button.
              className="!h-auto min-h-11 w-full py-2 leading-snug text-balance !whitespace-normal"
              data-testid="confirm-map"
              disabled={!choice || !visible.includes(choice)}
              busy={busy}
              onClick={async () => {
                if (!choice) return;
                setBusy(true);
                await m.send({ type: 'act', action: { kind: 'selectMap', map: choice }, onBehalfOf: m.onBehalfOf });
                setBusy(false);
              }}
            >
              {choice ? t(isBan ? 'room.map.confirmBan' : 'room.map.confirmPick', { map: mapName(d, choice)!, set: p.setIndex + 1 }) : t('room.map.choose')}
            </Button>
          </>
        )}
      </MapFilter>
    </div>
  );
}
