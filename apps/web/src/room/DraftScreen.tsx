import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TEAM_SLOTS, type TeamSlot } from '@pb/core';
import { useT } from '../i18n';
import { AbandonBanner, ActionBar, SelectConfirmDialog, UndoBanner } from './ActionBar';
import { useRoomModel } from './context';
import { describeRight, rightsBlock, sideText } from './describe';
import { RoomHeader } from './Header';
import { ClaimCaptain } from './Members';
import { KillerPool } from './Pool';
import { SequenceStrip } from './Sequence';
import { SetsRow } from './SetsPanel';
import { StaffBar } from './StaffPanel';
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
  const [sel, setSel] = useState<{ key: string; killer: string | null } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const canSelect = !!m.actorTeam && p?.type === 'select';
  const fromServer = m.isCaptain && canSelect && view.tentative && draft?.available.includes(view.tentative) ? view.tentative : null;
  const selected = canSelect ? (sel?.key === m.pKey ? sel.killer : fromServer) : null;
  const onSelect = useCallback(
    (killer: string) => {
      setSel({ key: m.pKey, killer });
      setConfirmOpen(true);
      // Teammates see the captain's tentative choice. Staff choices stay local.
      if (!m.onBehalfOf) void m.send({ type: 'tentative', killer }, { quiet: true });
    },
    [m],
  );
  const cancelSelection = useCallback(() => {
    setConfirmOpen(false);
    setSel({ key: m.pKey, killer: null });
    if (!m.onBehalfOf) void m.send({ type: 'tentative', killer: null }, { quiet: true });
  }, [m]);
  const clearSelection = useCallback(() => {
    setConfirmOpen(false);
    setSel(null);
  }, []);
  useEffect(() => {
    setSel((s) => (s && s.key !== m.pKey ? null : s));
    setConfirmOpen(false);
  }, [m.pKey]);
  useEffect(() => {
    if (!canSelect) setConfirmOpen(false);
  }, [canSelect]);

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
      <RightsBar />
      <div className="flex min-h-0 flex-1 flex-col p-2">
        <section className="flex min-h-0 flex-1 flex-col rounded-lg border border-border bg-surface">
          <div className="flex min-h-0 flex-1 flex-col gap-2 p-2">
            {m.myTeam && <ClaimCaptain slot={m.myTeam} banner />}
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
            <ActionBar />
          </div>
          <SelectConfirmDialog
            open={canSelect && confirmOpen}
            p={p?.type === 'select' ? p : null}
            selected={selected}
            onCancel={cancelSelection}
            onConfirmed={clearSelection}
          />
        </section>
      </div>
      <SetsRow sets={draft?.sets ?? null} d={m.d} roster={m.roster} setCount={view.ruleset.setCount} sides={view.ruleset.sides} className="px-2 pb-2" />
    </div>
  );
}

/** Slim strip showing rights held by each team once resolved. Hidden when no rights are held. */
function RightsBar() {
  const t = useT();
  const m = useRoomModel();
  const { view, d } = m;
  const draft = view.draft;
  if (!draft) return null;
  const byTeam: Record<TeamSlot, string[]> = { team1: [], team2: [] };
  for (const r of Object.values(draft.rights)) {
    const b = rightsBlock(view.ruleset, r.blockId);
    if (!b) continue;
    for (const i of [0, 1] as const) {
      byTeam[r.holders[i]].push(describeRight(d, b.rights[i]));
    }
  }
  if (!byTeam.team1.length && !byTeam.team2.length) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border bg-surface-2/60 px-3 py-1 text-xs"
      data-testid="rights-bar"
    >
      {TEAM_SLOTS.map((slot) =>
        byTeam[slot].length > 0 ? (
          <div key={slot} className="flex min-w-0 items-center gap-1.5">
            <TeamName slot={slot} names={m.teamNames} className="shrink-0" />
            <span className="sr-only">{t('room.rightsHeld')}:</span>
            <span className="truncate text-muted">
              {byTeam[slot].map((h) => `★ ${h}`).join(' · ')}
            </span>
          </div>
        ) : null,
      )}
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
