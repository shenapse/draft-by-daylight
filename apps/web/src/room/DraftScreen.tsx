import { useCallback, useEffect, useRef, useState } from 'react';
import { TEAM_SLOTS, type TeamSlot } from '@pb/core';
import { useT } from '../i18n';
import { AbandonBanner, ActionBar, DraftFooter, SelectConfirmDialog, UndoBanner } from './ActionBar';
import { useRoomModel, type RoomModel } from './context';
import { describePending, describeRight, killerName, rightsBlock, sideText, teamName } from './describe';
import { RoomHeader } from './Header';
import { ClaimCaptain } from './Members';
import { KillerPool, type PoolTapBlocked } from './Pool';
import { SequenceStrip } from './Sequence';
import { SetsRow } from './SetsPanel';
import { StaffBar } from './StaffPanel';
import { TopBar } from './TopBar';
import { Button, TeamBadge, TeamName } from './ui';

/** Live draft (also complete, finalized and abandoned). Desktop: one screen, no page scroll. Mobile: stacked. */
export function DraftScreen() {
  const m = useRoomModel();
  const { view } = m;
  const draft = view.draft;
  const p = draft?.pending ?? null;

  // Local selection belongs to one pending item: a new turn (even the same team's) needs a fresh one.
  const [sel, setSel] = useState<{ key: string; killer: string | null } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [promptMinimized, setPromptMinimized] = useState(false);
  const [blockedNotice, setBlockedNotice] = useState<{ info: PoolTapBlocked; nonce: number } | null>(null);

  const canSelect = !!m.actorTeam && p?.type === 'select';
  const selectKind = canSelect && p?.type === 'select' ? p.kind : null;
  const fromServer = m.isCaptain && canSelect && view.tentative && draft?.available.includes(view.tentative) ? view.tentative : null;
  const selected = canSelect ? (sel?.key === m.pKey ? sel.killer : fromServer) : null;
  const onSelect = useCallback(
    (killer: string) => {
      setBlockedNotice(null);
      setSel({ key: m.pKey, killer });
      setConfirmOpen(true);
      // Teammates see the captain's tentative choice. Staff choices stay local.
      if (!m.onBehalfOf) void m.send({ type: 'tentative', killer }, { quiet: true });
    },
    [m],
  );
  const onBlockedTap = useCallback((info: PoolTapBlocked) => {
    setBlockedNotice((prev) => ({ info, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);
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
    setBlockedNotice(null);
  }, [m.pKey]);
  useEffect(() => {
    if (!canSelect) setConfirmOpen(false);
    else setBlockedNotice(null);
  }, [canSelect]);

  useTabTitle();

  // Every step is done: the decided sets take the place of the killer pool.
  const finished = view.status === 'complete' || view.status === 'finalized';

  const teammateChoice = !m.isCaptain && m.myTeam && p?.type === 'select' && p.team === m.myTeam ? view.tentative : null;
  const panelFrame = canSelect
    ? selectKind === 'ban'
      ? 'border-ban/75 pb-panel-glow-ban'
      : 'border-pick/75 pb-panel-glow-pick'
    : 'border-border';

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
        <section className={`flex min-h-0 flex-1 flex-col rounded-lg border bg-surface transition ${panelFrame}`}>
          <ActionBar promptMinimized={promptMinimized} onPromptMinimizedChange={setPromptMinimized} />
          <div className="flex min-h-0 flex-1 flex-col gap-2 p-2">
            {m.myTeam && <ClaimCaptain slot={m.myTeam} banner />}
            <AbandonBanner />
            <UndoBanner />
            {m.onBehalfOf === undefined && m.isStaff && m.actingFor && p && 'team' in p && p.team !== m.actingFor && (
              <p className="text-xs text-muted">
                {sideText(m.d, 'room.staff.actForIdle')} <TeamName slot={m.actingFor} names={m.teamNames} />
              </p>
            )}
            {finished ? (
              <div className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto py-3 lg:py-6" data-testid="final-sets">
                <SetsRow sets={draft?.sets ?? null} d={m.d} roster={m.roster} setCount={view.ruleset.setCount} sides={view.ruleset.sides} hero />
              </div>
            ) : (
              <KillerPool
                selectable={canSelect}
                selectKind={selectKind}
                selected={selected}
                onSelect={onSelect}
                onBlockedTap={onBlockedTap}
                teammateChoice={teammateChoice}
              />
            )}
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
      {!finished && (
        <SetsRow sets={draft?.sets ?? null} d={m.d} roster={m.roster} setCount={view.ruleset.setCount} sides={view.ruleset.sides} className="px-2 pb-2" />
      )}
      <DraftFooter />
      <TurnFlashBanner />
      {blockedNotice && (
        <PoolStatusNotice
          info={blockedNotice.info}
          nonce={blockedNotice.nonce}
          promptMinimized={promptMinimized}
          onOpenPrompt={() => {
            setPromptMinimized(false);
            setBlockedNotice(null);
          }}
          onClose={() => setBlockedNotice(null)}
        />
      )}
    </div>
  );
}

interface NoticeContent {
  title: string;
  body: string;
  team?: TeamSlot | null;
  tone: 'team1' | 'team2' | 'warn' | 'neutral';
  canOpenPrompt?: boolean;
}

function buildPoolNotice(m: RoomModel, info: PoolTapBlocked, promptMinimized: boolean): NoticeContent {
  const { view, d } = m;
  const t = d.t;
  const p = view.draft?.pending ?? null;

  // 1. Killer already banned or picked (when it IS the viewer's select turn, or always if taken).
  if (info.state.s !== 'available' && m.actorTeam && p?.type === 'select') {
    const kName = killerName(d, info.killer);
    const title = t('room.poolNotice.unavailableTitle', { killer: kName });
    if (info.state.s === 'banned') {
      return {
        title,
        body: info.state.by
          ? t('room.poolNotice.bannedByBody', { team: teamName(d, info.state.by) })
          : t('room.poolNotice.bannedRandomBody'),
        team: info.state.by,
        tone: info.state.by ?? 'neutral',
      };
    }
    const set = info.state.set + 1;
    return {
      title,
      body: info.state.by
        ? t('room.poolNotice.pickedByBody', { set, team: teamName(d, info.state.by) })
        : t('room.poolNotice.pickedBody', { set }),
      team: info.state.by,
      tone: info.state.by ?? 'neutral',
    };
  }

  // 2. Draft ended.
  if (view.status === 'complete' || view.status === 'finalized' || view.status === 'abandoned') {
    return {
      title: t('room.poolNotice.endedTitle'),
      body:
        view.status === 'complete'
          ? t('room.poolNotice.completeBody')
          : view.status === 'finalized'
            ? t('room.poolNotice.finalizedBody')
            : t('room.poolNotice.abandonedBody'),
      tone: 'neutral',
    };
  }

  // 3. Paused by staff.
  if (view.paused) {
    return {
      title: t('room.poolNotice.pausedTitle'),
      body: t('room.poolNotice.pausedBody'),
      tone: 'warn',
    };
  }

  // 4. Non-select step (rights, chooseFirst, chooseSide, confirmToss).
  if (p && p.type !== 'select') {
    const txt = describePending(d, p);
    const isModalStep = p.type === 'chooseFirst' || p.type === 'chooseSide' || p.type === 'rights';
    return {
      title: t('room.poolNotice.otherStepTitle'),
      body: t('room.poolNotice.otherStepBody', { action: txt.action }),
      team: 'team' in p ? p.team : null,
      tone: 'team' in p ? p.team : 'neutral',
      canOpenPrompt: isModalStep && !!m.actorTeam && promptMinimized,
    };
  }

  // 5. Select step, not the viewer's turn to act.
  if (p?.type === 'select') {
    const txt = describePending(d, p);
    if (m.isStaff) {
      return {
        title: sideText(d, 'room.poolNotice.staffIdleTitle'),
        body: sideText(d, 'room.poolNotice.staffIdleBody'),
        team: p.team,
        tone: p.team,
      };
    }
    if (m.isOrganizer) {
      return {
        title: t('room.poolNotice.organizerTitle'),
        body: sideText(d, 'room.poolNotice.organizerBody'),
        team: p.team,
        tone: 'neutral',
      };
    }
    if (m.myTeam && p.team === m.myTeam && !m.isCaptain) {
      const hasCaptain = !!view.teams[m.myTeam === 'team1' ? 0 : 1].captainId;
      return hasCaptain
        ? {
            title: t('room.poolNotice.memberTitle'),
            body: t('room.poolNotice.memberBody'),
            team: p.team,
            tone: p.team,
          }
        : {
            title: t('room.poolNotice.noCaptainTitle'),
            body: t('room.poolNotice.noCaptainBody'),
            team: p.team,
            tone: 'warn',
          };
    }
    if (m.myTeam && p.team !== m.myTeam) {
      return {
        title: t('room.poolNotice.opponentTurnTitle', { team: teamName(d, p.team) }),
        body: t('room.poolNotice.opponentTurnBody', { action: txt.action }),
        team: p.team,
        tone: p.team,
      };
    }
    return {
      title: t('room.poolNotice.spectatorTitle'),
      body: sideText(d, 'room.poolNotice.spectatorBody'),
      team: p.team,
      tone: p.team,
    };
  }

  return {
    title: t('room.poolNotice.spectatorTitle'),
    body: sideText(d, 'room.poolNotice.spectatorBody'),
    tone: 'neutral',
  };
}

/**
 * Lightweight floating window shown when the user taps a killer they cannot select right now.
 * Auto-dismisses after ~3.5 s (paused on hover), and closes immediately on ×, Esc or outside tap.
 */
function PoolStatusNotice({
  info,
  nonce,
  promptMinimized,
  onOpenPrompt,
  onClose,
}: {
  info: PoolTapBlocked;
  nonce: number;
  promptMinimized: boolean;
  onOpenPrompt: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const m = useRoomModel();
  const cardRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const content = buildPoolNotice(m, info, promptMinimized);

  useEffect(() => {
    if (hovered) return;
    const ms = content.canOpenPrompt ? 5000 : 3500;
    const id = setTimeout(onClose, ms);
    return () => clearTimeout(id);
  }, [nonce, hovered, content.canOpenPrompt, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (cardRef.current?.contains(target)) return;
      if (target.closest('[data-pool-tile]')) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [onClose]);

  const borderTone =
    content.tone === 'team1'
      ? 'border-team1/70 shadow-[0_0_24px_rgb(59_158_255/0.22),0_16px_40px_rgb(0_0_0/0.7)]'
      : content.tone === 'team2'
        ? 'border-team2/70 shadow-[0_0_24px_rgb(255_138_61/0.22),0_16px_40px_rgb(0_0_0/0.7)]'
        : content.tone === 'warn'
          ? 'border-warn/70 shadow-[0_0_24px_rgb(245_217_10/0.18),0_16px_40px_rgb(0_0_0/0.7)]'
          : 'border-border-strong shadow-[0_16px_40px_rgb(0_0_0/0.7)]';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-3 sm:bottom-10">
      <div
        key={nonce}
        ref={cardRef}
        role="status"
        aria-live="polite"
        data-testid="pool-status-notice"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className={`pointer-events-auto flex w-[min(26rem,100%)] items-start gap-3 rounded-xl border bg-surface/96 px-4 py-3 text-sm backdrop-blur-sm ${borderTone}`}
        style={{ animation: nonce > 1 ? 'pb-nudge .2s ease-out' : 'pb-pop-in .18s ease-out' }}
      >
        <span aria-hidden className="mt-0.5 shrink-0">
          {content.team ? <TeamBadge slot={content.team} className="!size-5 !text-[11px]" /> : <span className="text-base text-muted">ℹ</span>}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-bold text-fg">{content.title}</p>
          <p className="text-xs leading-relaxed text-muted">{content.body}</p>
          {content.canOpenPrompt && (
            <div className="pt-1">
              <Button size="sm" variant="primary" onClick={onOpenPrompt}>
                {t('room.actionModal.open')}
              </Button>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('btn.close')}
          className="-mt-0.5 -mr-1 shrink-0 rounded p-1 text-muted hover:bg-surface-3 hover:text-fg"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

/**
 * Brief non-blocking flash banner shown when a killer select turn newly arrives for this viewer.
 * Never fires on initial page load; fades out automatically after ~2.2 s.
 */
function TurnFlashBanner() {
  const t = useT();
  const m = useRoomModel();
  const p = m.view.draft?.pending ?? null;
  const activeSelect = m.view.status === 'drafting' && !!m.actorTeam && p?.type === 'select';
  const token = activeSelect ? `${m.pKey}:${m.actorTeam}` : null;

  const prevToken = useRef<string | null | undefined>(undefined);
  const [flash, setFlash] = useState<{ key: string; kind: 'ban' | 'pick'; team: TeamSlot; action: string; actingFor: boolean } | null>(null);

  useEffect(() => {
    // Skip initial mount so refreshing a room mid-turn doesn't flash unexpectedly.
    if (prevToken.current === undefined) {
      prevToken.current = token;
      return;
    }
    if (token && token !== prevToken.current && p?.type === 'select' && m.actorTeam) {
      const txt = describePending(m.d, p);
      setFlash({
        key: token,
        kind: p.kind,
        team: m.actorTeam,
        action: txt.action,
        actingFor: !!m.onBehalfOf,
      });
    } else if (!token) {
      setFlash(null);
    }
    prevToken.current = token;
  }, [token, p, m.actorTeam, m.onBehalfOf, m.d]);

  useEffect(() => {
    if (!flash) return;
    const id = setTimeout(() => setFlash(null), 2300);
    return () => clearTimeout(id);
  }, [flash]);

  if (!flash) return null;
  const isBan = flash.kind === 'ban';
  return (
    <div className="pointer-events-none fixed inset-x-0 top-14 z-40 flex justify-center px-3" aria-live="polite">
      <div
        key={flash.key}
        role="status"
        data-testid="turn-flash-banner"
        className={`flex max-w-full items-center gap-2.5 rounded-full border-2 bg-surface/96 px-4 py-2 text-sm font-bold shadow-2xl backdrop-blur-sm ${
          isBan
            ? 'border-ban text-fg shadow-[0_0_28px_rgb(229_72_77/0.4)]'
            : 'border-pick text-fg shadow-[0_0_28px_rgb(48_164_108/0.4)]'
        }`}
        style={{ animation: 'pb-flash-banner 2.3s ease-out forwards' }}
      >
        <TeamBadge slot={flash.team} className="!size-5 !text-[11px]" />
        <span className={`rounded px-1.5 py-0.5 text-xs font-extrabold uppercase ${isBan ? 'bg-ban text-white' : 'bg-pick text-black'}`}>
          ▶ {flash.actingFor ? t('room.turnFlash.actingFor', { team: teamName(m.d, flash.team) }) : t('room.turnFlash.label')}
        </span>
        <span className="truncate">{flash.action}</span>
      </div>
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
