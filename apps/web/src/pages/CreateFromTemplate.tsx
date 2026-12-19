// "Create room" on a template: a small dialog gets the latest version and runs the human check, then
// creates the room by itself. One click never makes more than one room.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { instantiateTemplate, localIsoDate } from '@pb/core';
import { Button, Dialog, Notice } from '../components/ui';
import { useSiteKey } from '../editor/SaveDialog';
import { Turnstile } from '../editor/Turnstile';
import type { SavedTemplate } from '../editor/storage';
import { translateError, useI18n } from '../i18n';
import { ApiError, api } from '../lib/api';
import type { Created } from './CreatedView';
import { latestTemplate, type LatestTemplate } from './templates';

/** The dialog cannot be closed while a request is under way, so do not wait forever. */
const CREATE_TIMEOUT_MS = 20_000;

function withTimeout<T>(p: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const h = setTimeout(() => reject(new ApiError('network', 0)), CREATE_TIMEOUT_MS);
    p.then(resolve, reject).finally(() => clearTimeout(h));
  });
}

export interface CreateFromTemplate {
  /** Start creating a room from a built-in or saved template. */
  start: (entry: SavedTemplate) => void;
  /** Render it wherever the page is shown. */
  dialog: ReactNode;
  /** The new room, to show with CreatedView instead of the page. */
  created: Created | null;
  reset: () => void;
}

export function useCreateFromTemplate(): CreateFromTemplate {
  const { t } = useI18n();
  const [job, setJob] = useState<{ n: number; entry: SavedTemplate } | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [sending, setSending] = useState(false);
  const close = useCallback(() => {
    setJob(null);
    setSending(false);
  }, []);
  const start = useCallback((entry: SavedTemplate) => setJob((j) => j ?? { n: Date.now(), entry }), []);
  const reset = useCallback(() => setCreated(null), []);

  const dialog = (
    <Dialog
      open={job !== null}
      onClose={close}
      locked={sending}
      title={job ? t('home.tpl.createTitle', { name: job.entry.name }) : ''}
      footer={
        <Button variant="ghost" disabled={sending} onClick={close}>
          {t('btn.cancel')}
        </Button>
      }
    >
      {job && (
        <Run
          key={job.n}
          entry={job.entry}
          sending={sending}
          setSending={setSending}
          onCreated={(c) => {
            close();
            setCreated(c);
          }}
        />
      )}
    </Dialog>
  );
  return { start, dialog, created, reset };
}

function Run({
  entry,
  sending,
  setSending,
  onCreated,
}: {
  entry: SavedTemplate;
  sending: boolean;
  setSending: (v: boolean) => void;
  onCreated: (c: Created) => void;
}) {
  const { t, lang } = useI18n();
  const [latest, setLatest] = useState<LatestTemplate | null>(() => (entry.server ? null : { entry, failure: null }));
  const [token, setToken] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [widgetFailed, setWidgetFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const site = useSiteKey(true);
  const alive = useRef(false);
  /** A request was sent for this attempt. Only "Try again" allows another. */
  const sent = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (latest) return;
    let live = true;
    void latestTemplate(entry).then((l) => live && setLatest(l));
    return () => {
      live = false;
    };
  }, [entry, latest]);

  const fallback = latest?.failure ? t('saved.serverFallback', { reason: translateError(lang, latest.failure) }) : undefined;

  useEffect(() => {
    if (!latest || !token || sent.current) return;
    sent.current = true;
    setSending(true);
    const { config, ruleset } = instantiateTemplate(latest.entry.template, localIsoDate(new Date()));
    withTimeout(api.createRoom({ config, ruleset, turnstileToken: token })).then(
      (response) => alive.current && onCreated({ response, config, notice: fallback }),
      (e: unknown) => {
        if (!alive.current) return;
        setError(translateError(lang, e instanceof ApiError ? e.code : 'unknown'));
        setSending(false);
      },
    );
  }, [latest, token]); // eslint-disable-line react-hooks/exhaustive-deps

  const retry = () => {
    sent.current = false;
    setError(null);
    setToken(null);
    setWidgetFailed(false);
    if (site.failed) site.retry();
    setAttempt((n) => n + 1);
  };
  const checkFailed = site.failed || widgetFailed;

  return (
    <div className="grid gap-3">
      {fallback && <Notice tone="warn">{fallback}</Notice>}
      {error !== null || checkFailed ? (
        <Notice tone="error">
          <span role="alert" className="mr-2">
            {error ?? t('saved.checkFailed')}
          </span>
          <Button size="sm" onClick={retry}>
            {t('editor.retry')}
          </Button>
        </Notice>
      ) : (
        <>
          <p role="status" className="text-muted">
            {sending ? t('home.tpl.creating') : t('home.tpl.checking')}
          </p>
          {/* A new key is a new widget, and with it a fresh token. */}
          {!sending && site.siteKey && (
            <Turnstile key={attempt} siteKey={site.siteKey} lang={lang} resetKey={0} onToken={setToken} onError={setWidgetFailed} />
          )}
        </>
      )}
    </div>
  );
}
