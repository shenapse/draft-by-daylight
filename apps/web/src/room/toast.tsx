import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n';

type Kind = 'info' | 'error' | 'success';
interface Toast {
  id: number;
  kind: Kind;
  text: string;
}

interface ToastCtx {
  push: (kind: Kind, text: string) => void;
}

const Ctx = createContext<ToastCtx | null>(null);

/** After a pause, a toast stays at least this long. */
const RESUME_MIN_MS = 1000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const push = useCallback((kind: Kind, text: string) => {
    const id = nextId.current++;
    setToasts((ts) => (ts.some((x) => x.kind === kind && x.text === text) ? ts : [...ts.slice(-3), { id, kind, text }]));
  }, []);
  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((x) => x.id !== id)), []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <ToastLayer toasts={toasts} dismiss={dismiss} />
    </Ctx.Provider>
  );
}

/**
 * The toasts, in the top layer. A modal dialog makes everything outside it inert, so while one is
 * open they move into the topmost one: seen above it, and usable. Without popover support they are a
 * plain fixed box.
 */
function ToastLayer({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: number) => void }) {
  const [host] = useState(() => document.createElement('div'));
  const layer = useRef<HTMLDivElement>(null);
  // The pointer or the focus on any of them holds them all: none moves away from under the pointer.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const release = useCallback(() => {
    setHovered(false);
    setFocused(false);
  }, []);
  // Gone with the toast under it, the pointer or the focus sends no event.
  useEffect(() => {
    if (!toasts.length) release();
  }, [toasts.length, release]);

  useLayoutEffect(() => {
    /** Open modal dialogs, the topmost last. */
    const open: HTMLDialogElement[] = [];
    const raise = () => {
      const el = layer.current;
      if (!el?.showPopover) return;
      if (el.matches(':popover-open')) el.hidePopover();
      el.showPopover();
    };
    const place = () => {
      for (let i = open.length - 1; i >= 0; i--) if (!open[i]!.open || !open[i]!.isConnected) open.splice(i, 1);
      for (const d of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) if (!open.includes(d)) open.push(d);
      const parent = open.at(-1) ?? document.body;
      if (host.parentNode !== parent) {
        parent.appendChild(host);
        release();
      }
      raise();
    };
    place();
    const observer = new MutationObserver((changes) => {
      const moved = changes.some((c) =>
        c.type === 'attributes' ? c.target instanceof HTMLDialogElement : !host.isConnected || open.some((d) => !d.isConnected),
      );
      if (moved) place();
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    // A popover shown later (an announcement) goes on top: show again, above it.
    const onToggle = (e: Event) => {
      const el = layer.current;
      if (!el?.showPopover || e.target === el || el.contains(document.activeElement)) return;
      if ((e.target as Element).matches(':popover-open')) raise();
    };
    document.addEventListener('toggle', onToggle, true);
    return () => {
      observer.disconnect();
      document.removeEventListener('toggle', onToggle, true);
      host.remove();
    };
  }, [host, release]);

  return createPortal(
    <div
      ref={layer}
      popover="manual"
      aria-live="polite"
      data-toasts
      className="pointer-events-none fixed inset-x-0 bottom-auto z-50 m-0 flex h-auto w-full max-w-none flex-col items-center gap-2 overflow-visible border-0 bg-transparent px-2 py-0 text-fg"
      style={{ top: 'calc(var(--pb-top-offset, 0px) + var(--pb-conn-height, 0px) + env(safe-area-inset-top, 0px) + 0.5rem)' }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFocused(false)}
    >
      {toasts.map((x) => (
        <ToastItem
          key={x.id}
          toast={x}
          held={hovered || focused}
          dismiss={dismiss}
          onClose={() => {
            release();
            dismiss(x.id);
          }}
        />
      ))}
    </div>,
    host,
  );
}

function ToastItem({ toast, held, dismiss, onClose }: { toast: Toast; held: boolean; dismiss: (id: number) => void; onClose: () => void }) {
  const t = useT();
  const { id, kind, text } = toast;
  const left = useRef(kind === 'error' ? 6000 : 3000);
  useEffect(() => {
    if (held) return;
    const from = Date.now();
    const timer = setTimeout(() => dismiss(id), left.current);
    return () => {
      clearTimeout(timer);
      left.current = Math.max(RESUME_MIN_MS, left.current - (Date.now() - from));
    };
  }, [held, id, dismiss]);
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={`pointer-events-auto flex max-w-lg items-start gap-3 rounded-md border px-3 py-2 text-left text-sm shadow-lg ${
        kind === 'error' ? 'border-ban/60 bg-[#2a1416]' : kind === 'success' ? 'border-pick/60 bg-[#122219]' : 'border-border-strong bg-surface-2'
      }`}
    >
      <span aria-hidden>{kind === 'error' ? '⚠' : kind === 'success' ? '✓' : 'ℹ'}</span>
      <span className="flex-1">{text}</span>
      <button type="button" className="text-muted hover:text-fg" aria-label={t('btn.close')} onClick={onClose}>
        ✕
      </button>
    </div>
  );
}

export function useToast(): ToastCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('ToastProvider missing');
  return c;
}
