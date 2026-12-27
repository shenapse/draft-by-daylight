// The announcement card: who did what, right below the turn bar, over whatever is on screen. It never
// takes focus and goes by itself; a click, a tap or Esc closes it. Assistive tech gets the same as
// sentences from a live region that is always there.
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { TeamSlot } from '@pb/core';
import { useT } from '../i18n';
import type { Announcement } from './announce';
import type { TurnNotice } from './announceQueue';
import { useAnnouncement } from './AnnounceProvider';
import { useRoomModel } from './context';
import { TOP_BAR_ID } from './TopBar';
import { Portrait, TeamBadge, TeamName } from './ui';

export function ActionAnnouncer() {
  const { card } = useAnnouncement();
  const spoken = useRef<{ id: number; text: string }[]>([]);
  // The last few stay in the region: taking one out as the next comes in would cut it short.
  if (card?.a && spoken.current.at(-1)?.id !== card.id) spoken.current = [...spoken.current.slice(-2), { id: card.id, text: card.a.speech }];
  return (
    <>
      <div aria-live="polite" className="sr-only" data-testid="announce-live">
        {spoken.current.map((x) => (
          <p key={x.id}>{x.text}</p>
        ))}
        {card?.turn && <p>{card.turn.text}</p>}
      </div>
      {card && <Card />}
    </>
  );
}

function Card() {
  const { card, dismiss, hold } = useAnnouncement();
  const layer = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const id = card?.id;

  // In the top layer, above an open modal dialog too. Without popover support it is a plain fixed box.
  useLayoutEffect(() => {
    const el = layer.current;
    if (!el?.showPopover) return;
    el.showPopover();
    // A dialog opened later goes on top: show again, above it.
    const observer = new MutationObserver((changes) => {
      if (!changes.some((c) => c.target instanceof HTMLDialogElement && c.target.open)) return;
      if (box.current) box.current.style.animation = 'none';
      el.hidePopover();
      el.showPopover();
    });
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    return () => observer.disconnect();
  }, []);

  // Right below the turn bar, wherever that is now: over the timeline, not over the clock.
  useLayoutEffect(() => {
    const place = () => {
      const bar = document.getElementById(TOP_BAR_ID)?.getBoundingClientRect();
      layer.current?.style.setProperty('--pb-announce-top', `${Math.round((bar?.bottom ?? 0) + 6)}px`);
    };
    place();
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  }, [id]);

  useEffect(() => {
    // Esc belongs to an open dialog first.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) dismiss();
    };
    // By position: while a modal dialog is open, the card shows above it but clicks go through.
    const onClick = (e: MouseEvent) => {
      // A toast lying over the card keeps its own click.
      if ((e.target as Element).closest?.('[data-toasts]')) return;
      const r = box.current?.getBoundingClientRect();
      if (!r || !e.detail || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      e.preventDefault();
      e.stopPropagation();
      dismiss();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('click', onClick, true);
    };
  }, [dismiss]);

  if (!card) return null;
  const { a, turn } = card;
  const team = a ? a.team : turn!.team;
  const edge = team === 'team1' ? 'border-l-team1' : team === 'team2' ? 'border-l-team2' : a?.tone === 'warn' ? 'border-l-warn' : 'border-l-border-strong';
  return (
    <div
      ref={layer}
      popover="manual"
      aria-hidden
      className="pointer-events-none fixed inset-x-0 bottom-auto z-[45] m-0 flex h-auto w-full max-w-none justify-center overflow-visible border-0 bg-transparent px-3 py-0 text-fg"
      style={{ top: 'max(calc(var(--pb-top-offset, 0px) + var(--pb-conn-height, 0px) + env(safe-area-inset-top, 0px) + 0.5rem), var(--pb-announce-top, 0px))' }}
    >
      <div
        key={card.id}
        ref={box}
        data-testid="action-announcement"
        data-tone={a?.tone ?? 'turn'}
        data-compact={a?.compact || undefined}
        // Only a pointer that moves: a card appearing under a resting one still goes by itself.
        onPointerMove={(e) => e.pointerType === 'mouse' && (e.movementX || e.movementY) && hold(true)}
        onPointerLeave={() => hold(false)}
        className={`pointer-events-auto flex max-w-[min(28rem,100%)] cursor-pointer flex-col overflow-hidden rounded-xl border border-l-4 border-border-strong bg-surface/97 text-sm shadow-[0_16px_40px_rgb(0_0_0/0.7)] backdrop-blur-sm ${edge} ${
          a && !a.compact && !a.notice ? 'w-full' : ''
        }`}
        style={{ animation: 'pb-pop-in .2s ease-out' }}
      >
        {a && (a.notice ? <NoticeBody a={a} /> : <Body a={a} />)}
        {turn && <TurnRow turn={turn} joined={!!a} />}
      </div>
    </div>
  );
}

const TAG_TONE: Record<Announcement['tone'], string> = {
  ban: 'bg-ban-strong text-white',
  pick: 'bg-pick text-black',
  neutral: 'bg-surface-4 text-fg',
  warn: 'bg-warn text-black',
};

function Body({ a }: { a: Announcement }) {
  const t = useT();
  const m = useRoomModel();
  const named = !!(a.killer || a.map) && a.mark !== '✎';
  const more = [...a.subs];
  if (a.more) more.push(t('room.announce.more', { n: a.more }));
  if (a.skipped) more.push(t('room.announce.skipped', { n: a.skipped }));
  return (
    <div className={`flex min-w-0 items-center gap-3 px-3 ${a.compact ? 'py-1.5' : 'py-2.5'}`}>
      <Picture a={a} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {a.team && <TeamName slot={a.team} names={m.teamNames} />}
          <span className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-xs leading-tight font-extrabold uppercase ${TAG_TONE[a.tone]}`}>
            {a.mark} {a.tag}
          </span>
        </div>
        {a.text && <p className={named ? `truncate font-bold ${a.compact ? 'text-sm' : 'text-base'}` : 'mt-0.5 leading-snug wrap-anywhere'}>{a.text}</p>}
        {a.rights?.map((r) => (
          <p key={r.team} className="mt-1 flex items-start gap-1.5 leading-snug">
            <TeamBadge slot={r.team} className="mt-0.5" />
            <span className="min-w-0 wrap-anywhere">
              <TeamInline slot={r.team} /> {r.text}
            </span>
          </p>
        ))}
        {a.detail && <p className="text-xs text-muted wrap-anywhere">{a.detail}</p>}
        {more.length > 0 && (
          <ul className="mt-1.5 space-y-0.5 border-t border-border pt-1.5 text-xs text-muted">
            {more.map((x, i) => (
              <li key={i} className="wrap-anywhere">
                {x}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function TeamInline({ slot }: { slot: TeamSlot }) {
  const { teamNames } = useRoomModel();
  return <strong className={slot === 'team1' ? 'text-team1' : 'text-team2'}>{teamNames[slot === 'team1' ? 0 : 1]}</strong>;
}

function Picture({ a }: { a: Announcement }) {
  const m = useRoomModel();
  const out = a.mark === '✕';
  const size = a.compact ? 'size-8' : 'size-11';
  const image = a.map ? m.roster.map(a.map)?.image : null;
  if (!a.killer && !image) return null;
  return (
    <span className="relative shrink-0">
      {a.killer ? (
        <Portrait roster={m.roster} slug={a.killer} lang={m.d.lang} className={`${size} ${out ? 'grayscale' : 'ring-2 ring-pick'}`} />
      ) : (
        <img src={image!} alt="" className={`rounded object-cover ${a.compact ? 'h-8 w-12' : 'h-11 w-[4.5rem]'} ${out ? 'grayscale' : 'ring-2 ring-pick'}`} />
      )}
      {out && <span className="absolute inset-0 flex items-center justify-center text-3xl leading-none font-black text-ban drop-shadow-[0_1px_2px_rgb(0_0_0)]">✕</span>}
    </span>
  );
}

function NoticeBody({ a }: { a: Announcement }) {
  return (
    <p className="flex items-center gap-2 px-3 py-2">
      <span>{a.mark}</span>
      {a.team && <TeamBadge slot={a.team} />}
      <span className="min-w-0 wrap-anywhere">{a.text}</span>
    </p>
  );
}

const TURN_TONE: Record<TurnNotice['tone'], string> = {
  ban: 'bg-ban-strong text-white',
  pick: 'bg-pick text-black',
  neutral: 'bg-accent text-white',
};

function TurnRow({ turn, joined }: { turn: TurnNotice; joined: boolean }) {
  return (
    <p
      className={`flex items-center gap-2 px-3 py-2 font-bold ${TURN_TONE[turn.tone]}`}
      style={joined ? { animation: 'pb-rise-in .25s ease-out' } : undefined}
      data-testid="announce-turn"
    >
      <span>▶</span>
      <span className="min-w-0 wrap-anywhere">{turn.text}</span>
    </p>
  );
}
