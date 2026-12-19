import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { localIsoDate, localName, savedName, sortByLocalName, templateRoomTitle, type SavedContent, type SavedDoc, type SavedKind } from '@pb/core';
import { Button, CopyField, Dialog, IconDownload, IconTrash, Notice, Portrait, downloadText, fileSlug } from '../components/ui';
import { detectSimple, safePreview } from '../editor/model';
import { RoomSummary } from '../editor/RoomSummary';
import { savedDays } from '../editor/SaveDialog';
import { SavedBadge } from '../editor/SavedBadge';
import { forgetServerItem, poolFileJson, rememberServerDoc, rulesetFileJson, templateFileJson, type SavedEntry } from '../editor/storage';
import { translateError, useI18n, type MessageKey } from '../i18n';
import { useHashSecret } from '../lib/hashAuth';
import { ApiError, api } from '../lib/api';
import { rosterIndex } from '../lib/roster';
import { CreatedView } from './CreatedView';
import { useCreateFromTemplate } from './CreateFromTemplate';
import { PageShell } from './PageShell';
import { editPath, forkPath } from './templates';

const KIND: Record<SavedKind, { label: MessageKey; thing: MessageKey }> = {
  ruleset: { label: 'saved.kind.ruleset', thing: 'saved.thing.ruleset' },
  pool: { label: 'saved.kind.pool', thing: 'saved.thing.pool' },
  template: { label: 'saved.kind.template', thing: 'saved.thing.template' },
};
const PRIMARY_LINK = 'inline-flex h-11 items-center gap-2 rounded-md bg-fg px-5 font-medium text-bg hover:bg-white';
const SECONDARY_LINK = 'inline-flex h-11 items-center gap-2 rounded-md border border-border-strong bg-surface-2 px-5 font-medium hover:bg-surface-3';

type Load = { s: 'loading' } | { s: 'error'; code: string } | { s: 'ok'; doc: SavedDoc; entry: SavedEntry | null } | { s: 'deleted'; name: string };

/** /saved/:id#t=… — a server-saved template, ruleset or killer pool, through its management or copy link. */
export function SavedPage() {
  const { id = '' } = useParams();
  const token = useHashSecret();
  const { t, lang } = useI18n();
  const [load, setLoad] = useState<Load>({ s: 'loading' });
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [confirm, setConfirm] = useState<'delete' | 'relink' | null>(null);
  const [busy, setBusy] = useState(false);
  const create = useCreateFromTemplate();

  useEffect(() => {
    if (!token) return setLoad({ s: 'error', code: 'unauthorized' });
    let live = true;
    setLoad({ s: 'loading' });
    api.getSaved(id, token).then(
      (doc) => live && setLoad({ s: 'ok', doc, entry: rememberServerDoc(doc, token) }),
      (e: unknown) => {
        const code = e instanceof ApiError ? e.code : 'unknown';
        // Deleted or expired on the server: drop it from this browser's list as well.
        if (code === 'not_found' || code === 'expired') forgetServerItem(id);
        if (live) setLoad({ s: 'error', code });
      },
    );
    return () => {
      live = false;
    };
  }, [id, token]);

  useEffect(() => {
    const name = load.s === 'ok' ? savedName(load.doc.content) : '';
    document.title = `${name || t('saved.pageTitle')} · ${t('app.name')}`;
  }, [load, t]);

  const date = (ms: number) => new Date(ms).toLocaleString(lang === 'ja' ? 'ja-JP' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });

  if (load.s === 'loading')
    return (
      <PageShell>
        <p className="py-10 text-center text-sm text-muted" role="status">
          {t('saved.loading')}
        </p>
      </PageShell>
    );

  if (load.s === 'error' || load.s === 'deleted') {
    const gone = load.s === 'deleted' || load.code === 'not_found' || load.code === 'expired';
    return (
      <PageShell>
        <div className="py-8">
          <h1 className="text-xl font-bold">
            {load.s === 'deleted' ? t('saved.deletedTitle', { name: load.name }) : gone ? t('saved.goneTitle') : t('saved.errorTitle')}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            {load.s === 'deleted'
              ? t('saved.deletedBody')
              : load.code === 'unauthorized'
                ? t('saved.badLink')
                : gone
                  ? t('saved.goneBody', { template: savedDays('template'), other: savedDays('ruleset') })
                  : translateError(lang, load.code)}
          </p>
          <Link to="/" className="mt-4 inline-block text-sm text-muted underline hover:text-fg">
            {t('nav.home')}
          </Link>
        </div>
      </PageShell>
    );
  }

  if (create.created)
    return (
      <PageShell>
        <CreatedView created={create.created} onAnother={create.reset} />
      </PageShell>
    );

  const { doc, entry } = load;
  const c = doc.content;
  const manage = doc.access === 'manage' && doc.links;
  const name = savedName(c);
  const rules = c.kind === 'ruleset' ? c.ruleset : c.kind === 'template' ? c.template.ruleset : null;
  const killers = c.kind === 'pool' ? c.pool.killers : rules!.pool;
  const maps = c.kind === 'pool' ? (c.pool.killerMaps ?? {}) : rules!.killerMaps;
  const copy = { copyLabel: t('btn.copy'), copiedLabel: t('btn.copied') };
  const things = t(KIND[c.kind].thing);

  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try {
      await f();
    } catch (e) {
      setNotice({ tone: 'error', text: translateError(lang, e instanceof ApiError ? e.code : 'unknown') });
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  return (
    <PageShell>
      <div className="grid gap-5 py-2">
        <header>
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">{t(KIND[c.kind].label)}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold">{name || '—'}</h1>
            {entry && <SavedBadge entry={entry} />}
          </div>
          <p className="mt-1 text-sm text-muted">
            <ContentLine c={c} /> · {t('saved.changed', { date: date(doc.updatedAt) })}
          </p>
          <p className="mt-0.5 text-xs text-faint">{t('saved.keptUntil', { date: date(doc.expiresAt) })}</p>
        </header>

        {!manage && <Notice tone="info">{t('saved.copyAccessNote', { things })}</Notice>}
        {notice && (
          <Notice tone={notice.tone}>
            <span role="status">{notice.text}</span>
          </Notice>
        )}

        <div className="flex flex-wrap gap-2">
          {c.kind === 'template' ? (
            <>
              <Button
                size="lg"
                variant="primary"
                onClick={() => create.start(entry && 'template' in entry ? entry : { id: doc.id, name, savedAt: doc.updatedAt, template: c.template })}
              >
                {t('home.new.create')}
              </Button>
              {entry && manage && (
                <Link to={editPath(entry.id)} className={SECONDARY_LINK}>
                  {t('home.tpl.edit')}
                </Link>
              )}
              {entry && (
                <Link to={forkPath(entry.id)} title={t('home.tpl.forkHint')} className={SECONDARY_LINK}>
                  {t('home.tpl.fork')}
                </Link>
              )}
            </>
          ) : entry && (
            <Link
              to={c.kind === 'ruleset' ? `/new?ruleset=${encodeURIComponent(entry.id)}` : `/new?pool=${encodeURIComponent(entry.id)}`}
              className={PRIMARY_LINK}
            >
              {t(c.kind === 'ruleset' ? 'home.openInEditor' : 'saved.usePool')}
            </Link>
          )}
          <Button
            size="lg"
            onClick={() =>
              c.kind === 'ruleset'
                ? downloadText(`${fileSlug(name, 'ruleset')}.ruleset.json`, rulesetFileJson(c.ruleset))
                : c.kind === 'pool'
                  ? downloadText(`${fileSlug(name, 'killer-pool')}.pool.json`, poolFileJson(c.pool))
                  : downloadText(`${fileSlug(name, 'template')}.template.json`, templateFileJson(c.template))
            }
          >
            <IconDownload />
            {t('editor.export')}
          </Button>
        </div>
        <p className="-mt-3 text-xs text-muted">{t('saved.inYourList')}</p>

        {c.kind === 'template' && <TemplateSummary c={c} />}

        <section aria-labelledby="killers-h">
          <h2 id="killers-h" className="mb-2 text-sm font-semibold text-muted">
            {t('saved.killers', { n: killers.length })}
          </h2>
          {killers.length === 0 ? (
            <p className="text-sm text-muted">{t('saved.noKillers')}</p>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-1.5">
              {sortByLocalName(
                killers.map((k) => rosterIndex.killer(k) ?? { id: k, name: k, aliases: [], portrait: null }),
                lang,
              ).map((k) => {
                const map = maps[k.id] ? rosterIndex.map(maps[k.id]!) : undefined;
                return (
                  <li key={k.id} className="flex items-center gap-2 rounded-md border border-border bg-surface p-1.5">
                    <Portrait src={'icon' in k ? (k.icon ?? k.portrait) : k.portrait} name={k.name} className="size-9" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{localName(k, lang)}</span>
                      {map && <span className="block truncate text-xs text-muted">{localName(map, lang)}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {manage && (
          <section aria-labelledby="links-h" className="grid gap-2">
            <h2 id="links-h" className="text-base font-semibold">
              {t('saved.linksTitle')}
            </h2>
            <CopyField {...copy} accent="border-l-warn" label={t('saved.manageLink')} description={t('saved.manageLinkDesc')} value={doc.links!.manage} />
            <CopyField {...copy} label={t('saved.copyLink')} description={t('saved.copyLinkDesc', { things })} value={doc.links!.copy} />
            <p className="text-xs text-muted">{t('saved.lifetime', { days: savedDays(c.kind) })}</p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => setConfirm('relink')}>
                {t('saved.relink')}
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => setConfirm('delete')}>
                <IconTrash />
                {t('saved.deleteServer')}
              </Button>
            </div>
          </section>
        )}
      </div>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={t(confirm === 'delete' ? 'saved.deleteTitle' : 'saved.relinkTitle', { name })}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              {t('btn.cancel')}
            </Button>
            <Button
              variant={confirm === 'delete' ? 'danger' : 'primary'}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (confirm === 'delete') {
                    await api.deleteSaved(doc.id, token!);
                    forgetServerItem(doc.id);
                    setLoad({ s: 'deleted', name });
                  } else {
                    const next = await api.newCopyLink(doc.id, token!);
                    setLoad({ s: 'ok', doc: next, entry: rememberServerDoc(next, token!) });
                    setNotice({ tone: 'ok', text: t('saved.relinked') });
                  }
                })
              }
            >
              {t(confirm === 'delete' ? 'saved.deleteServer' : 'saved.relink')}
            </Button>
          </>
        }
      >
        {t(confirm === 'delete' ? 'saved.deleteBody' : 'saved.relinkBody', { things })}
      </Dialog>
      {create.dialog}
    </PageShell>
  );
}

function ContentLine({ c }: { c: SavedContent }) {
  const { t } = useI18n();
  if (c.kind === 'pool') return <>{t('home.poolSummary', { n: c.pool.killers.length, maps: Object.keys(c.pool.killerMaps ?? {}).length })}</>;
  const r = c.kind === 'ruleset' ? c.ruleset : c.template.ruleset;
  return <>{t('home.rulesetSummary', { pool: r.pool.length, sets: r.setCount, seq: t(detectSimple(r) ? 'editor.seq.simple' : 'editor.seq.custom') })}</>;
}

function TemplateSummary({ c }: { c: Extract<SavedContent, { kind: 'template' }> }) {
  const { t } = useI18n();
  const { template } = c;
  const preview = safePreview(template.ruleset);
  return (
    <section aria-labelledby="summary-h">
      <h2 id="summary-h" className="mb-2 text-sm font-semibold text-muted">
        {t('saved.summary')}
      </h2>
      <RoomSummary
        titleLabel={t('editor.template.titleText')}
        title={t('editor.template.titleExample', { title: templateRoomTitle(template.title, localIsoDate(new Date())) })}
        config={template.config}
        ruleset={template.ruleset}
        seq={detectSimple(template.ruleset) ? 'simple' : 'custom'}
        remaining={preview.ok ? preview.value.remainingAtEnd : undefined}
      />
    </section>
  );
}
