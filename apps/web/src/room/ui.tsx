// Small UI primitives for the room and result pages (kept local so the room does not depend on the
// editor's component set while both are being built).
import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { localName, type Lang, type RosterIndex, type TeamSlot } from '@pb/core';
import { buttonClass, type ButtonSize, type ButtonVariant } from '../components/ui/button';
import { useT } from '../i18n';
import { useAnnounceCover } from './AnnounceProvider';

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  busy,
  steady,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  busy?: boolean;
  /** Looks the same while disabled: for a moment too short to show, where a change would only flicker. */
  steady?: boolean;
}) {
  const look = buttonClass(variant, size, className);
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || busy}
      aria-busy={busy || undefined}
      className={steady ? look.replace(/(^|\s)disabled:\S+/g, '') : look}
    >
      {children}
    </button>
  );
}

/**
 * Arrow keys in a group of `role="radio"` buttons: right and down go to the next, left and up to the
 * previous, around the ends; where the focus goes is also chosen.
 */
export function onRadioKeys(e: ReactKeyboardEvent<HTMLElement>) {
  const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
  if (!dir || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)')];
  const at = radios.indexOf(e.target as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  // A held key would send a choice for every repeat.
  if (e.repeat) return;
  const next = radios[(at + dir + radios.length) % radios.length]!;
  next.focus();
  next.click();
}

/**
 * A small label with more to say: hover shows it as a title, a click, tap or Enter as a bubble, which
 * Escape, a tap elsewhere or scrolling closes. The bubble is in the top layer, so nothing clips it.
 */
export function Hint({
  text,
  label,
  className = '',
  buttonClassName = '',
  children,
}: {
  text: string;
  /** The button's accessible name, where its content does not say enough. */
  label?: string;
  className?: string;
  buttonClassName?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    const el = bubble.current;
    const anchor = wrap.current?.getBoundingClientRect();
    if (!open || !el || !anchor) return;
    el.showPopover?.();
    const { clientWidth, clientHeight } = document.documentElement;
    el.style.left = `${Math.max(8, Math.min(anchor.left, clientWidth - el.offsetWidth - 8))}px`;
    const below = anchor.bottom + 6;
    el.style.top = `${below + el.offsetHeight + 8 > clientHeight ? anchor.top - el.offsetHeight - 6 : below}px`;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Only the bubble: not the dialog around it.
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) close();
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  return (
    <span ref={wrap} className={`inline-flex ${className}`}>
      <button
        type="button"
        title={open ? undefined : text}
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`cursor-pointer ${buttonClassName}`}
      >
        {children}
      </button>
      <span aria-live="polite" className="contents">
        {open && (
          <span
            ref={bubble}
            id={id}
            popover="manual"
            data-testid="hint"
            data-esc-layer
            className="fixed inset-auto z-50 m-0 w-max max-w-[min(18rem,calc(100vw-1rem))] rounded-md border border-border-strong bg-surface-3 px-2.5 py-1.5 text-left text-xs leading-snug font-normal whitespace-normal text-fg shadow-[0_8px_24px_rgb(0_0_0/0.6)]"
          >
            {text}
          </span>
        )}
      </span>
    </span>
  );
}

/** Modal dialog on the native <dialog> element (focus handling and Esc for free). */
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
  locked,
  className = '',
  testId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** Prevent Escape / close button dismissal while an action is in flight. */
  locked?: boolean;
  className?: string;
  testId?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const t = useT();
  // Closing programmatically also fires `close`: only report closes the user made.
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      data-testid={testId}
      aria-labelledby={titleId}
      // React propagates `close`/`cancel` from nested dialogs through the component tree: only
      // handle this dialog's own events, or closing a child dialog would close this one too.
      onClose={(e) => {
        if (e.target !== e.currentTarget || !openRef.current) return;
        if (locked) e.currentTarget.showModal();
        else onClose();
      }}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (!locked) onClose();
      }}
      className={`m-auto max-h-[90dvh] w-[calc(100vw-1.5rem)] overflow-hidden rounded-lg border border-border-strong bg-surface p-0 text-fg backdrop:bg-black/60 ${wide ? 'max-w-5xl' : 'max-w-md'} ${className}`}
    >
      {open && (
        <div className="flex max-h-[90dvh] flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h2 id={titleId} className="text-base font-semibold">
              {title}
            </h2>
            <Button variant="ghost" size="sm" disabled={locked} onClick={onClose} aria-label={t('btn.close')}>
              ✕
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 text-sm">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-border px-4 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

/** A confirmation dialog for a single action. */
export function ConfirmDialog({
  open,
  onClose,
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
  requireText,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<unknown> | void;
  /** Strong confirmation: the user must type this text. */
  requireText?: string;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');
  useAnnounceCover(open);
  useEffect(() => {
    if (open) setTyped('');
  }, [open]);
  const ok = !requireText || typed.trim() === requireText;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button onClick={onClose}>{t('btn.cancel')}</Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            busy={busy}
            disabled={!ok}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {body}
        {requireText && (
          <label className="block space-y-1">
            <span className="text-muted">{t('room.confirm.typeToConfirm', { text: requireText })}</span>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="h-9 w-full rounded-md border border-border-strong bg-bg px-2"
              autoComplete="off"
            />
          </label>
        )}
      </div>
    </Dialog>
  );
}

/** Slide-over panel (history, rules, staff tools on mobile). */
export function Drawer({
  open,
  onClose,
  title,
  children,
  side = 'right',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  side?: 'right' | 'bottom';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const t = useT();
  // Closing programmatically also fires `close`: only report closes the user made.
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const pos =
    side === 'right'
      ? 'ml-auto mr-0 h-dvh max-h-dvh w-full max-w-md rounded-none border-l'
      : 'mb-0 mt-auto max-h-[85dvh] w-full max-w-none rounded-t-lg border-t';
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // React propagates `close`/`cancel` from nested dialogs through the component tree: only
      // handle this dialog's own events, or closing a child dialog would close this one too.
      onClose={(e) => e.target === e.currentTarget && openRef.current && onClose()}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className={`overflow-hidden border-border-strong bg-surface p-0 text-fg backdrop:bg-black/60 ${pos}`}
    >
      {open && (
        <div className={`flex flex-col ${side === 'right' ? 'h-dvh' : 'max-h-[85dvh]'}`}>
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h2 id={titleId} className="text-base font-semibold">
              {title}
            </h2>
            <Button variant="ghost" size="sm" onClick={onClose} aria-label={t('btn.close')}>
              ✕
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 text-sm">{children}</div>
        </div>
      )}
    </dialog>
  );
}

export const teamIdx = (s: TeamSlot): 0 | 1 => (s === 'team1' ? 0 : 1);

/** Team identity: a numbered badge (shape + text) next to the name, never color alone. */
export function TeamBadge({ slot, className = '' }: { slot: TeamSlot; className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-flex size-4 shrink-0 items-center justify-center text-[10px] leading-none font-bold text-black ${
        slot === 'team1' ? 'rounded-sm bg-team1' : 'rotate-45 rounded-[2px] bg-team2'
      } ${className}`}
    >
      <span className={slot === 'team2' ? '-rotate-45' : ''}>{slot === 'team1' ? '1' : '2'}</span>
    </span>
  );
}

export function TeamName({ slot, names, className = '' }: { slot: TeamSlot; names: readonly [string, string]; className?: string }) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className}`}>
      <TeamBadge slot={slot} />
      <span className={`truncate font-semibold ${slot === 'team1' ? 'text-team1' : 'text-team2'}`}>{names[teamIdx(slot)]}</span>
    </span>
  );
}

/**
 * Square killer icon (the portrait in room snapshots taken before icons were synced), or a neutral
 * placeholder with initials when the roster has no image.
 */
export function Portrait({
  roster,
  slug,
  lang,
  className = 'size-10',
}: {
  roster: RosterIndex;
  slug: string;
  lang: Lang;
  className?: string;
}) {
  const k = roster.killer(slug);
  const [failed, setFailed] = useState(false);
  const src = k?.icon || k?.portrait;
  if (src && !failed)
    return <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} className={`shrink-0 rounded bg-surface-3 object-cover ${className}`} />;
  const name = k ? localName(k, lang) : slug;
  const initials = (k?.name ?? slug).replace(/^The\s+/i, '').slice(0, 2).toUpperCase();
  return (
    <span aria-hidden title={name} className={`inline-flex shrink-0 items-center justify-center rounded bg-surface-3 text-[0.7em] font-bold text-muted ${className}`}>
      {initials}
    </span>
  );
}

export function CopyButton({ text, label, size = 'sm' }: { text: string; label?: string; size?: 'sm' | 'md' }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size={size}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      <span aria-live="polite">{copied ? t('btn.copied') : (label ?? t('btn.copy'))}</span>
    </Button>
  );
}

/** Connection dot with a text alternative (left out where the state is written next to it). */
export function OnlineDot({ online, label }: { online: boolean; label?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center" title={label}>
      <span aria-hidden className={`size-2 rounded-full ${online ? 'bg-pick' : 'border border-faint bg-transparent'}`} />
      {label && <span className="sr-only">{label}</span>}
    </span>
  );
}

/** Re-renders every `ms` and returns Date.now(). */
export function useNow(ms = 250): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** m:ss */
export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
