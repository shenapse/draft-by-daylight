import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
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

export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const push = useCallback((kind: Kind, text: string) => {
    const id = nextId.current++;
    setToasts((ts) => (ts.some((x) => x.kind === kind && x.text === text) ? ts : [...ts.slice(-3), { id, kind, text }]));
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3000);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-2 z-50 flex flex-col items-center gap-2 px-2">
        {toasts.map((x) => (
          <div
            key={x.id}
            role={x.kind === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex max-w-lg items-start gap-3 rounded-md border px-3 py-2 text-sm shadow-lg ${
              x.kind === 'error' ? 'border-ban/60 bg-[#2a1416]' : x.kind === 'success' ? 'border-pick/60 bg-[#122219]' : 'border-border-strong bg-surface-2'
            }`}
          >
            <span aria-hidden>{x.kind === 'error' ? '⚠' : x.kind === 'success' ? '✓' : 'ℹ'}</span>
            <span className="flex-1">{x.text}</span>
            <button
              type="button"
              className="text-muted hover:text-fg"
              aria-label={t('btn.close')}
              onClick={() => setToasts((ts) => ts.filter((y) => y.id !== x.id))}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): ToastCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('ToastProvider missing');
  return c;
}
