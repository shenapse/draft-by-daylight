// How the live room shows the action sequence above the pool: hidden (the default), as team lanes
// or as a strip with killer portraits. The choice is kept per browser, like the sound preference.
import { useCallback, useEffect, useState } from 'react';

export const SEQ_VIEWS = ['off', 'lanes', 'icons'] as const;
export type SeqView = (typeof SEQ_VIEWS)[number];

const KEY = 'pb.seqView';
const EVENT = 'pb-seqview-change';

function isSeqView(v: string | null): v is SeqView {
  return (SEQ_VIEWS as readonly (string | null)[]).includes(v);
}

export function storedSeqView(): SeqView {
  try {
    const v = localStorage.getItem(KEY);
    return isSeqView(v) ? v : 'off';
  } catch {
    return 'off';
  }
}

/** The sequence view preference, shared by every room tab of this browser. */
export function useSeqView(): [SeqView, (v: SeqView) => void] {
  const [view, setView] = useState(storedSeqView);
  useEffect(() => {
    const sync = () => setView(storedSeqView());
    const onStorage = (e: StorageEvent) => e.key === KEY && sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const set = useCallback((v: SeqView) => {
    try {
      localStorage.setItem(KEY, v);
    } catch {
      // Storage unavailable: the choice lasts for this page only.
    }
    setView(v);
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [view, set];
}
