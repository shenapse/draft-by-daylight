// Coin toss card, shown while a toss result waits for both teams to confirm it. A two-faced coin in
// the team colors arcs up, spins and lands on the winner's face when a new toss arrives (a toss
// already waiting on load shows its result at once, as does reduced motion). Then what each team
// gets, and a confirmation per team: the draft continues once both have confirmed.
import { useLayoutEffect, useRef, useState } from 'react';
import { type PendingItem, type TeamSlot } from '@pb/core';
import { useT } from '../i18n';
import { useRoomModel } from './context';
import { sideText, teamName, tossOutcomes } from './describe';
import { Button, TeamName } from './ui';

type Waiting = Extract<PendingItem, { type: 'confirmToss' }>;

const FLIP_MS = 1300;
/** Whole turns before landing. */
const TURNS = 6;

export function TossReveal() {
  const m = useRoomModel();
  const p = m.view.draft?.pending ?? null;
  const toss = m.view.status === 'drafting' && p?.type === 'confirmToss' ? p : null;
  // Only a toss that arrives while the room is open flips; one found on load is shown landed.
  const seen = useRef<string | null | undefined>(undefined);
  const [flipping, setFlipping] = useState<string | null>(null);
  const key = toss?.key ?? null;
  // Before paint, so a new toss never shows landed for a frame before it flips.
  useLayoutEffect(() => {
    if (seen.current !== undefined && key !== null && key !== seen.current) setFlipping(key);
    seen.current = key;
  }, [key]);

  if (!toss) return null;
  return <TossCard key={toss.key} toss={toss} animate={flipping === toss.key} />;
}

function TossCard({ toss, animate }: { toss: Waiting; animate: boolean }) {
  const t = useT();
  const m = useRoomModel();
  const outcomes = tossOutcomes(m.d, toss, m.view.draft?.history ?? []);
  const end = `${(animate ? TURNS * 360 : 0) + (toss.winner === 'team2' ? 180 : 0)}deg`;
  const after = animate ? { animation: `pb-rise-in .3s ease-out ${FLIP_MS - 150}ms both` } : undefined;
  // Winner first.
  const order: TeamSlot[] = toss.winner === 'team1' ? ['team1', 'team2'] : ['team2', 'team1'];

  return (
    // Never in the way: the room stays readable around the card.
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-4">
      <section
        aria-labelledby="pb-toss-title"
        data-testid="toss-reveal"
        data-winner={toss.winner}
        data-key={toss.key}
        className="pointer-events-auto flex w-[min(28rem,100%)] flex-col items-center gap-1 rounded-xl border border-border-strong bg-surface/95 px-5 pt-5 pb-4 shadow-2xl"
        style={animate ? { animation: 'pb-pop-in .22s ease-out' } : undefined}
      >
        <span id="pb-toss-title" className="text-xs font-semibold tracking-wide text-muted uppercase">
          {t('room.toss.title')}
        </span>
        <div className={`relative ${animate ? 'mt-16' : 'mt-3'} mb-3 flex h-20 w-20 items-end justify-center`} style={{ perspective: '600px' }}>
          <span
            aria-hidden
            className="absolute -bottom-2 h-2.5 w-14 rounded-[50%] bg-black opacity-55"
            style={animate ? { animation: `pb-coin-shadow ${FLIP_MS}ms ease-in-out both` } : undefined}
          />
          <span
            aria-hidden
            className="relative size-20"
            style={{
              transformStyle: 'preserve-3d',
              ...(animate
                ? { ['--pb-coin-end' as string]: end, animation: `pb-coin-flip ${FLIP_MS}ms cubic-bezier(.25,.7,.35,1) both` }
                : { transform: `rotateY(${end})` }),
            }}
          >
            <CoinFace slot="team1" />
            <CoinFace slot="team2" back />
          </span>
        </div>
        <div className="pb-after-anim flex w-full flex-col items-center gap-3" style={after}>
          <div className="flex flex-col items-center gap-0.5" role="status" aria-live="polite">
            <span className="text-xs text-muted">{t('room.toss.wins')}</span>
            <TeamName slot={toss.winner} names={m.teamNames} className="text-lg" />
          </div>
          <ul className="flex w-full flex-col gap-1.5">
            {order.map((s) => (
              <OutcomeRow key={s} toss={toss} slot={s} outcome={outcomes[s]} />
            ))}
          </ul>
          <p className="text-center text-xs text-muted">{sideText(m.d, 'room.toss.note')}</p>
        </div>
      </section>
    </div>
  );
}

/** One team: what it gets, and its confirmation (a button for whoever may confirm for it). */
function OutcomeRow({ toss, slot, outcome }: { toss: Waiting; slot: TeamSlot; outcome: string }) {
  const t = useT();
  const m = useRoomModel();
  const [busy, setBusy] = useState(false);
  const done = toss.confirmed[slot];
  const own = m.isCaptain && m.myTeam === slot;
  // Captains cannot act while staff have paused the draft; staff can.
  const canConfirm = !done && ((own && !m.view.paused) || m.isStaff);
  return (
    <li
      className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border-l-4 bg-surface-2 px-3 py-2 ${slot === 'team1' ? 'border-team1' : 'border-team2'}`}
      data-testid={`toss-outcome-${slot}`}
      data-confirmed={done}
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <TeamName slot={slot} names={m.teamNames} />
        <span className="text-sm">{outcome}</span>
      </div>
      {done ? (
        <span className="text-sm font-semibold text-pick">✓ {t('room.toss.confirmed')}</span>
      ) : canConfirm ? (
        <Button
          variant={own ? 'primary' : 'secondary'}
          data-testid={`confirm-toss-${slot}`}
          busy={busy}
          onClick={async () => {
            setBusy(true);
            await m.send({ type: 'confirmToss', key: toss.key, onBehalfOf: m.isStaff ? slot : undefined });
            setBusy(false);
          }}
        >
          {own ? t('room.toss.confirm') : t('room.toss.confirmFor', { team: teamName(m.d, slot) })}
        </Button>
      ) : (
        <span className="text-sm text-muted">… {t('room.toss.notYet')}</span>
      )}
    </li>
  );
}

/** A plain face in the team's color: the color alone says whose side it is. */
function CoinFace({ slot, back }: { slot: TeamSlot; back?: boolean }) {
  return (
    <span
      className={`absolute inset-0 rounded-full border-4 shadow-[inset_0_-6px_12px_rgb(0_0_0/0.35),inset_0_4px_8px_rgb(255_255_255/0.35)] ${
        slot === 'team1' ? 'border-[#9ccdff] bg-team1' : 'border-[#ffc49c] bg-team2'
      }`}
      style={{ backfaceVisibility: 'hidden', transform: back ? 'rotateY(180deg)' : undefined }}
    >
      <span className="absolute inset-3 rounded-full border-2 border-black/15" />
    </span>
  );
}
