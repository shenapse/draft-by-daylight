// Room settings + ruleset editor (single page). Used by /new (create), by the room lobby (edit) and
// for room templates (template).
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { RulesetSchema, instantiateTemplate, localIsoDate, sideNamesOf, simpleExtraBans, type RoomConfig, type Ruleset, type RulesetIssue, type TeamSlot } from '@pb/core';
import {
  Button,
  ErrorBoundary,
  FileButton,
  IconDownload,
  IconSave,
  IconUpload,
  Notice,
  StatusIcon,
  cx,
  downloadText,
  fileSlug,
} from '../components/ui';
import { translateError, useI18n, type MessageKey } from '../i18n';
import { ApiError } from '../lib/api';
import { shownTeamNames } from '../lib/sideNames';
import { EditorContext, SECTION_IDS, sectionAnchor, useEditor, type EditorCtx, type SectionId } from './context';
import { issueSection } from './describe';
import {
  blockTitle,
  clearDraft,
  configIssues,
  defaultState,
  defaultTemplateState,
  effectiveRuleset,
  loadDraft,
  safePreview,
  safeValidate,
  saveDraft,
  stateFromRuleset,
  stateFromTemplate,
  templateFromState,
  trimConfig,
  tryEngine,
  type EditorState,
  type EngineResult,
} from './model';
import { IssuesSection } from './sections/IssuesSection';
import { PoolSection } from './sections/PoolSection';
import { PreviewSection } from './sections/PreviewSection';
import { ReviewSection } from './sections/ReviewSection';
import { RoomSection } from './sections/RoomSection';
import { SequenceSection } from './sections/SequenceSection';
import { SetsSection } from './sections/SetsSection';
import { TimerSection } from './sections/TimerSection';
import { SavedBadge } from './SavedBadge';
import { SaveDialog } from './SaveDialog';
import { getRuleset, getTemplate, parseImport, rulesetFileJson, rulesetNameExists, saveRuleset, templateFileJson, type SavedTemplate } from './storage';
import { TemplateSaveDialog } from './TemplateSaveDialog';

interface CommonProps {
  submitLabel: string;
  onCancel?: () => void;
  /**
   * Optional sessionStorage key: unsaved editor state is kept there so a reload doesn't lose work.
   * A stored draft takes precedence over the initial values. Cleared after a successful submit.
   */
  draftKey?: string;
}

interface RoomProps extends CommonProps {
  /** 'create' shows the Turnstile check and room mode choices; 'edit' (lobby) keeps mode fixed. */
  mode: 'create' | 'edit';
  /**
   * Omit to start blank (create mode). In edit mode, pass the room's current config: a team renamed
   * in the room meanwhile keeps its new name unless that name was also changed here.
   */
  initialConfig?: RoomConfig;
  initialRuleset?: Ruleset;
  /** Called with a valid config and ruleset. Reject (throw) to keep the editor open; show the error. */
  onSubmit: (config: RoomConfig, ruleset: Ruleset, turnstileToken: string) => Promise<void>;
}

interface TemplateProps extends CommonProps {
  mode: 'template';
  /** Omit to start blank. */
  initialState?: EditorState;
  /** The template was saved (and the save dialog is closed). `message` says where. */
  onSaved: (entry: SavedTemplate, message: string) => void;
}

export type RoomEditorProps = RoomProps | TemplateProps;

/** Many extra bans for an odd Simple set count: warn above this. */
const EXTRA_BANS_WARN = 4;

export function RoomEditor(props: RoomEditorProps) {
  const { t } = useI18n();
  return (
    <ErrorBoundary
      fallback={(err, reset) => (
        <Notice tone="error">
          <p>{t('editor.crashed')}</p>
          <pre className="mt-1 overflow-auto text-xs text-muted">{err.message}</pre>
          <Button size="sm" className="mt-2" onClick={reset}>
            {t('editor.retry')}
          </Button>
        </Notice>
      )}
    >
      <EditorInner {...props} />
    </ErrorBoundary>
  );
}

function initialState(p: RoomEditorProps): EditorState {
  if (p.draftKey) {
    const d = loadDraft(p.draftKey);
    if (d) return p.mode === 'edit' && p.initialConfig ? { ...d, config: { ...d.config, mode: p.initialConfig.mode } } : d;
  }
  if (p.mode === 'template') return p.initialState ?? defaultTemplateState();
  if (p.initialRuleset) return stateFromRuleset(p.initialRuleset, p.initialConfig);
  const s = defaultState();
  return p.initialConfig ? { ...s, config: p.initialConfig } : s;
}

function EditorInner(props: RoomEditorProps) {
  const { t, lang } = useI18n();
  const { mode } = props;
  const [initial] = useState<EditorState>(() => initialState(props));
  const [state, setState] = useState<EditorState>(initial);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const savedTemplate = useRef<{ entry: SavedTemplate; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const done = useRef(false);

  // ---- persistence of unsaved work
  const { draftKey } = props;
  useEffect(() => {
    // A template merely opened is not unsaved work: next time its latest version should show.
    if (!draftKey || done.current || (mode === 'template' && state === initial)) return;
    const h = setTimeout(() => !done.current && saveDraft(draftKey, state), 250);
    return () => clearTimeout(h);
  }, [state, draftKey, mode, initial]);

  // ---- names changed in the room while this is open: follow them in the fields not edited here
  const live = mode === 'edit' ? props.initialConfig?.teamNames : undefined;
  const [live1, live2] = live ?? [];
  const syncedNames = useRef(live);
  useEffect(() => {
    const prev = syncedNames.current;
    if (!prev || live1 === undefined || live2 === undefined || (prev[0] === live1 && prev[1] === live2)) return;
    syncedNames.current = [live1, live2];
    setState((s) => {
      const [a, b] = s.config.teamNames;
      return { ...s, config: { ...s.config, teamNames: [a.trim() === prev[0] ? live1 : a, b.trim() === prev[1] ? live2 : b] } };
    });
  }, [live1, live2]);

  // ---- derived
  const eff = useMemo(() => effectiveRuleset(state), [state]);
  const ruleset = eff.ruleset;
  const validation: EngineResult<RulesetIssue[]> = useMemo(() => safeValidate(ruleset), [ruleset]);
  const preview = useMemo(() => safePreview(ruleset), [ruleset]);

  const issues: RulesetIssue[] = useMemo(() => {
    let list: RulesetIssue[];
    if (validation.ok) list = [...validation.value];
    else {
      // Engine unavailable: at least check the schema (the server validates fully).
      const r = RulesetSchema.safeParse(ruleset);
      list = r.success
        ? []
        : r.error.issues.map((i) => ({ code: 'invalid_schema' as const, severity: 'error' as const, params: { path: i.path.join('.'), message: i.message } }));
    }
    if (state.seq === 'simple' && state.simple.setCount % 2 === 1) {
      const extra = tryEngine(() => simpleExtraBans({ ...state.simple, poolSize: ruleset.pool.length }));
      if (extra.ok && extra.value > EXTRA_BANS_WARN)
        list.push({ code: 'many_extra_bans', severity: 'warning', params: { extra: extra.value, suggest: ruleset.pool.length - extra.value } });
    }
    return list;
  }, [validation, ruleset, state.seq, state.simple]);

  const roomIssues = useMemo(() => {
    const all = configIssues(state.config);
    return mode === 'template' ? all.filter((i) => i.field !== 'title') : all;
  }, [state.config, mode]);
  const ruleErrors = issues.filter((i) => i.severity === 'error').length;
  const errors = ruleErrors + roomIssues.filter((i) => i.severity === 'error').length;
  const canSaveTemplate = validation.ok && ruleErrors === 0 && !roomIssues.some((i) => i.severity === 'error' && i.field !== 'title');
  const warnings = issues.length + roomIssues.length - errors;

  // ---- context
  const update = useCallback((f: (s: EditorState) => EditorState) => setState(f), []);
  const updateRuleset = useCallback((f: (r: Ruleset) => Ruleset) => setState((s) => ({ ...s, ruleset: f(s.ruleset) })), []);
  const teamName = useCallback(
    (slot: TeamSlot) => shownTeamNames(trimConfig(state.config).teamNames, sideNamesOf(state.config), t)[slot === 'team1' ? 0 : 1],
    [state.config, t],
  );
  const blockName = useCallback((id: string) => blockTitle(ruleset.blocks, id, t), [ruleset.blocks, t]);

  const reveal = useCallback((anchor: string, fallback: SectionId) => {
    const el = document.getElementById(anchor) ?? document.getElementById(sectionAnchor(fallback));
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
    const cls = ['ring-2', 'ring-warn', 'ring-offset-2', 'ring-offset-bg'];
    el.classList.add(...cls);
    setTimeout(() => el.classList.remove(...cls), 1800);
  }, []);

  const ctx: EditorCtx = useMemo(
    () => ({
      mode,
      state,
      update,
      updateRuleset,
      ruleset,
      built: eff.built,
      validation,
      preview,
      roomIssues,
      canSaveTemplate,
      teamName,
      blockName,
      issuesAt: (blockId, stepIndex) => issues.filter((i) => i.blockId === blockId && i.stepIndex === stepIndex),
      issuesAtSet: (setIndex) => issues.filter((i) => i.setIndex === setIndex && i.blockId === undefined),
      reveal,
    }),
    [mode, state, update, updateRuleset, ruleset, eff.built, validation, preview, roomIssues, canSaveTemplate, teamName, blockName, issues, reveal],
  );

  // ---- per-section counts for the navigation
  const counts = useMemo(() => {
    const c: Record<SectionId, { e: number; w: number }> = Object.fromEntries(SECTION_IDS.map((s) => [s, { e: 0, w: 0 }])) as Record<
      SectionId,
      { e: number; w: number }
    >;
    for (const i of issues) c[issueSection(i)][i.severity === 'error' ? 'e' : 'w']++;
    for (const i of roomIssues) c.room[i.severity === 'error' ? 'e' : 'w']++;
    return c;
  }, [issues, roomIssues]);

  // ---- submit
  const submit = async (token: string) => {
    if (props.mode === 'template') return setSavingTemplate(true);
    setSubmitting(true);
    setSubmitError(null);
    try {
      await props.onSubmit(trimConfig(state.config), structuredClone(ruleset), token);
      done.current = true;
      if (draftKey) clearDraft(draftKey);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : e instanceof Error ? e.message : 'unknown';
      setSubmitError(translateError(lang, code));
      setTurnstileReset((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <EditorContext.Provider value={ctx}>
      <div className="lg:grid lg:grid-cols-[12.5rem_minmax(0,1fr)] lg:gap-6">
        <SectionNav counts={counts} errors={errors} warnings={warnings} />
        <div className="grid min-w-0 gap-4">
          {mode === 'template' ? <TemplateToolbar /> : <RulesetToolbar />}
          <RoomSection />
          <PoolSection />
          <SequenceSection />
          <SetsSection />
          <TimerSection />
          <PreviewSection />
          <IssuesSection issues={issues} />
          <ReviewSection
            errors={errors}
            warnings={warnings}
            submitLabel={props.submitLabel}
            submitting={submitting}
            submitError={submitError}
            turnstileReset={turnstileReset}
            onSubmit={submit}
            onCancel={props.onCancel}
          />
          {props.mode === 'template' && (
            <TemplateSaveDialog
              open={savingTemplate}
              onSaved={(entry, message) => {
                savedTemplate.current = { entry, message };
                done.current = true;
                if (draftKey) clearDraft(draftKey);
              }}
              onClose={() => {
                setSavingTemplate(false);
                // A server save first shows its links: leave only once the dialog is closed.
                const saved = savedTemplate.current;
                savedTemplate.current = null;
                if (saved) props.onSaved(saved.entry, saved.message);
              }}
            />
          )}
        </div>
      </div>
    </EditorContext.Provider>
  );
}

// ----------------------------------------------------------------------------- navigation

function SectionNav({ counts, errors, warnings }: { counts: Record<SectionId, { e: number; w: number }>; errors: number; warnings: number }) {
  const { t } = useI18n();
  const { reveal, mode } = useEditor();
  const label = (s: SectionId) => t(s === 'review' && mode === 'template' ? 'editor.template.review' : (`editor.sec.${s}` as MessageKey));
  const [active, setActive] = useState<SectionId>('room');
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const els = SECTION_IDS.map((s) => document.getElementById(sectionAnchor(s))).filter((x): x is HTMLElement => !!x);
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vis) setActive(vis.target.id.replace('ed-sec-', '') as SectionId);
      },
      { rootMargin: '-20% 0px -60% 0px' },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);

  const go = (s: SectionId) => {
    reveal(sectionAnchor(s), s);
    if (detailsRef.current) detailsRef.current.open = false;
  };

  const summary = (
    <span className="flex items-center gap-1.5 text-xs">
      <StatusIcon tone={errors ? 'error' : warnings ? 'warn' : 'ok'} className="size-3.5" />
      {t('editor.issues.count', { errors, warnings })}
    </span>
  );

  const list = (
    <ul className="grid gap-0.5">
      {SECTION_IDS.map((s) => {
        const c = counts[s];
        return (
          <li key={s}>
            <button
              type="button"
              aria-current={active === s ? 'location' : undefined}
              onClick={() => go(s)}
              className={cx(
                'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm',
                active === s ? 'bg-surface-2 font-medium text-fg' : 'text-muted hover:bg-surface hover:text-fg',
              )}
            >
              <span>{label(s)}</span>
              {(c.e > 0 || c.w > 0) && (
                <span className="flex items-center gap-1 text-xs tabular-nums">
                  <StatusIcon tone={c.e ? 'error' : 'warn'} className="size-3.5" />
                  <span className={c.e ? 'text-ban' : 'text-warn'}>{c.e || c.w}</span>
                  <span className="sr-only">{t('editor.issues.count', { errors: c.e, warnings: c.w })}</span>
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      {/* Desktop: always visible. */}
      <nav aria-label={t('editor.nav')} className="sticky top-4 hidden self-start lg:block">
        <div className="mb-2 px-2">{summary}</div>
        {list}
      </nav>
      {/* Mobile: collapsible, stays at the top. */}
      <nav aria-label={t('editor.nav')} className="sticky top-0 z-20 -mx-3 mb-3 border-b border-border bg-bg/95 px-3 py-1.5 backdrop-blur lg:hidden">
        <details ref={detailsRef} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1 text-sm font-medium select-none">
            <span>
              {t('editor.nav')}: <span className="text-muted">{label(active)}</span>
            </span>
            <span className="flex items-center gap-2">
              {summary}
              <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-180">
                ▾
              </span>
            </span>
          </summary>
          <div className="pt-1 pb-2">{list}</div>
        </details>
      </nav>
    </>
  );
}

// ----------------------------------------------------------------------------- save / export / import

type ToolbarNotice = { tone: 'ok' | 'error'; text: string; undo?: EditorState };

/** Loading a file into the editor, with the notice (and undo) that follows. */
function useImport() {
  const { t } = useI18n();
  const { mode, state, update } = useEditor();
  const [notice, setNotice] = useState<ToolbarNotice | null>(null);

  const onText = (text: string) => {
    const r = parseImport(text);
    if (r.kind === 'error') {
      setNotice({ tone: 'error', text: t(r.reason === 'json' ? 'editor.import.notJson' : 'editor.import.badFormat') });
      return;
    }
    const prev = state;
    if (r.kind === 'ruleset') {
      update((s) => ({ ...stateFromRuleset(r.ruleset, s.config), ...ownTemplate(s) }));
      setNotice({ tone: 'ok', text: t('editor.import.rulesetOk', { name: r.ruleset.name || '—' }), undo: prev });
    } else if (r.kind === 'pool') {
      update((s) => ({ ...s, ruleset: { ...s.ruleset, pool: [...new Set(r.pool.killers)], killerMaps: r.pool.killerMaps ?? s.ruleset.killerMaps } }));
      setNotice({ tone: 'ok', text: t('editor.pool.loaded', { name: r.pool.name || '—' }), undo: prev });
    } else {
      const { name } = r.template;
      if (mode === 'template') {
        update((s) => {
          // Still the same saved template, now with the file's contents.
          const next = stateFromTemplate(r.template, s.template?.name || name);
          return { ...next, ...(s.source ? { source: s.source } : {}) };
        });
      } else if (mode === 'create') {
        const room = instantiateTemplate(r.template, localIsoDate(new Date()));
        update(() => stateFromRuleset(room.ruleset, room.config));
      } else update((s) => stateFromRuleset(r.template.ruleset, s.config));
      setNotice({ tone: 'ok', text: t(mode === 'edit' ? 'editor.import.templateRulesOk' : 'editor.import.templateOk', { name }), undo: prev });
    }
  };

  const undo = (to: EditorState) => {
    // In the lobby an import never touches the room settings, so undoing it must not either.
    update((s) => (mode === 'edit' ? { ...to, config: s.config } : to));
    setNotice(null);
  };
  return { onText, notice, setNotice, undo };
}

/** What makes the state a certain saved template: kept when its rules are replaced. */
const ownTemplate = (s: EditorState): Partial<EditorState> => (s.template ? { template: s.template, ...(s.source ? { source: s.source } : {}) } : {});

function ImportNotice({ notice, undo }: { notice: ToolbarNotice; undo: (to: EditorState) => void }) {
  const { t } = useI18n();
  return (
    <Notice tone={notice.tone} className="mt-2">
      <span className="mr-2" role={notice.tone === 'error' ? 'alert' : 'status'}>
        {notice.text}
      </span>
      {notice.undo && (
        <Button size="sm" variant="ghost" onClick={() => undo(notice.undo!)}>
          {t('editor.undo')}
        </Button>
      )}
    </Notice>
  );
}

function RulesetToolbar() {
  const { t } = useI18n();
  const { mode, state, update, ruleset, canSaveTemplate } = useEditor();
  const [saving, setSaving] = useState<'ruleset' | 'template' | null>(null);
  const { onText, notice, setNotice, undo } = useImport();
  const templateHintId = useId();
  const linked = state.source ? getRuleset(state.source) : undefined;
  const editorHint = { seq: state.seq, simple: state.simple };

  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
          <span>
            <span className="text-muted">{t('editor.toolbar.ruleset')}: </span>
            <span className="font-medium">{state.ruleset.name.trim() || t('editor.toolbar.unsaved')}</span>
          </span>
          {linked && <SavedBadge entry={linked} />}
        </p>
        <Button size="sm" onClick={() => setSaving('ruleset')}>
          <IconSave className="size-3.5" />
          {t('editor.toolbar.save')}
        </Button>
        {mode === 'create' && (
          <Button size="sm" disabled={!canSaveTemplate} aria-describedby={templateHintId} onClick={() => setSaving('template')}>
            <IconSave className="size-3.5" />
            {t('editor.toolbar.saveTemplate')}
          </Button>
        )}
        <Button size="sm" onClick={() => downloadText(`${fileSlug(ruleset.name || state.config.title, 'ruleset')}.ruleset.json`, rulesetFileJson(ruleset))}>
          <IconDownload className="size-3.5" />
          {t('editor.export')}
        </Button>
        <FileButton size="sm" onText={onText}>
          <IconUpload className="size-3.5" />
          {t('editor.import')}
        </FileButton>
      </div>
      <p className="mt-1 text-xs text-faint">{t('editor.toolbar.hint')}</p>
      {mode === 'create' && (
        <p id={templateHintId} className="mt-0.5 text-xs text-faint">
          {t(canSaveTemplate ? 'editor.toolbar.templateHint' : 'editor.toolbar.templateBlocked')}
        </p>
      )}
      {notice && <ImportNotice notice={notice} undo={undo} />}
      <SaveDialog
        open={saving === 'ruleset'}
        onClose={() => setSaving(null)}
        kind="ruleset"
        initialName={state.ruleset.name || state.config.title}
        linked={linked}
        content={(name) => ({ kind: 'ruleset', ruleset: { ...structuredClone(ruleset), name }, editor: editorHint })}
        saveLocal={(name) => saveRuleset(name, ruleset, editorHint)}
        localNameExists={rulesetNameExists}
        onSaved={(entry, text) => {
          update((s) => ({ ...s, source: entry.id, ruleset: { ...s.ruleset, name: entry.name } }));
          setNotice({ tone: 'ok', text });
        }}
      />
      {mode === 'create' && (
        <TemplateSaveDialog open={saving === 'template'} onClose={() => setSaving(null)} onSaved={(_, text) => setNotice({ tone: 'ok', text })} />
      )}
    </div>
  );
}

function TemplateToolbar() {
  const { t } = useI18n();
  const { state, ruleset, canSaveTemplate } = useEditor();
  const { onText, notice, undo } = useImport();
  const name = state.template?.name || state.config.title.trim();
  const linked = state.source ? getTemplate(state.source) : undefined;

  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
          <span>
            <span className="text-muted">{t('saved.kind.template')}: </span>
            <span className="font-medium">{linked?.name ?? t('editor.toolbar.unsaved')}</span>
          </span>
          {linked && <SavedBadge entry={linked} />}
        </p>
        <Button
          size="sm"
          disabled={!canSaveTemplate}
          onClick={() => {
            const file = templateFromState(state, ruleset, name || t('saved.kind.template'), state.template?.appendDate ?? true);
            downloadText(`${fileSlug(file.name, 'template')}.template.json`, templateFileJson(file));
          }}
        >
          <IconDownload className="size-3.5" />
          {t('editor.export')}
        </Button>
        <FileButton size="sm" onText={onText}>
          <IconUpload className="size-3.5" />
          {t('editor.import')}
        </FileButton>
      </div>
      <p className="mt-1 text-xs text-faint">{t('editor.template.toolbarHint')}</p>
      {notice && <ImportNotice notice={notice} undo={undo} />}
    </div>
  );
}
