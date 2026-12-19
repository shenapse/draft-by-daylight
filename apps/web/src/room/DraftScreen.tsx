import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { AbandonBanner, ActionBar, UndoBanner } from './ActionBar';
import { useRoomModel } from './context';
import { sideText } from './describe';
import { RoomHeader } from './Header';
import { KillerPool } from './Pool';
import { SequenceStrip } from './Sequence';
import { SetsRow } from './SetsPanel';
import { StaffBar } from './StaffPanel';
import { TeamPanel } from './TeamPanel';
import { TopBar } from './TopBar';
import { TeamName } from './ui';

/** Live draft (also complete, finalized and abandoned). Desktop: one screen, no page scroll. Mobile: stacked. */
export function DraftScreen() {
  const t = useT();
  const m = useRoomModel();
  const { view } = m;
  const draft = view.draft;
  const p = draft?.pending ?? null;

  // Local selection belongs to one pending item: a new turn (even the same team's) needs a fresh one.
  const [sel, setSel] = useState<{ key: string; killer: string } | null>(null);
  const canSelect = !!m.actorTeam && p?.type === 'select';
  const fromServer = m.isCaptain && canSelect && view.tentative && draft?.available.includes(view.tentative) ? view.tentative : null;
  const selected = canSelect ? (sel?.key === m.pKey ? sel.killer : fromServer) : null;
  const onSelect = useCallback(
    (killer: string) => {
      setSel({ key: m.pKey, killer });
      // Teammates see the captain's tentative choice. Staff choices stay local.
      if (!m.onBehalfOf) void m.send({ type: 'tentative', killer }, { quiet: true });
    },
    [m],
  );
  const clearSelection = useCallback(() => setSel(null), []);
  useEffect(() => setSel((s) => (s && s.key !== m.pKey ? null : s)), [m.pKey]);

  useTabTitle();

  // Mobile: the action bar is fixed to the bottom; reserve its height.
  const barRef = useRef<HTMLDivElement>(null);
  const [barH, setBarH] = useState(0);
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBarH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const teammateChoice = !m.isCaptain && m.myTeam && p?.type === 'select' && p.team === m.myTeam ? view.tentative : null;

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden" data-testid="room-screen" data-status={view.status} data-revision={view.revision}>
      <RoomHeader />
      <StaffBar />
      {m.isOrganizer && (
        <p className="border-b border-border bg-surface px-3 py-1 text-xs text-muted">{sideText(m.d, 'room.organizerReadOnly')}</p>
      )}
      <TopBar />
      <SequenceStrip />
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 p-2 sm:grid-cols-2 lg:grid-cols-[15rem_minmax(0,1fr)_15rem] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_17rem]">
        <TeamPanel slot="team1" className="order-2 lg:order-1" />
        <section className="order-1 flex min-h-0 flex-col rounded-lg border border-border bg-surface sm:col-span-2 lg:order-2 lg:col-span-1">
          <div className="flex min-h-0 flex-1 flex-col gap-2 p-2">
            <AbandonBanner />
            <UndoBanner />
            {m.onBehalfOf === undefined && m.isStaff && m.actingFor && p && 'team' in p && p.team !== m.actingFor && (
              <p className="text-xs text-muted">
                {sideText(m.d, 'room.staff.actForIdle')} <TeamName slot={m.actingFor} names={m.teamNames} />
              </p>
            )}
            <KillerPool selectable={canSelect} selected={selected} onSelect={onSelect} teammateChoice={teammateChoice} />
          </div>
          <div style={{ height: barH }} className="lg:hidden" aria-hidden />
          <div ref={barRef} className="max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-20 max-lg:shadow-[0_-8px_24px_rgb(0_0_0/0.5)]">
            <ActionBar selected={selected} clearSelection={clearSelection} />
          </div>
        </section>
        <TeamPanel slot="team2" className="order-3" />
      </div>
      <SetsRow sets={draft?.sets ?? null} d={m.d} roster={m.roster} setCount={view.ruleset.setCount} sides={view.ruleset.sides} className="px-2 pb-2" />
    </div>
  );
}

/** Tab title shows a turn indicator when the viewer's team has to act. */
function useTabTitle() {
  const t = useT();
  const m = useRoomModel();
  const mine = !!m.actorTeam && m.actorTeam === m.myTeam;
  const title = m.view.config.title;
  useEffect(() => {
    const prev = document.title;
    document.title = `${mine ? `▶ ${t('room.title.yourTurn')} · ` : ''}${title} — ${t('app.name')}`;
    return () => {
      document.title = prev;
    };
  }, [mine, title, t]);
}
