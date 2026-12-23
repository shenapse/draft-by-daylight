import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import type { RoomConfig, Ruleset } from '@pb/core';
import { GuideLink } from '../components/GuideLink';
import { Notice } from '../components/ui';
import { RoomEditor } from '../editor/RoomEditor';
import { NEW_ROOM_DRAFT_KEY, defaultState, loadDraft, saveDraft, stateFromRuleset } from '../editor/model';
import { getPool, getRuleset, rememberServerDoc, type SavedEntry, type SavedPool, type SavedRuleset } from '../editor/storage';
import { translateError, useI18n } from '../i18n';
import { ApiError, api } from '../lib/api';
import { CreatedView, type Created } from './CreatedView';
import { PageShell } from './PageShell';

/** Navigation state from an abandoned room or a shared result: start a new room with its rules (and settings, if given). */
export interface FromRoomState {
  fromRoom: { config?: RoomConfig; ruleset: Ruleset };
}

function fromRoomOf(state: unknown): FromRoomState['fromRoom'] | null {
  const f = (state as Partial<FromRoomState> | null)?.fromRoom;
  return f && typeof f === 'object' && f.ruleset ? f : null;
}

type Start = { status: 'none' | 'loaded' | 'missing' | 'loading' } | { status: 'fallback'; reason: string };

function applySavedRuleset(entry: SavedRuleset): void {
  const prev = loadDraft(NEW_ROOM_DRAFT_KEY);
  saveDraft(NEW_ROOM_DRAFT_KEY, { ...stateFromRuleset(entry.ruleset, prev?.config, entry.editor), source: entry.id });
}

function applySavedPool(entry: SavedPool): void {
  const prev = loadDraft(NEW_ROOM_DRAFT_KEY) ?? defaultState();
  const p = entry.pool;
  saveDraft(NEW_ROOM_DRAFT_KEY, { ...prev, ruleset: { ...prev.ruleset, pool: [...new Set(p.killers)], killerMaps: p.killerMaps ? { ...p.killerMaps } : prev.ruleset.killerMaps } });
}

function applySaved(entry: SavedEntry): void {
  if ('ruleset' in entry) applySavedRuleset(entry);
  else if ('pool' in entry) applySavedPool(entry);
}

/**
 * Load ?ruleset=<saved id> or ?pool=<saved id> (an entry of this browser's list), or the rules of the
 * room this page was opened from, into the editor draft once, so a reload keeps later edits. A
 * server-saved entry is fetched fresh first; if that fails, the copy kept in this browser is used.
 */
function useStartFromSaved(): Start {
  const { lang } = useI18n();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const rulesetId = params.get('ruleset');
  const poolId = params.get('pool');
  const fromRoom = fromRoomOf(location.state);
  const [entry] = useState(() => (rulesetId ? getRuleset(rulesetId) : poolId ? getPool(poolId) : undefined));
  const [start, setStart] = useState<Start>(() => {
    if (fromRoom) {
      saveDraft(NEW_ROOM_DRAFT_KEY, stateFromRuleset(fromRoom.ruleset, fromRoom.config));
      return { status: 'loaded' };
    }
    if (!rulesetId && !poolId) return { status: 'none' };
    if (!entry) return { status: 'missing' };
    if (entry.server) return { status: 'loading' };
    applySaved(entry);
    return { status: 'loaded' };
  });

  useEffect(() => {
    if (start.status !== 'loading' || !entry?.server) return;
    let live = true;
    const server = entry.server;
    api.getSaved(server.id, server.token).then(
      (doc) => {
        if (!live) return;
        applySaved(rememberServerDoc(doc, server.token) ?? entry);
        setStart({ status: 'loaded' });
      },
      (e: unknown) => {
        if (!live) return;
        applySaved(entry);
        setStart({ status: 'fallback', reason: translateError(lang, e instanceof ApiError ? e.code : 'unknown') });
      },
    );
    return () => {
      live = false;
    };
  }, [start.status, entry, lang]);

  useEffect(() => {
    // Drop the query or state, so a reload doesn't load it again over later edits.
    if ((rulesetId || poolId || fromRoom) && start.status !== 'loading') navigate('/new', { replace: true, state: null });
  }, [rulesetId, poolId, fromRoom, navigate, start.status]);
  return start;
}

export function NewRoomPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const start = useStartFromSaved();
  const [created, setCreated] = useState<Created | null>(null);
  const [editorKey, setEditorKey] = useState(0);

  useEffect(() => {
    document.title = `${t('home.newRoom')} · ${t('app.name')}`;
  }, [t]);

  if (created) {
    return (
      <PageShell>
        <CreatedView
          created={created}
          onAnother={() => {
            setCreated(null);
            setEditorKey((k) => k + 1);
          }}
        />
      </PageShell>
    );
  }

  return (
    <PageShell wide>
      <div className="mb-4">
        <h1 className="text-xl font-bold">{t('home.newRoom')}</h1>
        <p className="text-sm text-muted">
          {t('home.new.intro')} <GuideLink to="create-direct">{t('guide.link.create')}</GuideLink>
        </p>
      </div>
      {start.status === 'missing' && (
        <Notice tone="warn" className="mb-4">
          {t('home.new.savedMissing')}
        </Notice>
      )}
      {start.status === 'fallback' && (
        <Notice tone="warn" className="mb-4">
          {t('saved.serverFallback', { reason: start.reason })}
        </Notice>
      )}
      {start.status === 'loading' ? (
        <p className="py-10 text-center text-sm text-muted" role="status">
          {t('saved.loading')}
        </p>
      ) : (
        <RoomEditor
          key={editorKey}
          mode="create"
          draftKey={NEW_ROOM_DRAFT_KEY}
          submitLabel={t('home.new.create')}
          onCancel={() => navigate('/')}
          onSubmit={async (config, ruleset, turnstileToken) => {
            const response = await api.createRoom({ config, ruleset, turnstileToken });
            setCreated({ response, config });
          }}
        />
      )}
    </PageShell>
  );
}
