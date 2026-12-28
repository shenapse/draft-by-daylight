// The controls of the sound alerts: the header toggle, the card in the lobby that always shows whether
// they are on, the window that asks a team's members once they have a seat, the slim bar that offers them
// during the draft, and the same bar while the browser holds audio back.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type RefObject } from 'react';
import { IconMuted, IconSound } from '../components/ui';
import { useT } from '../i18n';
import { useAnnounceCover } from './AnnounceProvider';
import { useRoomModel } from './context';
import { soundsLater, soundsOff, soundsOn, soundsOnWithPreview, soundState, useSoundsOffered, useSoundState } from './sounds';
import { useToast } from './toast';
import { Button } from './ui';

const TOGGLE_ID = 'sound-toggle';
const CARD_SWITCH_ID = 'sound-card-switch';

/** Applies a choice and reports what really happened: switched on, released, or no sound possible. */
function useChooseSounds(): (on: boolean) => void {
  const t = useT();
  const toast = useToast();
  return (on) => {
    if (!on) return soundsOff();
    const wasOn = soundsOn();
    void soundsOnWithPreview().then((result) => {
      if (result === 'played') toast.push('success', t(wasOn ? 'room.sound.released' : 'room.sound.turnedOn'));
      else if (result === 'failed') toast.push('error', t('room.sound.failed'));
    });
  };
}

/**
 * For the buttons of a bar, which goes away once answered. Without a pointer (detail 0: keyboard or
 * assistive technology) the focus moves on to the header toggle, where the choice can be changed.
 */
function useAnswer(): (on: boolean) => (e: MouseEvent) => void {
  const choose = useChooseSounds();
  return (on) => (e) => {
    choose(on);
    if (e.detail === 0) document.getElementById(TOGGLE_ID)?.focus();
  };
}

const HELP = {
  unset: 'room.sound.unsetHelp',
  off: 'room.sound.offHelp',
  on: 'room.sound.onHelp',
  blocked: 'room.sound.blockedHelp',
} as const;

/** Sound alerts on or off (this browser). A mark shows what needs attention: not answered yet, or held back. */
export function SoundToggle() {
  const t = useT();
  const state = useSoundState();
  const offered = useSoundsOffered();
  const choose = useChooseSounds();
  const helpId = useId();
  const on = state === 'on' || state === 'blocked';
  // Pressing the button while the browser holds audio back unlocks it, before the click arrives: that
  // click is not meant to switch off. Only one such try, so that it can always be switched off.
  const pressedBlocked = useRef(false);
  const tried = useRef(false);
  useEffect(() => {
    if (state !== 'blocked') tried.current = false;
  }, [state]);
  const forget = () => {
    pressedBlocked.current = false;
  };
  // A press that ends elsewhere brings no click.
  useEffect(() => {
    const onUp = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(`#${TOGGLE_ID}`)) forget();
    };
    window.addEventListener('pointerup', onUp);
    return () => window.removeEventListener('pointerup', onUp);
  }, []);
  const onPress = () => {
    pressedBlocked.current = soundState() === 'blocked';
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    // Enter held down, maybe since the button of a bar that passed the focus on: not a new press.
    if (e.repeat) e.preventDefault();
    else onPress();
  };
  const onClick = () => {
    // Assistive technology may send the click alone, so the state now counts as well.
    const unlock = on && !tried.current && (pressedBlocked.current || soundState() === 'blocked');
    forget();
    const next = !on || unlock;
    tried.current = next;
    choose(next);
  };
  return (
    <>
      <Button
        id={TOGGLE_ID}
        size="sm"
        variant="ghost"
        aria-label={t('room.sound.label')}
        aria-pressed={on}
        aria-describedby={helpId}
        title={t(HELP[state])}
        onPointerDown={onPress}
        onPointerCancel={forget}
        onKeyDown={onKeyDown}
        onBlur={forget}
        onClick={onClick}
        data-testid="sound-toggle"
        data-state={state}
      >
        {/* Phones: the word in small print under the icon takes no width from the header. */}
        <span className="flex flex-col items-center gap-0.5">
          <span className="relative inline-flex">
            {on ? <IconSound /> : <IconMuted />}
            {offered && (
              <span aria-hidden className="absolute -top-1 -right-1 size-2 rounded-full bg-accent ring-2 ring-surface" data-testid="sound-dot" />
            )}
            {state === 'blocked' && (
              <span
                aria-hidden
                className="absolute -top-1.5 -right-1.5 flex size-3.5 items-center justify-center rounded-full bg-warn text-[10px] leading-none font-black text-black ring-2 ring-surface"
                data-testid="sound-dot"
              >
                !
              </span>
            )}
          </span>
          <span className={`text-[10px] leading-none font-bold whitespace-nowrap sm:hidden ${on ? 'text-fg' : 'text-muted'}`} data-testid="sound-toggle-word">
            {t(on ? 'room.sound.on' : 'room.sound.off')}
          </span>
        </span>
        <span className="hidden sm:inline">
          {t('room.sound.label')} <span className={on ? 'text-fg' : 'text-faint'}>{t(on ? 'room.sound.on' : 'room.sound.off')}</span>
        </span>
      </Button>
      <span id={helpId} className="sr-only">
        {t(HELP[state])}
      </span>
    </>
  );
}

/**
 * Lobby, right above what the viewer presses to get ready: what the alerts are for, whether they are on,
 * and the switch. Always there; highlighted until answered, which members do in SoundPrompt once seated.
 */
export function SoundCard() {
  const t = useT();
  const state = useSoundState();
  const offered = useSoundsOffered();
  const choose = useChooseSounds();
  const on = state === 'on' || state === 'blocked';
  return (
    <section
      aria-label={t('room.sound.label')}
      className={`flex w-full items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2 text-sm ${
        offered ? 'flex-wrap border-accent bg-accent/10' : 'border-border bg-surface-2'
      }`}
      data-testid="sound-card"
      data-offered={offered}
    >
      <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${offered || on ? 'bg-accent text-white' : 'bg-surface-3 text-muted'}`}>
        {on ? <IconSound className="size-4.5" /> : <IconMuted className="size-4.5" />}
      </span>
      <div className={`min-w-0 flex-1 ${offered ? 'max-sm:basis-[calc(100%-3rem)]' : ''}`}>
        <p className="font-bold">{t('room.sound.ask')}</p>
        <p className="text-xs text-muted" data-testid="sound-card-state">
          {t('room.sound.now')} <strong className="text-fg">{t(on ? 'room.sound.on' : 'room.sound.off')}</strong>
        </p>
        {offered && <p className="text-xs text-muted">{t('room.sound.askHint')}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-3 max-sm:ml-auto">
        <Button
          id={CARD_SWITCH_ID}
          size="sm"
          // Not filled while it asks: Ready, the main button, is right below.
          variant={offered ? 'primaryOutline' : 'secondary'}
          // Enter held down, maybe since the other button: not a new press.
          onKeyDown={(e) => e.repeat && e.key === 'Enter' && e.preventDefault()}
          onClick={() => choose(!on)}
          data-testid="sound-card-switch"
        >
          {t(on ? 'room.sound.turnOff' : 'room.sound.askOn')}
        </Button>
        {offered && (
          <Button
            size="sm"
            variant="secondary"
            onClick={(e) => {
              choose(false);
              // This button goes away: a keyboard focus stays in the card.
              if (e.detail === 0) document.getElementById(CARD_SWITCH_ID)?.focus();
            }}
            data-testid="sound-card-keep-off"
          >
            {t('room.sound.askOff')}
          </Button>
        )}
      </div>
    </section>
  );
}

/**
 * Lobby: asks a member who has a seat, captain or not, whether to switch the alerts on. Until answered here
 * or anywhere else (the choice is shared by all tabs), or until the draft starts and the lobby goes away.
 */
export function SoundPrompt() {
  const m = useRoomModel();
  const offered = useSoundsOffered();
  if (!offered || m.view.status !== 'lobby' || m.view.me.role !== 'member' || !m.myTeam) return null;
  return <SoundPromptDialog />;
}

/** It opens by itself, maybe under a finger or a held key: for this long it takes no answer. */
const PROMPT_GUARD_MS = 400;

/** Holds the page still behind a window, without a shift where its scrollbar takes up room. Returns the undo. */
function lockPageScroll(): () => void {
  const root = document.documentElement;
  const { overflow, scrollbarGutter } = root.style;
  if (window.innerWidth > root.clientWidth) root.style.scrollbarGutter = 'stable';
  root.style.overflow = 'hidden';
  return () => {
    root.style.overflow = overflow;
    root.style.scrollbarGutter = scrollbarGutter;
  };
}

function SoundPromptDialog() {
  const t = useT();
  const choose = useChooseSounds();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const [ready, setReady] = useState(false);
  /** A pointer press that began on the backdrop: a drag out of the window is no answer. */
  const pressedOutside = useRef(false);
  /** Answered by pointer: the focus need not go anywhere. */
  const byPointer = useRef(false);
  useAnnounceCover(true);

  useEffect(() => {
    const timer = setTimeout(() => setReady(true), PROMPT_GUARD_MS);
    return () => clearTimeout(timer);
  }, []);

  // A layout effect: its cleanup still finds the window in the page, so that closing it gives the focus back.
  useLayoutEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const unlockScroll = lockPageScroll();
    d.showModal();
    title.current?.focus();
    // The browser may close it without asking first (a second Esc or "back").
    const onClose = () => {
      if (!d.open) soundsLater();
    };
    d.addEventListener('close', onClose);
    return () => {
      d.removeEventListener('close', onClose);
      unlockScroll();
      d.close();
      const at = document.activeElement;
      // Where the focus came from is often gone (the join form, the seat button).
      if (!byPointer.current && (!at || at === document.body || d.contains(at))) document.getElementById(CARD_SWITCH_ID)?.focus();
    };
  }, []);

  const answer = (act: () => void) => (e: MouseEvent) => {
    byPointer.current = e.detail > 0;
    act();
  };
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={(e) => {
        e.preventDefault();
        if (ready) soundsLater();
      }}
      // Enter held down, maybe since the join form: not a press of a button here.
      onKeyDown={(e) => e.repeat && e.key === 'Enter' && e.preventDefault()}
      onPointerDown={(e) => {
        pressedOutside.current = ready && e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && pressedOutside.current) answer(soundsLater)(e);
      }}
      className="m-auto max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-sm overflow-y-auto overscroll-contain rounded-xl bg-surface p-0 text-fg backdrop:bg-black/60"
      data-testid="sound-prompt"
    >
      <div className="flex flex-col gap-4 rounded-xl border border-border-strong p-4">
        <div className="space-y-2">
          <h2 ref={title} id={titleId} tabIndex={-1} className="flex items-center gap-2 text-lg font-bold outline-none">
            <IconSound className="size-5 shrink-0" />
            {t('room.sound.prompt.title')}
          </h2>
          <p id={bodyId} className="text-sm text-muted">
            {t('room.sound.prompt.body')}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Button size="lg" variant="primary" className="w-full" steady disabled={!ready} onClick={answer(() => choose(true))} data-testid="sound-prompt-on">
            {t('room.sound.prompt.on')}
          </Button>
          <Button size="lg" variant="secondary" className="w-full" steady disabled={!ready} onClick={answer(soundsLater)} data-testid="sound-prompt-later">
            {t('room.sound.prompt.later')}
          </Button>
          <Button size="lg" variant="ghost" className="w-full" steady disabled={!ready} onClick={answer(() => choose(false))} data-testid="sound-prompt-never">
            {t('room.sound.prompt.never')}
          </Button>
        </div>
      </div>
    </dialog>
  );
}

/** Audio that starts by itself right after load is not worth a bar. */
const HELD_SHOW_MS = 400;
/** Once released, the bar stays until the viewer has been still for this long. */
const HELD_HIDE_MS = 1500;
const ACTIVITY = ['pointerdown', 'pointerup', 'pointercancel', 'click', 'keydown'] as const;

/**
 * Whether to show the bar for held-back audio. Any press on the page releases the audio, at its very
 * start: the bar must not go (nor come) under that press, or the page shifts and the click hits something
 * else. So it changes only in a quiet moment, and not while the focus is in it.
 */
function useHeldBar(bar: RefObject<HTMLElement | null>): [shown: boolean, hide: () => void] {
  const state = useSoundState();
  const held = state === 'blocked';
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (held === shown) return;
    if (state === 'off' || state === 'unset') return setShown(false);
    let timer: ReturnType<typeof setTimeout>;
    let down = false;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => {
          if (down || (!held && bar.current?.contains(document.activeElement))) wait();
          else setShown(held);
        },
        held ? HELD_SHOW_MS : HELD_HIDE_MS,
      );
    };
    const onActivity = (e: Event) => {
      if (e.type === 'pointerdown') down = true;
      else if (e.type !== 'keydown') down = false;
      wait();
    };
    wait();
    for (const a of ACTIVITY) window.addEventListener(a, onActivity, true);
    return () => {
      clearTimeout(timer);
      for (const a of ACTIVITY) window.removeEventListener(a, onActivity, true);
    };
  }, [state, held, shown, bar]);
  return [shown && (state === 'on' || held), () => setShown(false)];
}

const BAR = 'flex shrink-0 items-center gap-2 border-b px-3 py-1 text-xs max-sm:px-2';

/**
 * During the draft, below the header: the offer in one line until it is answered, for those the lobby did
 * not ask (staff, late arrivals) or who had not answered when the draft started, and a button to release
 * audio that the browser holds back (after a reload). Only for those with turns: a team's members, and
 * staff while they act for a team.
 */
export function SoundBar() {
  const t = useT();
  const m = useRoomModel();
  const answer = useAnswer();
  const state = useSoundState();
  const offered = useSoundsOffered();
  const bar = useRef<HTMLElement>(null);
  const [heldShown, hideHeld] = useHeldBar(bar);
  const team = m.isStaff ? m.actingFor : m.isOrganizer ? null : m.myTeam;
  if (m.view.status !== 'drafting' || !team) return null;

  if (offered) {
    return (
      <section aria-label={t('room.sound.label')} className={`${BAR} border-accent/60 bg-accent/15`} data-testid="sound-bar">
        <IconSound className="size-4 shrink-0" />
        <p className="min-w-0 flex-1">
          <strong>{t('room.sound.ask')}</strong>
          <span className="ml-2 text-muted max-sm:hidden">{t('room.sound.askHint')}</span>
        </p>
        <Button size="sm" variant="primary" onClick={answer(true)} data-testid="sound-bar-on">
          {t('room.sound.askOn')}
        </Button>
        <Button size="sm" variant="secondary" className="ml-1" onClick={answer(false)} data-testid="sound-bar-off">
          {t('room.sound.askOff')}
        </Button>
      </section>
    );
  }

  if (!heldShown) return null;
  const held = state === 'blocked';
  return (
    <section
      ref={bar}
      aria-label={t('room.sound.label')}
      className={`${BAR} border-warn/50 bg-warn/10`}
      data-testid="sound-held"
      data-held={held}
    >
      <p className="min-w-0 flex-1 truncate font-bold max-sm:sr-only">{t(held ? 'room.sound.blocked' : 'room.sound.released')}</p>
      {/* The press itself releases the audio before its click: the button keeps its place and size, so that
          the click still arrives. */}
      <Button
        size="sm"
        variant="primary"
        className="max-sm:flex-1"
        onClick={(e) => {
          answer(true)(e);
          if (soundState() === 'on') hideHeld();
        }}
        data-testid="sound-held-on"
      >
        <IconSound className="size-4 shrink-0" />
        <span className="grid">
          <span className={`col-start-1 row-start-1 ${held ? '' : 'invisible'}`}>{t('room.sound.unblock')}</span>
          <span className={`col-start-1 row-start-1 ${held ? 'invisible' : ''}`}>{t('room.sound.test')}</span>
        </span>
      </Button>
      <Button size="sm" variant="secondary" className="ml-1" onClick={answer(false)} data-testid="sound-held-off">
        {t('room.sound.turnOff')}
      </Button>
    </section>
  );
}
