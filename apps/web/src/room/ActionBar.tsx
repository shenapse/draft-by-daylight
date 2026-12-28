import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { mapsOf, otherTeam, type DraftHistoryEntry, type PendingItem, type TeamSlot } from '@pb/core';
import type { FromRoomState } from '../pages/NewRoomPage';
import { useT } from '../i18n';
import { isAction } from './announce';
import { useAnnounceCover, useRecentChange } from './AnnounceProvider';
import { useRoomModel } from './context';
import { LastAction } from './LastAction';
import { describeDraftEntry, describePending, describeRight, fmtDateTime, killerName, mapNames, rightsBlock, sideText, teamName } from './describe';
import { buttonClass } from '../components/ui/button';
import { IconExternal, IconLock } from '../components/ui';
import { Button, ConfirmDialog, CopyButton, Dialog, onRadioKeys, Portrait, TeamBadge, TeamName } from './ui';
import { ShareImageButton } from '../share/ShareImage';
import { MapAction } from './MapAction';
import { SetsRow } from './SetsPanel';

type PromptStep = Extract<PendingItem, { type: 'chooseFirst' | 'chooseSide' | 'selectMap' | 'rights' }>;
/** Steps decided in the prompt window instead of on the killer pool. */
export const isPromptStep = (p: PendingItem): p is PromptStep =>
  p.type === 'chooseFirst' || p.type === 'chooseSide' || p.type === 'selectMap' || p.type === 'rights';

/**
 * Top of the main draft panel (above the killer pool): what this viewer can do now. Prompt for
 * bans/picks (confirmation opens in a modal window when a killer is selected), two options +
 * confirm for choices and rights, abandoning and finalization. While others act, the turn itself is in
 * the TopBar; here only what it does not say. The latest action is always at the end.
 */
export function ActionBar({
  promptMinimized,
  onPromptMinimizedChange,
}: {
  promptMinimized?: boolean;
  onPromptMinimizedChange?: (minimized: boolean) => void;
} = {}) {
  const t = useT();
  const m = useRoomModel();
  const { view } = m;
  const p = view.draft?.pending ?? null;
  const isPromptOverlay =
    view.status === 'drafting' && !!m.actorTeam && !!p && isPromptStep(p);
  const [localMinimized, setLocalMinimized] = useState(false);
  const minimized = promptMinimized ?? localMinimized;
  const setMinimized = onPromptMinimizedChange ?? setLocalMinimized;

  // Re-open the decision window whenever a new non-pick/ban turn arrives (or staff starts acting for a team).
  useEffect(() => setMinimized(false), [m.pKey, m.actorTeam, setMinimized]);
  // Putting the prompt away leaves the focus on the button that brings it back.
  const bar = useRef<HTMLDivElement>(null);
  const peeked = useRef(false);
  useEffect(() => {
    if (minimized && peeked.current) bar.current?.querySelector<HTMLElement>('[data-testid="action-prompt-open"]')?.focus({ preventScroll: true });
    peeked.current = false;
  }, [minimized]);

  let main: ReactNode = null;
  if (view.status === 'abandoned') main = <AbandonedPanel />;
  else if (view.status === 'complete' || view.status === 'finalized') main = <FinalizePanel />;
  else if (p) {
    if (p.type === 'select') main = <SelectAction p={p} />;
    else if (p.type === 'confirmToss') main = <TossAction p={p} />;
    else if (isPromptOverlay) {
      const txt = describePending(m.d, p);
      main = (
        <div className="flex w-full flex-wrap items-center gap-2">
          <span className="animate-pulse rounded bg-accent px-1.5 py-0.5 text-xs font-bold text-white">{t('room.yourTurn')}</span>
          <span className="text-sm font-semibold text-fg">{txt.action}</span>
          {minimized && (
            <Button size="sm" variant="primary" className="ml-auto" onClick={() => setMinimized(false)} data-testid="action-prompt-open">
              {t('room.actionModal.open')}
            </Button>
          )}
        </div>
      );
    } else if (p.type === 'rights') main = <RightsAction p={p} />;
    else if (p.type === 'selectMap') main = <MapAction p={p} />;
    else main = <ChoiceAction p={p} />;
  }
  const showLast = view.status === 'drafting' || view.status === 'complete';

  const showOverlay = isPromptOverlay && !minimized && !!p && isPromptStep(p);
  const canConfirmFinalize =
    view.status === 'complete' &&
    (view.finalize.requires === 'staff' ? m.isStaff && !view.finalize.confirmed.staff : m.isCaptain && !!m.myTeam && !view.finalize.confirmed[m.myTeam]);
  const isSelectTurn = view.status === 'drafting' && !!m.actorTeam && p?.type === 'select';
  const highlighted = isPromptOverlay || canConfirmFinalize;

  const barTone = isSelectTurn
    ? p.kind === 'ban'
      ? 'border-ban/55 bg-ban/12'
      : 'border-pick/55 bg-pick/12'
    : highlighted
      ? 'border-accent/60 bg-accent/12'
      : 'border-border bg-surface-2/40';

  return (
    <>
      <div ref={bar} className={`flex flex-col gap-2 rounded-t-lg border-b px-3 py-2 transition-colors ${barTone}`}>
        {m.onBehalfOf && !showOverlay && (
          <p className="rounded bg-warn/15 px-2 py-1 text-xs font-semibold text-warn" role="status">
            ⚠ {t_actingFor(m)}
          </p>
        )}
        <div className="flex min-h-7 min-w-0 flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-auto flex-wrap items-center gap-2 empty:hidden">{main}</div>
          {showLast && <LastAction />}
        </div>
      </div>
      {showOverlay && (
        <ActionPromptOverlay
          p={p}
          onPeek={() => {
            peeked.current = true;
            setMinimized(true);
          }}
        />
      )}
    </>
  );
}

/**
 * Centered attention-drawing card for non-pick/ban actions (chooseFirst, chooseSide, maps, rights),
 * matching TossReveal (never blocks header/room controls around it) while letting the user peek
 * at the full board at any time.
 */
function ActionPromptOverlay({
  p,
  onPeek,
}: {
  p: PromptStep;
  onPeek: () => void;
}) {
  const t = useT();
  const m = useRoomModel();
  const txt = describePending(m.d, p);
  const section = useRef<HTMLElement>(null);

  // The first choice takes the focus when the prompt appears or moves on to another step.
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const active = document.activeElement;
    // Staff arrowing through "act for" stay in that group.
    if (active?.matches(':focus-visible') && !el.contains(active) && active.closest('[role="radiogroup"]')) return;
    const first = el.querySelector<HTMLElement>('[role="radio"]:not(:disabled)') ?? el.querySelector<HTMLElement>('button:not(:disabled)');
    first?.focus({ preventScroll: true });
  }, [m.pKey, m.actorTeam]);

  // Escape is "view board". Capture: seen before whatever is on top closes itself.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat || e.isComposing || e.defaultPrevented) return;
      // A search box with text in it is cleared by Escape.
      if (e.target instanceof HTMLInputElement && e.target.type === 'search' && e.target.value) return;
      // A modal dialog, or a card opened on top, takes Escape first.
      if (document.querySelector('dialog[open], [data-esc-layer]')) return;
      onPeek();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onPeek]);

  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-4">
      <section
        ref={section}
        role="dialog"
        aria-label={txt.action}
        data-testid="action-prompt-modal"
        className="pointer-events-auto flex max-h-[90dvh] w-[min(32rem,100%)] flex-col gap-3 overflow-y-auto rounded-xl border-2 border-accent/85 bg-surface/98 p-5 shadow-[0_0_36px_rgb(109_74_255/0.3),0_20px_50px_rgb(0_0_0/0.75)]"
        style={{ animation: 'pb-pop-in .22s ease-out' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 animate-pulse rounded bg-accent px-2 py-0.5 text-xs font-bold text-white">{t('room.yourTurn')}</span>
            {txt.phase && <span className="truncate text-xs font-medium text-muted">{txt.phase}</span>}
          </div>
          <Button size="sm" variant="ghost" onClick={onPeek} data-testid="action-prompt-peek">
            {t('room.actionModal.peek')}
          </Button>
        </div>
        {m.onBehalfOf && (
          <p className="rounded bg-warn/15 px-2.5 py-1.5 text-xs font-semibold text-warn" role="status">
            ⚠ {t_actingFor(m)}
          </p>
        )}
        {p.type === 'rights' ? (
          <RightsAction p={p} inModal />
        ) : p.type === 'selectMap' ? (
          <MapAction p={p} inModal />
        ) : (
          <ChoiceAction p={p} inModal />
        )}
      </section>
    </div>
  );
}

/** Non-fixed footer at the very bottom of the page for secondary room controls (undo / abandon). */
export function DraftFooter() {
  const m = useRoomModel();
  const last = canShowUndo(m);
  const abandon = canShowAbandon(m);
  if (!last && !abandon) return null;
  return (
    <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-surface px-3 py-1.5" data-testid="draft-footer">
      {last && <UndoButton last={last} />}
      {abandon && <AbandonButton />}
    </footer>
  );
}

function t_actingFor(m: ReturnType<typeof useRoomModel>) {
  return m.d.t('room.actingFor', { team: teamName(m.d, m.onBehalfOf!) });
}

function SelectAction({ p }: { p: Extract<PendingItem, { type: 'select' }> }) {
  const t = useT();
  const m = useRoomModel();
  const isBan = p.kind === 'ban';
  if (!m.actorTeam) {
    if (m.myTeam !== p.team || !m.view.tentative) return null;
    return <span className="text-sm text-fg">{t('room.captainConsidering', { killer: killerName(m.d, m.view.tentative) })}</span>;
  }
  const guide = isBan ? t('room.selectGuide.ban') : t('room.selectGuide.pick', { set: (p.setIndex ?? 0) + 1 });
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="select-prompt">
      <span
        className={`inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-xs font-extrabold uppercase ${
          isBan ? 'bg-ban-strong text-white' : 'bg-pick text-black'
        }`}
      >
        <span aria-hidden>↓</span>
        {isBan ? t('room.selectConfirm.banBadge') : t('room.selectConfirm.pickBadge', { set: (p.setIndex ?? 0) + 1 })}
      </span>
      <span className="font-medium text-fg">{guide}</span>
    </div>
  );
}

/** Confirmation window shown when the acting captain (or staff) selects a killer in the pool. */
export function SelectConfirmDialog({
  open,
  p,
  selected,
  onCancel,
  onConfirmed,
}: {
  open: boolean;
  p: Extract<PendingItem, { type: 'select' }> | null;
  selected: string | null;
  onCancel: () => void;
  onConfirmed: () => void;
}) {
  const t = useT();
  const m = useRoomModel();
  const [busy, setBusy] = useState(false);

  const active = open && !!p && !!selected && !!m.actorTeam;
  useAnnounceCover(active);
  const isBan = p?.kind === 'ban';
  const set = (p?.setIndex ?? 0) + 1;
  const name = selected ? killerName(m.d, selected) : '';
  const map = selected ? mapNames(m.d, mapsOf(m.view.ruleset.killerMaps, selected)) : null;
  const title = isBan ? t('room.selectConfirm.banTitle') : t('room.selectConfirm.pickTitle', { set });
  const confirmLabel = isBan ? t('room.confirm.ban', { killer: name }) : t('room.confirm.pick', { killer: name, set });

  return (
    <Dialog
      open={active}
      onClose={onCancel}
      locked={busy}
      title={title}
      testId="select-confirm-dialog"
      className={`shadow-2xl backdrop:bg-black/75 ${isBan ? 'border-ban/70' : 'border-pick/70'}`}
      footer={
        <>
          <Button disabled={busy} onClick={onCancel}>
            {t('btn.cancel')}
          </Button>
          <Button
            size="lg"
            variant={isBan ? 'danger' : 'primary'}
            className={`max-sm:w-full ${!isBan ? '!bg-pick !text-black hover:!bg-pick/90' : ''}`}
            data-testid="confirm-select"
            busy={busy}
            onClick={async () => {
              if (!selected) return;
              setBusy(true);
              const r = await m.send({ type: 'act', action: { kind: 'select', killer: selected }, onBehalfOf: m.onBehalfOf });
              setBusy(false);
              if (r.ok) onConfirmed();
            }}
          >
            {isBan ? '✕ ' : '✓ '}
            {confirmLabel}
          </Button>
        </>
      }
    >
      {selected && (
        <div className="flex flex-col gap-3">
          {m.onBehalfOf && (
            <p className="rounded bg-warn/15 px-2.5 py-1.5 text-xs font-semibold text-warn" role="status">
              ⚠ {t_actingFor(m)}
            </p>
          )}
          <div
            className={`flex items-center gap-3.5 rounded-lg border p-3 ${
              isBan ? 'border-ban/40 bg-ban/10' : 'border-pick/40 bg-pick/10'
            }`}
          >
            <Portrait roster={m.roster} slug={selected} lang={m.d.lang} className="size-16 text-xl" />
            <div className="min-w-0 flex-1">
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-bold uppercase ${
                  isBan ? 'bg-ban-strong text-white' : 'bg-pick text-black'
                }`}
              >
                {isBan ? `✕ ${t('room.selectConfirm.banBadge')}` : `✓ ${t('room.selectConfirm.pickBadge', { set })}`}
              </span>
              <p className="mt-1 truncate text-lg font-bold text-fg">{name}</p>
              {map && <p className="truncate text-xs text-muted">{map}</p>}
            </div>
          </div>
          <p className="text-xs text-muted">{t('room.selectConfirm.note')}</p>
        </div>
      )}
    </Dialog>
  );
}

/** The coin toss result waits for both teams (the reveal card shows who gets what). */
function TossAction({ p }: { p: Extract<PendingItem, { type: 'confirmToss' }> }) {
  const t = useT();
  const m = useRoomModel();
  const [busy, setBusy] = useState(false);
  if (!m.actorTeam) return null;
  return (
    <>
      <span className="text-sm text-muted">{t('room.pending.confirmToss')}</span>
      <Button
        size="lg"
        variant="primary"
        className="ml-auto max-sm:w-full"
        data-testid="confirm-toss-bar"
        busy={busy}
        onClick={async () => {
          setBusy(true);
          await m.send({ type: 'confirmToss', key: p.key, onBehalfOf: m.onBehalfOf });
          setBusy(false);
        }}
      >
        {t('room.toss.confirm')}
      </Button>
    </>
  );
}

/** chooseFirst / chooseSide: pick one of the two teams, then confirm. */
function ChoiceAction({ p, inModal = false }: { p: Extract<PendingItem, { type: 'chooseFirst' | 'chooseSide' }>; inModal?: boolean }) {
  const t = useT();
  const m = useRoomModel();
  const [choice, setChoice] = useState<TeamSlot | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setChoice(null), [m.pKey]);
  const isFirst = p.type === 'chooseFirst';
  const what = describePending(m.d, p).action;
  if (!m.actorTeam) return null;
  const optLabel = (s: TeamSlot) =>
    isFirst ? t('room.choice.first', { team: teamName(m.d, s) }) : t('room.choice.side', { team: teamName(m.d, s) });
  return (
    <div className={`flex w-full flex-col ${inModal ? 'gap-3' : 'gap-2'}`} data-testid="action-choice">
      <p className={inModal ? 'text-base font-bold text-fg' : 'text-sm font-semibold'}>{what}</p>
      <div className="flex flex-col gap-2.5">
        <div role="radiogroup" aria-label={what} onKeyDown={onRadioKeys} className="grid grid-cols-2 gap-2.5">
          {(['team1', 'team2'] as const).map((s) => {
            const on = choice === s;
            const tone =
              s === 'team1'
                ? on
                  ? 'border-team1 bg-team1/25 ring-2 ring-team1'
                  : 'border-team1/45 bg-team1/8 hover:bg-team1/16'
                : on
                  ? 'border-team2 bg-team2/25 ring-2 ring-team2'
                  : 'border-team2/45 bg-team2/8 hover:bg-team2/16';
            return (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setChoice(s)}
                className={`relative flex min-w-0 flex-col items-center gap-1.5 rounded-xl border-2 px-2 text-center transition ${inModal ? 'py-5' : 'py-3'} ${tone} ${
                  choice && !on ? 'opacity-55' : ''
                }`}
              >
                {on && (
                  <span aria-hidden className="absolute top-1.5 right-2 text-sm font-black text-fg">
                    ✓
                  </span>
                )}
                <TeamBadge slot={s} className="!size-9 !text-lg" />
                <span className={`max-w-full truncate text-base font-bold ${s === 'team1' ? 'text-team1' : 'text-team2'}`}>{m.teamNames[s === 'team1' ? 0 : 1]}</span>
                <span className="text-xs text-muted">{t(isFirst ? 'room.choice.firstShort' : 'room.choice.sideShort')}</span>
              </button>
            );
          })}
        </div>
        <Button
          size="lg"
          variant="primary"
          className="mt-1 w-full"
          data-testid="confirm-choice"
          disabled={!choice}
          busy={busy}
          onClick={async () => {
            if (!choice) return;
            setBusy(true);
            await m.send({
              type: 'act',
              action: isFirst ? { kind: 'chooseFirst', team: choice } : { kind: 'chooseSide', team: choice },
              onBehalfOf: m.onBehalfOf,
            });
            setBusy(false);
          }}
        >
          {choice ? t('room.confirm.choice', { what: optLabel(choice) }) : t('room.choice.pick')}
        </Button>
      </div>
    </div>
  );
}

/** Private request of one of two rights. Shows who has submitted, never what. */
function RightsAction({ p, inModal = false }: { p: Extract<PendingItem, { type: 'rights' }>; inModal?: boolean }) {
  const t = useT();
  const m = useRoomModel();
  const [choice, setChoice] = useState<0 | 1 | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setChoice(null), [m.pKey]);
  const block = rightsBlock(m.view.ruleset, p.blockId);
  if (!block) return null;
  const rights = block.rights.map((r) => describeRight(m.d, r));
  const mine = m.view.draft?.mySubmission ?? null;
  return (
    <div className={`flex w-full flex-col ${inModal ? 'gap-3' : 'gap-2'}`} data-testid="action-rights">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className={inModal ? 'text-base font-bold text-fg' : 'text-sm font-semibold'}>
          {p.round === 2 ? sideText(m.d, 'room.rights.round2') : t('room.rights.title')}
        </span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {(['team1', 'team2'] as const).map((s) => (
            <span key={s} className="inline-flex items-center gap-1">
              <TeamName slot={s} names={m.teamNames} />
              <span className={p.submitted[s] ? 'text-pick' : 'text-muted'}>
                {p.submitted[s] ? `✓ ${t('room.rights.submitted')}` : `… ${t('room.rights.notYet')}`}
              </span>
            </span>
          ))}
        </div>
      </div>
      {m.myTeam && mine !== null && !m.onBehalfOf && (
        <p className="text-sm">
          {sideText(m.d, 'room.rights.yourRequest')} <strong>{rights[mine]}</strong> — {sideText(m.d, 'room.rights.hiddenUntil')}
        </p>
      )}
      {m.actorTeam ? (
        <>
          <div role="radiogroup" aria-label={t('room.rights.title')} onKeyDown={onRadioKeys} className={inModal ? 'flex flex-col gap-2.5' : 'flex flex-wrap gap-2'}>
            {rights.map((r, i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={choice === i}
                onClick={() => setChoice(i as 0 | 1)}
                className={`flex items-center gap-3 rounded-xl border-2 px-4 text-left text-base font-semibold transition ${
                  inModal ? 'w-full py-4' : 'min-w-[12rem] flex-1 py-2.5'
                } ${
                  choice === i
                    ? 'border-accent bg-accent/20 ring-2 ring-accent'
                    : `border-border-strong bg-surface-2 hover:bg-surface-3 ${choice !== null ? 'opacity-55' : ''}`
                }`}
              >
                <span aria-hidden className="text-lg text-warn">★</span>
                <span className="min-w-0 flex-1">{r}</span>
                {choice === i && (
                  <span aria-hidden className="font-black">
                    ✓
                  </span>
                )}
              </button>
            ))}
          </div>
          <p className="flex items-start gap-1.5 text-xs text-muted">
            <IconLock className="mt-0.5 size-3.5 shrink-0" />
            {sideText(m.d, 'room.rights.help')}
          </p>
          <Button
            size="lg"
            variant="primary"
            className={inModal ? 'w-full' : 'max-sm:w-full'}
            data-testid="submit-right"
            disabled={choice === null}
            busy={busy}
            onClick={async () => {
              if (choice === null) return;
              setBusy(true);
              await m.send({ type: 'submitRight', blockId: p.blockId, round: p.round, choice, onBehalfOf: m.onBehalfOf });
              setBusy(false);
            }}
          >
            {t('room.rights.submit')}
          </Button>
        </>
      ) : (
        mine === null && (
          <p className="text-sm text-muted">
            {m.myTeam && !m.isCaptain && !p.submitted[m.myTeam] ? t('room.rights.captainDeciding') : sideText(m.d, 'room.rights.waiting')}
          </p>
        )
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------- undo

/** The latest entry a team (or staff) made, i.e. what an undo would remove. */
export function lastUndoable(h: readonly DraftHistoryEntry[]): DraftHistoryEntry | null {
  for (let i = h.length - 1; i >= 0; i--) if (isAction(h[i]!)) return h[i]!;
  return null;
}

function canShowUndo(m: ReturnType<typeof useRoomModel>): DraftHistoryEntry | null {
  const { view } = m;
  if (view.status !== 'drafting' && view.status !== 'complete') return null;
  const last = view.draft ? lastUndoable(view.draft.history) : null;
  if (!last) return null;
  const captain = m.isCaptain && !!m.myTeam;
  if (!m.isStaff && !captain) return null;
  if (!m.isStaff && view.undoRequest) return null;
  return last;
}

function UndoButton({ last }: { last: DraftHistoryEntry }) {
  const t = useT();
  const m = useRoomModel();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        ↶ {m.isStaff ? t('room.undo.staff') : t('room.undo.request')}
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={m.isStaff ? t('room.undo.staff') : t('room.undo.request')}
        body={
          <>
            <p>{t('room.undo.what')}</p>
            <p className="rounded bg-surface-2 px-2 py-1 font-medium">{describeDraftEntry(m.d, last)}</p>
            <p className="text-muted">{m.isStaff ? t('room.undo.staffNote') : sideText(m.d, 'room.undo.requestNote')}</p>
          </>
        }
        confirmLabel={m.isStaff ? t('room.undo.staff') : t('room.undo.request')}
        onConfirm={() => m.send(m.isStaff ? { type: 'undo' } : { type: 'requestUndo' })}
      />
    </>
  );
}

/** Banner while an undo request is pending: approve/decline for the opponent, cancel for the requester. */
export function UndoBanner() {
  const t = useT();
  const m = useRoomModel();
  const [busy, setBusy] = useState(false);
  const u = m.view.undoRequest;
  if (!u) return null;
  const last = m.view.draft ? lastUndoable(m.view.draft.history) : null;
  const what = last ? describeDraftEntry(m.d, last) : '—';
  const opponentCaptain = m.isCaptain && m.myTeam === otherTeam(u.team);
  const requester = m.isCaptain && m.myTeam === u.team;
  const run = async (cmd: Parameters<typeof m.send>[0]) => {
    setBusy(true);
    await m.send(cmd);
    setBusy(false);
  };
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-warn/60 bg-warn/10 px-3 py-2 text-sm">
      <span className="min-w-0 flex-1">
        <span aria-hidden>↶ </span>
        {t('room.undo.requested', { team: teamName(m.d, u.team) })} <strong>{what}</strong>
      </span>
      {opponentCaptain && (
        <>
          <Button size="sm" variant="primary" busy={busy} onClick={() => run({ type: 'respondUndo', accept: true })}>
            {t('room.undo.approve')}
          </Button>
          <Button size="sm" busy={busy} onClick={() => run({ type: 'respondUndo', accept: false })}>
            {t('room.undo.decline')}
          </Button>
        </>
      )}
      {requester && (
        <>
          <span className="text-xs text-muted">{sideText(m.d, 'room.undo.waitingOpponent')}</span>
          <Button size="sm" busy={busy} onClick={() => run({ type: 'cancelUndo' })}>
            {t('room.undo.cancel')}
          </Button>
        </>
      )}
      {m.isStaff && (
        <Button size="sm" variant="secondary" busy={busy} onClick={() => run({ type: 'undo' })}>
          {t('room.undo.staff')}
        </Button>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------- abandon

function canShowAbandon(m: ReturnType<typeof useRoomModel>): boolean {
  const { view } = m;
  if (view.status !== 'drafting' && view.status !== 'complete') return false;
  return view.config.mode === 'selfService' && m.isCaptain && !!m.myTeam && !view.abandonRequest;
}

/** A captain of a self-service room asks to abandon (staff abandon from the staff controls). */
function AbandonButton() {
  const t = useT();
  const m = useRoomModel();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        ✕ {t('room.abandon.request')}
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        danger
        title={t('room.abandon.requestTitle')}
        body={
          <>
            <p>{sideText(m.d, 'room.abandon.requestBody')}</p>
            <p className="text-muted">{sideText(m.d, 'room.abandon.requestNote')}</p>
          </>
        }
        confirmLabel={t('room.abandon.request')}
        onConfirm={() => m.send({ type: 'requestAbandon' })}
      />
    </>
  );
}

/** Banner while a request to abandon is pending: agree/keep drafting for the opponent, cancel for the requester. */
export function AbandonBanner() {
  const t = useT();
  const m = useRoomModel();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const r = m.view.abandonRequest;
  if (!r || (m.view.status !== 'drafting' && m.view.status !== 'complete')) return null;
  const opponentCaptain = m.isCaptain && m.myTeam === otherTeam(r.team);
  const requester = m.isCaptain && m.myTeam === r.team;
  const run = async (cmd: Parameters<typeof m.send>[0]) => {
    setBusy(true);
    await m.send(cmd);
    setBusy(false);
  };
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-ban/60 bg-ban/10 px-3 py-2 text-sm">
      <span className="min-w-0 flex-1">
        <span aria-hidden>✕ </span>
        {t('room.abandon.requested', { team: teamName(m.d, r.team) })}
      </span>
      {opponentCaptain && (
        <>
          <Button size="sm" variant="danger" busy={busy} onClick={() => setConfirm(true)}>
            {t('room.abandon.agree')}
          </Button>
          <Button size="sm" busy={busy} onClick={() => run({ type: 'respondAbandon', accept: false })}>
            {t('room.abandon.decline')}
          </Button>
          <ConfirmDialog
            open={confirm}
            onClose={() => setConfirm(false)}
            danger
            title={t('room.abandon.agreeTitle')}
            body={<p>{t('room.abandon.agreeBody')}</p>}
            confirmLabel={t('room.abandon.agree')}
            onConfirm={() => m.send({ type: 'respondAbandon', accept: true })}
          />
        </>
      )}
      {requester && (
        <>
          <span className="text-xs text-muted">{sideText(m.d, 'room.abandon.waitingOpponent')}</span>
          <Button size="sm" busy={busy} onClick={() => run({ type: 'cancelAbandon' })}>
            {t('room.abandon.cancel')}
          </Button>
        </>
      )}
    </div>
  );
}

/** Abandoned: no result, when the room closes, and a way to start over with the same rules. */
function AbandonedPanel() {
  const t = useT();
  const m = useRoomModel();
  const navigate = useNavigate();
  const { view } = m;
  const from: FromRoomState = { fromRoom: { config: view.config, ruleset: view.ruleset } };
  return (
    <div className="flex w-full flex-wrap items-center gap-2" data-testid="abandoned">
      <span className="font-semibold text-ban">✕ {t('room.abandon.done')}</span>
      <span className="text-sm text-muted">{t('room.abandon.closes', { time: fmtDateTime(m.d.lang, view.expiresAt) })}</span>
      <Button size="sm" className="ml-auto max-sm:w-full" onClick={() => navigate('/new', { state: from })}>
        {t('room.abandon.newRoom')}
      </Button>
    </div>
  );
}

// ----------------------------------------------------------------------------- finalize

export function FinalizePanel() {
  const t = useT();
  const m = useRoomModel();
  const { view } = m;
  const fin = view.finalize;
  const mayConfirm =
    view.status === 'complete' &&
    (fin.requires === 'staff' ? m.isStaff && !fin.confirmed.staff : m.isCaptain && !!m.myTeam && !fin.confirmed[m.myTeam]);
  // Opens by itself whenever this viewer becomes able to confirm (draft completed, or completed
  // again after an undo); staff overrides while complete do not reopen it.
  const [open, setOpen] = useState(mayConfirm);
  useEffect(() => {
    if (mayConfirm) setOpen(true);
  }, [mayConfirm]);
  if (view.status === 'finalized') {
    const url = view.resultId ? `${location.origin}/result/${view.resultId}` : null;
    return (
      <div className="flex w-full flex-wrap items-center gap-2">
        <span className="font-semibold text-pick">✓ {t('room.finalize.done')}</span>
        {m.onViewResult ? (
          <>
            <Button variant="primary" onClick={m.onViewResult}>
              {t('tutorial.viewResult')}
            </Button>
            {view.draft && (
              <ShareImageButton
                size="md"
                input={{
                  d: { ...m.d, includeNames: false },
                  title: view.config.title,
                  completedAt: view.completedAt ?? view.serverNow,
                  sets: view.draft.sets,
                  history: view.history,
                  url: `${location.origin}/tutorial`,
                }}
              />
            )}
          </>
        ) : url ? (
          <>
            <a href={url} target="_blank" rel="noreferrer" className={buttonClass('primary', 'md')} data-testid="open-result">
              {t('room.finalize.open')}
              <IconExternal className="size-3.5" />
            </a>
            <CopyButton text={url} label={t('room.finalize.copyLink')} size="md" />
            {view.draft && (
              <ShareImageButton
                size="md"
                input={{
                  d: { ...m.d, includeNames: false },
                  title: view.config.title,
                  completedAt: view.completedAt ?? view.serverNow,
                  sets: view.draft.sets,
                  history: view.history,
                  url,
                }}
              />
            )}
          </>
        ) : (
          <span className="text-sm text-muted">{t('room.finalize.saving')}</span>
        )}
      </div>
    );
  }
  const f = view.finalize;
  const canConfirm =
    f.requires === 'staff' ? m.isStaff && !f.confirmed.staff : m.isCaptain && !!m.myTeam && !f.confirmed[m.myTeam];
  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      {canConfirm && <span className="animate-pulse rounded bg-accent px-1.5 py-0.5 text-xs font-bold text-white">{t('room.yourTurn')}</span>}
      {f.requires === 'staff' ? (
        <span className="text-sm text-muted">{t('room.finalize.staffMust')}</span>
      ) : (
        <FinalizeStatus />
      )}
      {canConfirm && (
        <Button size="lg" variant="primary" className="ml-auto max-sm:w-full" onClick={() => setOpen(true)} data-testid="finalize-open">
          {t('room.finalize.button')}
        </Button>
      )}
      <FinalizeConfirmDialog open={canConfirm && open} onClose={() => setOpen(false)} />
    </div>
  );
}

/** Per-team confirmation state when both captains must confirm. */
function FinalizeStatus() {
  const t = useT();
  const m = useRoomModel();
  const f = m.view.finalize;
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="text-muted">{sideText(m.d, 'room.finalize.captainsMust')}</span>
      {(['team1', 'team2'] as const).map((s) => (
        <span key={s} className="inline-flex items-center gap-1">
          <TeamName slot={s} names={m.teamNames} />
          <span className={f.confirmed[s] ? 'text-pick' : 'text-muted'}>
            {f.confirmed[s] ? `✓ ${t('room.finalize.confirmed')}` : `… ${t('room.finalize.notYet')}`}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * Final-result confirmation window, opened automatically when the draft completes (like the
 * pick/ban confirmation): the decided sets, the permanence warning and one button to confirm.
 * "View board" closes it; the action bar keeps a button to reopen it.
 */
function FinalizeConfirmDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const m = useRoomModel();
  const { view } = m;
  const f = view.finalize;
  const [busy, setBusy] = useState(false);
  // No card over this window: it shows the latest action and the sets just filled itself.
  useAnnounceCover(open);
  const recentSets = useRecentChange()?.sets;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      locked={busy}
      wide
      title={t('room.finalize.title')}
      testId="finalize-confirm-dialog"
      className="!max-w-3xl border-accent/70 shadow-2xl backdrop:bg-black/75"
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            {t('room.actionModal.peek')}
          </Button>
          <Button
            size="lg"
            variant="primary"
            className="max-sm:w-full"
            data-testid="confirm-finalize"
            busy={busy}
            onClick={async () => {
              setBusy(true);
              const r = await m.send({ type: 'confirmFinalize' });
              setBusy(false);
              if (r.ok) onClose();
            }}
          >
            ✓ {t('room.finalize.button')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm">{t('room.finalize.body')}</p>
          <LastAction testId="finalize-last-action" />
        </div>
        <SetsRow
          sets={view.draft?.sets ?? null}
          d={m.d}
          roster={m.roster}
          setCount={view.ruleset.setCount}
          sides={view.ruleset.sides}
          recent={recentSets}
          large
        />
        {f.requires === 'captains' && (
          <div className="rounded border border-border bg-surface-2/50 px-2.5 py-1.5">
            <FinalizeStatus />
          </div>
        )}
        <p className="rounded bg-warn/15 px-2.5 py-1.5 text-sm font-semibold text-warn">⚠ {t('room.finalize.permanent')}</p>
        {f.requires === 'captains' && <p className="text-xs text-muted">{sideText(m.d, 'room.finalize.bothNote')}</p>}
      </div>
    </Dialog>
  );
}
