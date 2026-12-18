import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import type { CreateRoomResponse, RoomConfig, Ruleset } from '@pb/core';
import { Button, CopyField, IconExternal, Notice } from '../components/ui';
import { RoomEditor } from '../editor/RoomEditor';
import { NEW_ROOM_DRAFT_KEY, loadDraft, saveDraft, stateFromRuleset } from '../editor/model';
import { getRuleset } from '../editor/storage';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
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

/**
 * Load ?ruleset=<saved id>, or the rules of the room this page was opened from, into the editor
 * draft once, so a reload keeps later edits.
 */
function useStartFromSaved(): 'none' | 'loaded' | 'missing' {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const id = params.get('ruleset');
  const fromRoom = fromRoomOf(location.state);
  const [result] = useState<'none' | 'loaded' | 'missing'>(() => {
    if (fromRoom) {
      saveDraft(NEW_ROOM_DRAFT_KEY, stateFromRuleset(fromRoom.ruleset, fromRoom.config));
      return 'loaded';
    }
    if (!id) return 'none';
    const saved = getRuleset(id);
    if (!saved) return 'missing';
    const prev = loadDraft(NEW_ROOM_DRAFT_KEY);
    saveDraft(NEW_ROOM_DRAFT_KEY, stateFromRuleset(saved.ruleset, prev?.config, saved.editor));
    return 'loaded';
  });
  useEffect(() => {
    // Drop the query or state, so a reload doesn't load it again over later edits.
    if (id || fromRoom) navigate('/new', { replace: true, state: null });
  }, [id, fromRoom, navigate]);
  return result;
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
      {start === 'missing' && (
        <Notice tone="warn" className="mb-4">
          {t('home.new.savedMissing')}
        </Notice>
      )}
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
