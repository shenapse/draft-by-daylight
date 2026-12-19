// Saving a ruleset, killer pool or room template: in this browser, on the server with a new pair of secret links,
// or (for an item opened from a management link) as an update of the server copy.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { savedLifetimeMs, savedName, type SavedContent, type SavedDoc, type SavedKind } from '@pb/core';
import { Button, CopyField, Dialog, Field, Notice, RadioCards, TextInput } from '../components/ui';
import { translateError, useI18n, type MessageKey } from '../i18n';
import { ApiError, api } from '../lib/api';
import { rememberServerDoc, type SavedEntry } from './storage';
import { Turnstile } from './Turnstile';

type Where = 'local' | 'server' | 'update';

const TEXT: Record<SavedKind, { title: MessageKey; name: MessageKey; hint: MessageKey; thing: MessageKey }> = {
  ruleset: { title: 'saved.saveRulesetTitle', name: 'editor.saveName', hint: 'editor.saveHint', thing: 'saved.thing.ruleset' },
  pool: { title: 'saved.savePoolTitle', name: 'editor.pool.name', hint: 'editor.pool.saveHint', thing: 'saved.thing.pool' },
  template: { title: 'saved.saveTemplateTitle', name: 'editor.template.name', hint: 'editor.saveHint', thing: 'saved.thing.template' },
};

/** Days a kind of item stays on the server after its last use. */
export const savedDays = (kind: SavedKind): number => Math.round(savedLifetimeMs(kind) / (24 * 3600_000));

/** The Turnstile site key (null while loading or after a failure). */
export function useSiteKey(enabled: boolean): { siteKey: string | null; failed: boolean; retry: () => void } {
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    api.config().then(
      (c) => setSiteKey(c.turnstileSiteKey),
      () => setFailed(true),
    );
  }, []);
  useEffect(() => {
    if (enabled && !siteKey) load();
  }, [enabled, siteKey, load]);
  return { siteKey, failed, retry: load };
}

export interface SaveDialogProps {
  open: boolean;
  onClose: () => void;
  kind: SavedKind;
  initialName: string;
  /** The server-saved entry this content was opened from, if any. */
  linked?: SavedEntry;
  /** The content to save under `name`. */
  content: (name: string) => SavedContent;
  /** More fields, given the name entered. */
  extra?: (name: string) => ReactNode;
  /** Save in this browser; null if it failed. */
  saveLocal: (name: string) => SavedEntry | null;
  /** A local name collision would replace an entry saved only in this browser. */
  localNameExists: (name: string) => boolean;
  /** After any successful save: the entry now in this browser's list, and a message. */
  onSaved: (entry: SavedEntry, message: string) => void;
}

export function SaveDialog(props: SaveDialogProps) {
  const { t, lang } = useI18n();
  const { open, onClose, kind, linked } = props;
  const canUpdate = linked?.server?.access === 'manage';
  const [name, setName] = useState(props.initialName);
  const [where, setWhere] = useState<Where>(canUpdate ? 'update' : 'local');
  const [token, setToken] = useState<string | null>(null);
  const [widgetFailed, setWidgetFailed] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ links: { manage: string; copy: string }; name: string } | null>(null);
  const site = useSiteKey(open && where === 'server');

  // Each opening starts afresh.
  useEffect(() => {
    if (!open) return;
    setName(props.initialName);
    setWhere(canUpdate ? 'update' : 'local');
    setError(null);
    setCreated(null);
    setBusy(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = name.trim();
  const blocked = !n || busy || (where === 'server' && !token);
  const text = TEXT[kind];
  const things = t(text.thing);
  const days = savedDays(kind);

  const submit = async () => {
    if (blocked) return;
    setError(null);
    if (where === 'local') {
      const entry = props.saveLocal(n);
      if (!entry) return setError(t('editor.storageFailed'));
      props.onSaved(entry, t('saved.savedLocal', { name: n }));
      onClose();
      return;
    }
    setBusy(true);
    try {
      const content = props.content(n);
      if (where === 'update' && linked?.server) {
        const doc = await api.updateSaved(linked.server.id, linked.server.token, content);
        const entry = rememberServerDoc(doc, linked.server.token);
        if (entry) props.onSaved(entry, t('saved.updated', { name: savedName(doc.content) }));
        onClose();
        return;
      }
      const res = await api.createSaved({ content, turnstileToken: token! });
      const manageToken = res.links.manage.split('#t=')[1]!;
      const now = Date.now();
      const doc: SavedDoc = { id: res.id, access: 'manage', content, createdAt: now, updatedAt: now, expiresAt: res.expiresAt, links: res.links };
      const entry = rememberServerDoc(doc, manageToken);
      if (entry) props.onSaved(entry, t('saved.savedServer', { name: n }));
      setCreated({ links: res.links, name: n });
    } catch (e) {
      setError(translateError(lang, e instanceof ApiError ? e.code : 'unknown'));
      if (where === 'server') setResetKey((k) => k + 1);
    } finally {
      setBusy(false);
    }
  };

  const copy = { copyLabel: t('btn.copy'), copiedLabel: t('btn.copied') };

  if (created) {
    return (
      <Dialog
        open={open}
        onClose={onClose}
        title={t('saved.createdTitle', { name: created.name })}
        footer={
          <Button variant="primary" onClick={onClose}>
            {t('saved.done')}
          </Button>
        }
      >
        <div className="grid gap-2">
          <p className="text-muted">{t('saved.createdIntro')}</p>
          <CopyField {...copy} accent="border-l-warn" label={t('saved.manageLink')} description={t('saved.manageLinkDesc')} value={created.links.manage} />
          <CopyField {...copy} label={t('saved.copyLink')} description={t('saved.copyLinkDesc', { things })} value={created.links.copy} />
          <p className="text-xs text-muted">{t('saved.lifetime', { days })}</p>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t(text.title)}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('btn.cancel')}
          </Button>
          <Button variant="primary" disabled={blocked} onClick={submit}>
            {busy ? t('saved.saving') : where === 'update' ? t('saved.update') : t('editor.save')}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Field
          label={t(text.name)}
          hint={where === 'local' && n && props.localNameExists(n) ? t('editor.replaceSameName') : t(text.hint)}
        >
          {({ id, describedBy }) => (
            <TextInput id={id} aria-describedby={describedBy} autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          )}
        </Field>
        {props.extra?.(n)}
        <RadioCards<Where>
          legend={t('saved.where')}
          columns={1}
          value={where}
          onChange={(w) => {
            setWhere(w);
            setError(null);
          }}
          options={[
            ...(canUpdate ? [{ value: 'update' as const, label: t('saved.where.update', { name: linked!.name }), description: t('saved.where.updateDesc') }] : []),
            { value: 'local', label: t('saved.where.local'), description: t('saved.where.localDesc') },
            { value: 'server', label: t('saved.where.server'), description: t('saved.where.serverDesc', { days }) },
          ]}
        />
        {linked?.server?.access === 'copy' && <p className="text-xs text-muted">{t('saved.copyOnlyNote')}</p>}
        {where === 'server' &&
          (site.failed || widgetFailed ? (
            <Notice tone="error">
              <span className="mr-2">{t('saved.checkFailed')}</span>
              <Button
                size="sm"
                onClick={() => {
                  setWidgetFailed(false);
                  site.retry();
                  setResetKey((k) => k + 1);
                }}
              >
                {t('editor.retry')}
              </Button>
            </Notice>
          ) : site.siteKey ? (
            <Turnstile siteKey={site.siteKey} lang={lang} resetKey={resetKey} onToken={setToken} onError={setWidgetFailed} />
          ) : (
            <p className="text-xs text-muted">{t('saved.checkLoading')}</p>
          ))}
        {error && (
          <Notice tone="error">
            <span role="alert">{error}</span>
          </Notice>
        )}
      </form>
    </Dialog>
  );
}
