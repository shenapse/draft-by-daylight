import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { LIMITS } from '@pb/core';
import { GuideLink } from '../components/GuideLink';
import { Button, Notice } from '../components/ui';
import { RoomEditor } from '../editor/RoomEditor';
import { clearDraft, defaultTemplateState, loadDraft, stateFromTemplate, templateDraftKey, type EditorState } from '../editor/model';
import { BUILT_IN_ENTRIES, findTemplate, getTemplate, type SavedTemplate } from '../editor/storage';
import { guidePath } from '../guide/anchors';
import { translateError, useI18n, type TFn } from '../i18n';
import type { HomeState } from './HomePage';
import { PageShell } from './PageShell';
import { forkPath, latestTemplate, type GuideHandoff } from './templates';

/** /template/new (optionally ?from=<built-in or saved id>, to start from a copy, or ?guide=<id>, from an example of the organizer guide) and /template/:id (change a saved one). */
export function TemplatePage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const from = params.get('from');
  const guide = params.get('guide');
  // Built-in and read-only templates cannot be changed: make one's own copy instead.
  if (id && (BUILT_IN_ENTRIES.some((x) => x.id === id) || getTemplate(id)?.server?.access === 'copy')) return <Navigate to={forkPath(id)} replace />;
  const subject = id ? `id.${id}` : from ? `from.${from}` : guide ? `guide.${guide}` : 'new';
  return <TemplateEditor key={subject} draftKey={templateDraftKey(subject)} editId={id} from={from} guide={!id && !from && guide !== null} />;
}

/** "Name (copy)", shortened if it would be too long. */
function copyName(t: TFn, name: string): string {
  const room = LIMITS.nameMax - t('editor.template.copyName', { name: '' }).length;
  return t('editor.template.copyName', { name: name.slice(0, room).trimEnd() });
}

type Start =
  | { s: 'loading' }
  | { s: 'missing' }
  /** `state` undefined: the unsaved work of this tab, or a blank template. */
  | { s: 'ready'; state?: EditorState; restored?: boolean; failure?: string | null };

function TemplateEditor({ draftKey, editId, from, guide }: { draftKey: string; editId?: string; from: string | null; guide: boolean }) {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const sourceId = editId ?? from;

  const stateOf = (e: SavedTemplate) => stateFromTemplate(e.template, editId ? e.name : copyName(t, e.name), e.editor, editId ? e.id : undefined);
  const begin = (): Start => {
    if (loadDraft(draftKey)) return { s: 'ready', restored: true };
    if (guide) {
      const state = (location.state as GuideHandoff | null)?.fromGuide;
      // The address alone, opened elsewhere: the example did not come with it.
      return state ? { s: 'ready', state } : { s: 'missing' };
    }
    if (!sourceId) return { s: 'ready', state: defaultTemplateState() };
    const entry = findTemplate(sourceId);
    if (!entry) return { s: 'missing' };
    return entry.server ? { s: 'loading' } : { s: 'ready', state: stateOf(entry) };
  };
  const [start, setStart] = useState<Start>(begin);
  const [editorKey, setEditorKey] = useState(0);
  const title = t(editId ? 'home.tpl.editTitle' : 'home.tpl.new');

  // Often opened from far down a list.
  useEffect(() => {
    window.scrollTo({ top: 0 }); // returns a promise in newer browsers: not a cleanup function
  }, []);

  useEffect(() => {
    document.title = `${title} · ${t('app.name')}`;
  }, [title, t]);

  useEffect(() => {
    if (start.s !== 'loading' || !sourceId) return;
    const entry = findTemplate(sourceId);
    if (!entry) return setStart({ s: 'missing' });
    let live = true;
    void latestTemplate(entry).then((l) => live && setStart({ s: 'ready', state: stateOf(l.entry), failure: l.failure }));
    return () => {
      live = false;
    };
  }, [start.s, sourceId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (start.s === 'missing')
    return (
      <PageShell>
        <div className="py-8">
          <h1 className="text-xl font-bold">{t('home.tpl.missingTitle')}</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">{t(guide ? 'home.tpl.guideMissing' : 'home.tpl.missingBody')}</p>
          {guide && (
            <>
              <Link to={guidePath('simple-try')} className="mt-4 mr-4 inline-block text-sm text-muted underline hover:text-fg">
                {t('guide.link.create')}
              </Link>
              <Link to={guidePath('example')} className="mt-4 mr-4 inline-block text-sm text-muted underline hover:text-fg">
                {t('home.organizer.rules')}
              </Link>
            </>
          )}
          <Link to="/" className="mt-4 inline-block text-sm text-muted underline hover:text-fg">
            {t('nav.home')}
          </Link>
        </div>
      </PageShell>
    );

  return (
    <PageShell wide>
      <div className="mb-4">
        <h1 className="text-xl font-bold">{title}</h1>
        <p className="text-sm text-muted">
          {t(editId ? 'home.tpl.editIntro' : from ? 'home.tpl.forkIntro' : guide ? 'home.tpl.guideIntro' : 'home.tpl.newIntro')}{' '}
          <GuideLink to="create-custom">{t('guide.link.create')}</GuideLink>
        </p>
      </div>
      {start.s === 'loading' ? (
        <p className="py-10 text-center text-sm text-muted" role="status">
          {t('saved.loading')}
        </p>
      ) : (
        <>
          {start.restored && (
            <Notice className="mb-4">
              <span className="mr-2" role="status">
                {t('home.tpl.restored')}
              </span>
              <Button
                size="sm"
                onClick={() => {
                  clearDraft(draftKey);
                  setStart(begin());
                  setEditorKey((k) => k + 1);
                }}
              >
                {t('home.tpl.discardChanges')}
              </Button>
            </Notice>
          )}
          {start.failure && (
            <Notice tone="warn" className="mb-4">
              {t('saved.serverFallback', { reason: translateError(lang, start.failure) })}
            </Notice>
          )}
          <RoomEditor
            key={editorKey}
            mode="template"
            draftKey={draftKey}
            initialState={start.state}
            submitLabel={t('home.tpl.save')}
            onCancel={() => navigate('/')}
            onSaved={(_, message) => {
              const state: HomeState = { notice: message };
              navigate('/', { state });
            }}
          />
        </>
      )}
    </PageShell>
  );
}
