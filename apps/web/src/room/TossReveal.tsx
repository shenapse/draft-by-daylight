// Brief coin toss reveal when a new toss result arrives (never for tosses already in the history on
// load). A two-faced coin in the team colors arcs up, spins and lands on the winner's face; the
// winner's name and what they won appear once it lands. Reduced motion shows the result at once.
import { useEffect, useRef, useState } from 'react';
import type { DraftHistoryEntry, TeamSlot } from '@pb/core';
import { useT } from '../i18n';
import { useRoomModel } from './context';
import { describeDraftEntry } from './describe';
import { TeamName } from './ui';

type Toss = Extract<DraftHistoryEntry, { type: 'toss' }>;

const FLIP_MS = 1300;
const SHOW_MS = 3600;
/** Whole turns before landing. */
const TURNS = 6;

/** Up to three characters of a team name for the coin face. */
const faceLabel = (name: string) => [...name.replace(/^the\s+/i, '').trim()].slice(0, 3).join('').toUpperCase() || '?';

export function TossReveal() {
  const t = useT();
  const m = useRoomModel();
  const history = m.view.draft?.history ?? [];
  const tosses = history.filter((e): e is Toss => e.type === 'toss');
  const seen = useRef<number | null>(null);
  const [shown, setShown] = useState<{ toss: Toss; n: number } | null>(null);

  useEffect(() => {
    if (seen.current === null) {
      seen.current = tosses.length;
      return;
    }
    if (tosses.length > seen.current) {
      seen.current = tosses.length;
      setShown({ toss: tosses[tosses.length - 1]!, n: tosses.length });
      return;
    }
    // An undo or restart can remove tosses: count from there.
    seen.current = tosses.length;
  }, [tosses.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => setShown(null), SHOW_MS);
    return () => clearTimeout(id);
  }, [shown]);

  if (!shown) return null;
  const { toss } = shown;
  const end = `${TURNS * 360 + (toss.winner === 'team2' ? 180 : 0)}deg`;

  return (
    <div
      key={shown.n}
      role="status"
      aria-live="polite"
      data-testid="toss-reveal"
      data-winner={toss.winner}
      // Never in the way: the room stays usable underneath while the coin lands.
      className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center"
      style={{ animation: `pb-fade-out .3s ease-in ${SHOW_MS - 300}ms forwards` }}
    >
      <div
        className="flex w-[min(22rem,calc(100vw-2rem))] flex-col items-center gap-1 rounded-xl border border-border-strong bg-surface/95 px-6 pt-5 pb-4 shadow-2xl"
        style={{ animation: 'pb-pop-in .22s ease-out' }}
      >
        <span className="text-xs font-semibold tracking-wide text-muted uppercase">{t('room.toss.title')}</span>
        <div className="relative mt-14 mb-4 flex h-24 w-24 items-end justify-center" style={{ perspective: '600px' }}>
          <span
            aria-hidden
            className="absolute -bottom-2 h-2.5 w-16 rounded-[50%] bg-black"
            style={{ animation: `pb-coin-shadow ${FLIP_MS}ms ease-in-out both` }}
          />
          <span
            aria-hidden
            className="relative size-24"
            style={{
              transformStyle: 'preserve-3d',
              ['--pb-coin-end' as string]: end,
              animation: `pb-coin-flip ${FLIP_MS}ms cubic-bezier(.25,.7,.35,1) both`,
            }}
          >
            <CoinFace slot="team1" label={faceLabel(m.teamNames[0])} />
            <CoinFace slot="team2" label={faceLabel(m.teamNames[1])} back />
          </span>
        </div>
        <div
          className="pb-after-anim flex flex-col items-center gap-1 text-center"
          style={{ animation: `pb-rise-in .3s ease-out ${FLIP_MS - 150}ms both` }}
        >
          <span className="text-xs text-muted">{t('room.toss.wins')}</span>
          <TeamName slot={toss.winner} names={m.teamNames} className="text-lg" />
          <span className="max-w-xs text-sm text-muted">{describeDraftEntry(m.d, toss)}</span>
        </div>
      </div>
    </div>
  );
}

function CoinFace({ slot, label, back }: { slot: TeamSlot; label: string; back?: boolean }) {
  return (
    <span
      className={`absolute inset-0 flex items-center justify-center rounded-full border-4 text-xl font-black tracking-tight text-black shadow-[inset_0_-6px_12px_rgb(0_0_0/0.35),inset_0_4px_8px_rgb(255_255_255/0.35)] ${
        slot === 'team1' ? 'border-[#9ccdff] bg-team1' : 'border-[#ffc49c] bg-team2'
      }`}
      style={{ backfaceVisibility: 'hidden', transform: back ? 'rotateY(180deg)' : undefined }}
    >
      <span className="flex flex-col items-center leading-none">
        <span className="text-[10px] font-bold opacity-70">{slot === 'team1' ? '1' : '2'}</span>
        {label}
      </span>
    </span>
  );
}
