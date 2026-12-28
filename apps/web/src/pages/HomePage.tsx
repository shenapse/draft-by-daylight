import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { countMaps, hasErrors, sideNamesOf, type RoomTemplate, type Ruleset, type SavedKind } from '@pb/core';
import {
  Button,
  buttonClass,
  Dialog,
  Field,
  FileButton,
  IconDown,
  IconDownload,
  IconExternal,
  IconLink,
  IconPlay,
  IconPlus,
  IconTrash,
  IconUpload,
  Notice,
  TextInput,
  cx,
  downloadText,
  fileSlug,
} from '../components/ui';
import { SavedBadge } from '../editor/SavedBadge';
import { SequenceStrip } from '../editor/SequenceStrip';
import { NEW_ROOM_DRAFT_KEY, clearDraft, detectSimple, loadDraft, safeValidate } from '../editor/model';
import {
  BUILT_IN_ENTRIES,
  deletePool,
  deleteRuleset,
  deleteTemplate,
  forgetServerItem,
  listPools,
  listRulesets,
  listTemplates,
  parseImport,
  poolFileJson,
  rulesetFileJson,
  savePool,
  saveRuleset,
  saveTemplate,
  serverLinkUrl,
  templateFileJson,
  type SavedEntry,
} from '../editor/storage';
import { useSavedPools, useSavedRulesets, useSavedTemplates } from '../editor/useSaved';
import { GUIDE_PATHS, guidePath } from '../guide/anchors';
import { useI18n, type MessageKey } from '../i18n';
import { CreatedView } from './CreatedView';
import { useCreateFromTemplate } from './CreateFromTemplate';
import { PageShell } from './PageShell';
import { RecentDrafts } from './RecentDrafts';
import { editPath, forkPath, uniqueName } from './templates';

/** Navigation state: a message about what was just done. */
export interface HomeState {
  notice?: string;
}

const noticeOf = (state: unknown): string | null => {
  const n = (state as HomeState | null)?.notice;
  return typeof n === 'string' ? n : null;
};

const BUILT_IN_TEXT: Record<string, MessageKey> = { 'builtin-1v1': 'home.tpl.builtin1v1', 'builtin-team': 'home.tpl.builtinTeam' };

const ROW_LINK = buttonClass('secondary', 'sm');

export function HomePage() {
  const { t, lang } = useI18n();
  const rulesets = useSavedRulesets();
  const pools = useSavedPools();
  const templates = useSavedTemplates();
  const { start, dialog, created, reset } = useCreateFromTemplate();
  const navigate = useNavigate();
  const location = useLocation();
  const [hasDraft, setHasDraft] = useState(() => loadDraft(NEW_ROOM_DRAFT_KEY) !== null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const [arrival] = useState(() => noticeOf(location.state));
  const [confirm, setConfirm] = useState<{ kind: SavedKind; id: string; name: string; server?: string } | null>(null);
  const [openLink, setOpenLink] = useState(false);
  const [more, setMore] = useState(false);
  const hasSaved = templates.length + rulesets.length + pools.length > 0;
  const date = (ms: number) => new Date(ms).toLocaleString(lang === 'ja' ? 'ja-JP' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });

  useEffect(() => {
    // Shown once: a reload must not repeat it.
    if (!noticeOf(location.state)) return;
    window.scrollTo({ top: 0 });
    navigate('/', { replace: true, state: null });
  }, [location.state, navigate]);

  const templateSummary = ({ config: c, ruleset: r }: RoomTemplate) => {
    const names = sideNamesOf(c);
    return t('home.tpl.summary', {
      mode: t(c.mode === 'staffed' ? 'editor.room.staffed' : 'editor.room.selfService'),
      sides: names === 'fixed' ? c.teamNames.join(' vs ') : t(names === 'captain' ? 'editor.review.namesByCaptain' : 'editor.review.namesByPlayer'),
      pool: r.pool.length,
      sets: r.setCount,
    });
  };

  const summary = (r: Ruleset) => {
    const simple = detectSimple(r);
    return t('home.rulesetSummary', {
      pool: r.pool.length,
      sets: r.setCount,
      seq: t(simple ? 'editor.seq.simple' : 'editor.seq.custom'),
    });
  };

  const onImport = (text: string, file: string) => {
    const r = parseImport(text);
    if (r.kind === 'error') {
      setNotice({ tone: 'error', text: t(r.reason === 'json' ? 'editor.import.notJson' : 'editor.import.badFormat') });
      return;
    }
    if (r.kind === 'template') {
      const v = safeValidate(r.template.ruleset);
      const problems = v.ok ? v.value.filter((i) => i.severity === 'error').length : 0;
      // "Create room" must work right away: a template with broken rules is fixed in the editor first.
      if (problems) return setNotice({ tone: 'error', text: t('home.tpl.importErrors', { name: r.template.name, n: problems }) });
      const name = uniqueName(r.template.name, listTemplates().map((x) => x.name));
      const entry = saveTemplate({ ...r.template, name });
      setNotice(entry ? { tone: 'ok', text: t('home.tpl.imported', { name }) } : { tone: 'error', text: t('editor.storageFailed') });
    } else if (r.kind === 'ruleset') {
      const name = uniqueName(r.ruleset.name.trim() || file.replace(/\.json$/i, '').slice(0, 80), listRulesets().map((x) => x.name));
      const entry = saveRuleset(name, r.ruleset);
      if (!entry) return setNotice({ tone: 'error', text: t('editor.storageFailed') });
      const v = safeValidate(entry.ruleset);
      const problems = v.ok ? v.value.filter((i) => i.severity === 'error').length : 0;
      setNotice(
        v.ok && hasErrors(v.value)
          ? { tone: 'warn', text: t('home.importedWithErrors', { name, n: problems }) }
          : { tone: 'ok', text: t('home.importedRuleset', { name }) },
      );
    } else {
      const name = uniqueName(r.pool.name.trim() || file.replace(/\.json$/i, '').slice(0, 80), listPools().map((x) => x.name));
      const entry = savePool({ ...r.pool, name });
      setNotice(entry ? { tone: 'ok', text: t('home.importedPool', { name, n: r.pool.killers.length }) } : { tone: 'error', text: t('editor.storageFailed') });
    }
  };

  if (created)
    return (
      <PageShell>
        <CreatedView created={created} onAnother={reset} />
      </PageShell>
    );

  return (
    <PageShell home>
      {arrival && (
        <Notice tone="ok" className="mb-4">
          <span role="status">{arrival}</span>
        </Notice>
      )}
      <p className="mb-4 text-base text-muted sm:text-lg">{t('home.pitch')}</p>
      <RecentDrafts />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border px-3 py-2.5 text-sm sm:px-4">
        <p>
          <span className="block font-semibold">{t('home.practice.title')}</span>
          <span className="block text-xs text-muted">{t('home.practice.hint')}</span>
        </p>
        <Link to="/tutorial" className={buttonClass('secondary', 'md', 'max-sm:w-full')}>
          <IconPlay />
          {t('home.practice.action')}
        </Link>
      </div>

      <section className="pb-6">
        <ul className="grid gap-3 sm:grid-cols-2">
          {BUILT_IN_ENTRIES.map((e) => (
            <li key={e.id} className="flex min-w-0 flex-col gap-3 rounded-lg border border-border-strong bg-surface p-4">
              <div className="flex-1">
                <h2 id={`tpl-${e.id}`} className="text-lg font-bold">
                  {e.name}
                </h2>
                <p className="mt-1 text-sm text-muted">{t(BUILT_IN_TEXT[e.id]!)}</p>
                <SequenceStrip ruleset={e.template.ruleset} className="mt-3" />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" aria-describedby={`tpl-${e.id}`} onClick={() => start(e)}>
                  {t('home.new.create')}
                </Button>
                <Link
                  to={forkPath(e.id)}
                  aria-describedby={`tpl-${e.id}`}
                  title={t('home.tpl.forkHint')}
                  className={buttonClass()}
                >
                  {t('home.tpl.fork')}
                </Link>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Link to="/new" aria-describedby={hasDraft ? undefined : 'custom-room-hint'} className={buttonClass()}>
            {!hasDraft && <IconPlus />}
            {hasDraft ? t('home.continue') : t('home.customRoom')}
          </Link>
          {hasDraft && (
            <Button
              variant="ghost"
              onClick={() => {
                clearDraft(NEW_ROOM_DRAFT_KEY);
                setHasDraft(false);
              }}
            >
              {t('home.discardDraft')}
            </Button>
          )}
        </div>
        {!hasDraft && (
          <p id="custom-room-hint" className="mt-1 text-xs text-muted">{t('home.customRoomHint')}</p>
        )}
      </section>

      {/* Nothing saved yet: no empty list, and the actions for it stay out of the way. */}
      <section
        aria-labelledby={hasSaved ? 'saved-h' : undefined}
        aria-label={hasSaved ? undefined : t('home.savedTitle')}
        className="border-t border-border pt-5"
      >
        {/* Phones: the heading takes a line, and the actions stack below it from the left. */}
        <div className="mb-2 flex flex-wrap items-start gap-x-1.5 gap-y-2">
          {hasSaved ? (
            <h2 id="saved-h" className="mr-auto text-lg font-semibold max-sm:w-full">
              {t('home.savedTitle')}
            </h2>
          ) : (
            <div className="max-sm:w-full">
              <Button variant="ghost" aria-expanded={more} className="-ml-2" onClick={() => setMore((v) => !v)}>
                {t('home.more')}
                <IconDown className={cx('size-4 transition-transform', more && 'rotate-180')} />
              </Button>
            </div>
          )}
          {(hasSaved || more) && (
            <>
              <div className="max-sm:w-full">
                <Link to="/template/new" aria-describedby="new-template-hint" className={buttonClass()}>
                  <IconPlus />
                  {t('home.tpl.new')}
                </Link>
                <p id="new-template-hint" className="mt-1 text-xs text-muted">{t('home.tpl.newHint')}</p>
              </div>
              <div className={cx('flex flex-wrap gap-1.5', hasSaved && 'sm:justify-end')}>
                <Button onClick={() => setOpenLink(true)}>
                  <IconLink />
                  {t('saved.openLink')}
                </Button>
                <FileButton onText={onImport}>
                  <IconUpload />
                  {t('home.import')}
                </FileButton>
              </div>
            </>
          )}
        </div>
        {notice && (
          <Notice tone={notice.tone} className="mb-3">
            <span role="status">{notice.text}</span>
          </Notice>
        )}

        <SavedGroup title={t('home.templates')}>
          {templates.map((e) => (
            <SavedRow
              key={e.id}
              entry={e}
              summary={templateSummary(e.template)}
              date={date}
              actions={(nameId) => (
                <>
                  <Button size="sm" variant="primary" aria-describedby={nameId} onClick={() => start(e)}>
                    {t('home.new.create')}
                  </Button>
                  {e.server?.access === 'copy' ? (
                    <Link to={forkPath(e.id)} aria-describedby={nameId} title={t('home.tpl.forkHint')} className={ROW_LINK}>
                      {t('home.tpl.fork')}
                    </Link>
                  ) : (
                    <Link to={editPath(e.id)} aria-describedby={nameId} className={ROW_LINK}>
                      {t('home.tpl.edit')}
                    </Link>
                  )}
                </>
              )}
              onExport={() => downloadText(`${fileSlug(e.name, 'template')}.template.json`, templateFileJson(e.template))}
              onRemove={() => setConfirm({ kind: 'template', id: e.id, name: e.name, server: e.server?.id })}
            />
          ))}
        </SavedGroup>

        <SavedGroup title={t('home.rulesets')}>
          {rulesets.map((r) => (
            <SavedRow
              key={r.id}
              entry={r}
              summary={summary(r.ruleset)}
              date={date}
              actions={() => (
                <Link to={`/new?ruleset=${encodeURIComponent(r.id)}`} className={ROW_LINK}>
                  {t('home.openInEditor')}
                </Link>
              )}
              onExport={() => downloadText(`${fileSlug(r.name, 'ruleset')}.ruleset.json`, rulesetFileJson(r.ruleset))}
              onRemove={() => setConfirm({ kind: 'ruleset', id: r.id, name: r.name, server: r.server?.id })}
            />
          ))}
        </SavedGroup>

        <SavedGroup title={t('home.pools')}>
          {pools.map((p) => (
            <SavedRow
              key={p.id}
              entry={p}
              summary={t('home.poolSummary', { n: p.pool.killers.length, maps: countMaps(p.pool.killerMaps) })}
              date={date}
              actions={() => (
                <Link to={`/new?pool=${encodeURIComponent(p.id)}`} className={ROW_LINK}>
                  {t('saved.usePool')}
                </Link>
              )}
              onExport={() => downloadText(`${fileSlug(p.name, 'killer-pool')}.pool.json`, poolFileJson(p.pool))}
              onRemove={() => setConfirm({ kind: 'pool', id: p.id, name: p.name, server: p.server?.id })}
            />
          ))}
        </SavedGroup>
      </section>

      <section aria-labelledby="organizer-guide-h" className="mt-6 border-t border-border pt-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border px-3 py-2.5 text-sm sm:px-4">
          <div>
            <h2 id="organizer-guide-h" className="font-semibold">{t('home.organizer.title')}</h2>
            <p className="text-xs text-muted">{t('home.organizer.hint')}</p>
          </div>
          <div className="flex flex-wrap gap-2 max-sm:w-full">
            <Link to={GUIDE_PATHS.room} className={buttonClass('secondary', 'md', 'max-sm:flex-1')}>
              {t('home.organizer.room')}
            </Link>
            <Link to={guidePath('example')} className={buttonClass('secondary', 'md', 'max-sm:flex-1')}>
              {t('home.organizer.rules')}
            </Link>
            <Link to={guidePath('run')} className={buttonClass('secondary', 'md', 'max-sm:flex-1')}>
              {t('home.organizer.run')}
            </Link>
          </div>
        </div>
      </section>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={t(confirm?.server ? 'saved.forgetTitle' : 'home.deleteTitle')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              {t('btn.cancel')}
            </Button>
            <Button
              variant="dangerSoft"
              onClick={() => {
                if (confirm?.server) forgetServerItem(confirm.server);
                else if (confirm?.kind === 'ruleset') deleteRuleset(confirm.id);
                else if (confirm?.kind === 'pool') deletePool(confirm.id);
                else if (confirm?.kind === 'template') deleteTemplate(confirm.id);
                setConfirm(null);
              }}
            >
              {t(confirm?.server ? 'saved.forget' : 'editor.delete')}
            </Button>
          </>
        }
      >
        {confirm && t(confirm.server ? 'saved.forgetBody' : 'home.deleteBody', { name: confirm.name })}
      </Dialog>

      <OpenLinkDialog open={openLink} onClose={() => setOpenLink(false)} />
      {dialog}
    </PageShell>
  );
}

function SavedGroup({ title, children }: { title: string; children: ReactNode[] }) {
  if (!children.length) return null;
  return (
    <>
      <h3 className="mt-5 mb-1.5 text-sm font-semibold text-muted">{title}</h3>
      <ul className="grid gap-1.5">{children}</ul>
    </>
  );
}

/** One saved template, ruleset or killer pool: where it lives, a summary and its actions. */
function SavedRow({
  entry,
  summary,
  date,
  actions,
  onExport,
  onRemove,
}: {
  entry: SavedEntry;
  summary: string;
  date: (ms: number) => string;
  /** What it is for, given the id of the element with its name. */
  actions: (nameId: string) => ReactNode;
  onExport: () => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const nameId = useId();
  const server = entry.server;
  const linkPage = server ? `/saved/${server.id}#t=${server.token}` : null;
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2">
          <span id={nameId} className="truncate font-medium">{entry.name || '—'}</span>
          <SavedBadge entry={entry} />
        </p>
        <p className="text-xs text-muted">
          {summary} · {t('home.savedAt', { date: date(entry.savedAt) })}
          {server && <> · {t('saved.keptUntilShort', { date: date(server.expiresAt) })}</>}
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {actions(nameId)}
        {linkPage && (
          <Link
            to={linkPage}
            title={serverLinkUrl(server!)}
            className={ROW_LINK}
          >
            <IconExternal className="size-3.5" />
            {t(server!.access === 'manage' ? 'saved.manageLinks' : 'saved.openLink')}
          </Link>
        )}
        <Button size="sm" onClick={onExport}>
          <IconDownload className="size-3.5" />
          {t('editor.export')}
        </Button>
        <Button size="sm" variant="dangerSoft" onClick={onRemove}>
          <IconTrash className="size-3.5" />
          {t(server ? 'saved.forget' : 'editor.delete')}
        </Button>
      </div>
    </li>
  );
}

const SAVED_LINK_RE = /\/saved\/([A-Za-z0-9_-]{22})#t=([0-9a-f]{64})/;

/** Paste a management or copy link to open a server-saved template, ruleset or killer pool. */
function OpenLinkDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const m = SAVED_LINK_RE.exec(value.trim());
  const go = () => {
    if (!m) return;
    onClose();
    setValue('');
    navigate(`/saved/${m[1]}#t=${m[2]}`);
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('saved.openLinkTitle')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('btn.cancel')}
          </Button>
          <Button variant="primary" disabled={!m} onClick={go}>
            {t('saved.open')}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        <Field label={t('saved.linkLabel')} hint={value.trim() && !m ? t('saved.linkInvalid') : t('saved.linkHint')}>
          {({ id, describedBy }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              autoFocus
              value={value}
              invalid={!!value.trim() && !m}
              placeholder="https://…/saved/…#t=…"
              onChange={(e) => setValue(e.target.value)}
            />
          )}
        </Field>
      </form>
    </Dialog>
  );
}
