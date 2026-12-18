// Cloudflare Turnstile, rendered explicitly. Tokens are single-use and expire after ~5 minutes:
// the widget reports null on expiry/error, and `resetKey` changes force a fresh challenge.
import { useEffect, useRef, useState } from 'react';
import type { Lang } from '@pb/core';

interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
}
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let loading: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loading) return loading;
  loading = new Promise<TurnstileApi>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile missing')));
    s.onerror = () => {
      loading = null;
      s.remove();
      reject(new Error('turnstile load failed'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export function Turnstile({
  siteKey,
  lang,
  resetKey,
  onToken,
  onError,
}: {
  siteKey: string;
  lang: Lang;
  /** Change to discard the current token and run a new challenge. */
  resetKey: number;
  onToken: (token: string | null) => void;
  /** Called when the script cannot load or the widget fails. */
  onError: (failed: boolean) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const cbs = useRef({ onToken, onError });
  cbs.current = { onToken, onError };
  const [api, setApi] = useState<TurnstileApi | null>(null);

  useEffect(() => {
    let live = true;
    loadTurnstile().then(
      (a) => live && setApi(a),
      () => live && cbs.current.onError(true),
    );
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!api || !el.current) return;
    cbs.current.onToken(null);
    const id = api.render(el.current, {
      sitekey: siteKey,
      theme: 'dark',
      language: lang,
      callback: (token: string) => {
        cbs.current.onError(false);
        cbs.current.onToken(token);
      },
      'expired-callback': () => cbs.current.onToken(null),
      'timeout-callback': () => cbs.current.onToken(null),
      'error-callback': () => {
        cbs.current.onToken(null);
        cbs.current.onError(true);
      },
    });
    widget.current = id;
    return () => {
      widget.current = null;
      try {
        api.remove(id);
      } catch {
        /* already gone */
      }
    };
  }, [api, siteKey, lang]);

  useEffect(() => {
    if (resetKey === 0 || !api || !widget.current) return;
    cbs.current.onToken(null);
    try {
      api.reset(widget.current);
    } catch {
      /* ignore */
    }
  }, [resetKey, api]);

  return <div ref={el} className="min-h-[65px]" />;
}
