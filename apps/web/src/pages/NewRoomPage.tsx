import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import type { CreateRoomResponse, RoomConfig, Ruleset } from '@pb/core';
import { Button, CopyField, IconExternal, Notice } from '../components/ui';
import { RoomEditor } from '../editor/RoomEditor';
import { NEW_ROOM_DRAFT_KEY, defaultState, loadDraft, saveDraft, stateFromRuleset } from '../editor/model';
import { getPool, getRuleset, rememberServerDoc, type SavedPool, type SavedRuleset } from '../editor/storage';
import { translateError, useI18n } from '../i18n';
import { ApiError, api } from '../lib/api';
import { PageShell } from './PageShell';

interface Created {
  response: CreateRoomResponse;
  config: RoomConfig;
}

/** Navigation state from an abandoned room: start a new room with its settings and rules. */
export interface FromRoomState {
  fromRoom: { config: RoomConfig; ruleset: Ruleset };
}

function fromRoomOf(state: unknown): FromRoomState['fromRoom'] | null {
  const f = (state as Partial<FromRoomState> | null)?.fromRoom;
  return f && typeof f === 'object' && f.config && f.ruleset ? f : null;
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
    if ('ruleset' in entry) applySavedRuleset(entry);
    else applySavedPool(entry);
    return { status: 'loaded' };
  });

  useEffect(() => {
    if (start.status !== 'loading' || !entry?.server) return;
    let live = true;
    const server = entry.server;
    api.getSaved(server.id, server.token).then(
      (doc) => {
        if (!live) return;
        const fresh = rememberServerDoc(doc, server.token) ?? entry;
        if ('ruleset' in fresh) applySavedRuleset(fresh);
        else applySavedPool(fresh);
        setStart({ status: 'loaded' });
      },
      (e: unknown) => {
        if (!live) return;
        if ('ruleset' in entry) applySavedRuleset(entry);
        else applySavedPool(entry);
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
        <p className="text-sm text-muted">{t('home.new.intro')}</p>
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
            window.scrollTo({ top: 0 });
          }}
        />
      )}
    </PageShell>
  );
}

function CreatedView({ created, onAnother }: { created: Created; onAnother: () => void }) {
  const { t } = useI18n();
  const { response, config } = created;
  const { links } = response;
  const copy = { copyLabel: t('btn.copy'), copiedLabel: t('btn.copied') };
  const staffed = config.mode === 'staffed';

  return (
    <div className="grid gap-4">
      <div>
        <p className="text-sm font-medium text-pick">✓ {t('home.new.created')}</p>
        <h1 className="mt-1 text-xl font-bold">{config.title}</h1>
        <p className="mt-1 text-sm text-muted">{t('home.new.createdIntro')}</p>
      </div>

      <section aria-labelledby="invites-h" className="grid gap-2">
        <h2 id="invites-h" className="text-base font-semibold">
          {t('home.new.invitesTitle')}
        </h2>
        {config.joinMode === 'perTeam' ? (
          <>
            {links.team1 && (
              <CopyField
                {...copy}
                accent="border-l-team1"
                label={t('home.new.teamInvite', { team: config.teamNames[0] })}
                description={t('home.new.teamInviteDesc', { team: config.teamNames[0] })}
                value={links.team1}
              />
            )}
            {links.team2 && (
              <CopyField
                {...copy}
                accent="border-l-team2"
                label={t('home.new.teamInvite', { team: config.teamNames[1] })}
                description={t('home.new.teamInviteDesc', { team: config.teamNames[1] })}
                value={links.team2}
              />
            )}
          </>
        ) : (
          links.open && <CopyField {...copy} label={t('home.new.openLink')} description={t('home.new.openLinkDesc')} value={links.open} />
        )}
      </section>

      <section aria-labelledby="manage-h" className="grid gap-2">
        <h2 id="manage-h" className="text-base font-semibold">
          {t(staffed ? 'home.new.staffTitle' : 'home.new.setupTitle')}
        </h2>
        <CopyField
          {...copy}
          accent="border-l-warn"
          label={t(staffed ? 'home.new.staffLink' : 'home.new.setupLink')}
          description={t(staffed ? 'home.new.staffLinkDesc' : 'home.new.setupLinkDesc')}
          value={links.manage}
        />
        <Notice tone="warn">{t('home.new.keepPrivate')}</Notice>
      </section>

      <p className="text-xs text-muted">{t('home.new.linksLater')}</p>

      <div className="flex flex-wrap gap-2">
        <a href={links.manage} className="inline-flex h-11 items-center gap-2 rounded-md bg-fg px-5 font-medium text-bg hover:bg-white">
          <IconExternal />
          {t('home.new.openRoom')}
        </a>
        <Button size="lg" onClick={onAnother}>
          {t('home.new.another')}
        </Button>
        <Link to="/" className="inline-flex h-11 items-center px-3 text-sm text-muted hover:text-fg">
          {t('nav.home')}
        </Link>
      </div>
    </div>
  );
}
