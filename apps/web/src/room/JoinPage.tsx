import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ROOM_LIMITS, type LinkInfo } from '@pb/core';
import { LangSwitch } from '../components/LangSwitch';
import { LogoMark } from '../components/ui';
import { translateError, useI18n } from '../i18n';
import { api, ApiError } from '../lib/api';
import { useHashSecret } from '../lib/hashAuth';
import { loadSession, saveSession } from '../lib/session';
import { shownTeamNames, sidePlaceholder } from '../lib/sideNames';
import { StatusScreen } from '../pages/NotFoundPage';
import { sideText } from './describe';
import { Button, TeamName } from './ui';

const NAME_KEY = 'pb.displayName';
const metaKey = (roomId: string) => `pb.sessionMeta.${roomId}`;

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* ignore */
  }
}

/** /r/:roomId/join#t=… — what the link is, a display name, then the room. */
export function JoinPage() {
  const { roomId = '' } = useParams();
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  // Follows fragment changes: a new link pasted into this tab differs only after '#'.
  const token = useHashSecret();
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(() => readStorage(NAME_KEY) ?? '');
  const [busy, setBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const existing = loadSession(roomId);
  const existingName = readStorage(metaKey(roomId));
  const [forceNew, setForceNew] = useState(false);

  useEffect(() => {
    if (!token) return;
    let off = false;
    setInfo(null);
    setError(null);
    setJoinError(null);
    api
      .linkInfo(roomId, token)
      .then((i) => !off && setInfo(i))
      .catch((e: unknown) => !off && setError(e instanceof ApiError ? e.code : 'unknown'));
    return () => {
      off = true;
    };
  }, [roomId, token]);

  useEffect(() => {
    document.title = `${info?.roomTitle ?? t('room.join.title')} — ${t('app.name')}`;
  }, [info, t]);

  const goRoom = () => navigate(`/r/${encodeURIComponent(roomId)}`, { replace: true });

  if (!token) {
    if (existing)
      return (
        <StatusScreen
          tone="info"
          title={t('room.join.continueTitle')}
          body={existingName ? t('room.join.continueAs', { name: existingName }) : undefined}
          createRoom={false}
        >
          <Button variant="primary" size="lg" onClick={goRoom}>
            {t('room.join.continue')}
          </Button>
        </StatusScreen>
      );
    return <StatusScreen title={t('room.join.noToken.title')} body={t('room.join.noToken.body')} />;
  }
  if (error) {
    // One sentence says it for a room that is not there; the others keep their own explanation.
    if (error === 'not_found') return <StatusScreen title={t('notFound.room')} />;
    const title = error === 'expired' ? t('room.expired.title') : error === 'unauthorized' ? t('room.join.invalid') : t('room.join.failed');
    const body = error === 'unauthorized' ? t('room.join.invalidBody') : error === 'expired' ? t('room.expired.body') : translateError(lang, error);
    return <StatusScreen title={title} body={body} />;
  }
  if (!info) return <StatusScreen tone={null} title={t('room.loading')} createRoom={false} />;

  const txt = { t, sideNames: info.sideNames };
  const teamNames = shownTeamNames(info.teamNames, info.sideNames, t);
  const players = info.sideNames === 'player';
  /** A team link is for a seat, so where sides go by their player's name it names the seat, not who sits there. */
  const invitedTo: [string, string] = players ? [sidePlaceholder('team1', 'player', t), sidePlaceholder('team2', 'player', t)] : teamNames;
  const kindText =
    info.kind === 'team1' || info.kind === 'team2'
      ? null
      : info.kind === 'open'
        ? sideText(txt, 'room.join.kind.open')
        : info.mode === 'staffed'
          ? t('room.join.kind.staff')
          : t('room.join.kind.setup');
  const trimmed = name.trim();
  // A finalized or abandoned room takes no newcomers: only those who already joined may look in.
  const ended = info.status === 'finalized' || info.status === 'abandoned';
  // The link both players share seats newcomers in the lobby only.
  const started = players && info.kind === 'open' && info.status !== 'lobby';
  const closed = ended || started;
  // Staff and whoever sets up the room are never named in results.
  const publicName = players && info.kind !== 'manage';

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 p-6">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
          <LogoMark className="size-4" />
          {t('app.name')}
        </span>
        <LangSwitch />
      </div>
      <div className="space-y-1">
        <p className="text-xs text-muted">{t('room.join.title')}</p>
        <h1 className="text-2xl font-semibold">{info.roomTitle}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <TeamName slot="team1" names={teamNames} />
          <span className="text-muted">vs</span>
          <TeamName slot="team2" names={teamNames} />
        </p>
      </div>
      <div className="rounded-lg border border-border bg-surface p-3 text-sm">
        {info.kind === 'team1' || info.kind === 'team2' ? (
          <p className="flex flex-wrap items-center gap-1">
            {sideText(txt, 'room.join.kind.teamPre')} <TeamName slot={info.kind} names={invitedTo} /> {t('room.join.kind.teamPost')}
          </p>
        ) : (
          <p>{kindText}</p>
        )}
        <p className="mt-1 text-muted">{sideText(txt, info.mode === 'staffed' ? 'room.mode.staffedHelp' : 'room.mode.selfServiceHelp')}</p>
        {info.status !== 'lobby' && <p className="mt-1 text-warn">{t(`room.join.status.${info.status}`)}</p>}
      </div>

      {existing && !forceNew ? (
        <div className="space-y-2 rounded-lg border border-border bg-surface p-3">
          <p className="text-sm">{existingName ? t('room.join.continueAs', { name: existingName }) : t('room.join.continueTitle')}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="lg" onClick={goRoom}>
              {t('room.join.continue')}
            </Button>
            {!closed && (
              <Button size="lg" onClick={() => setForceNew(true)}>
                {t('room.join.asNew')}
              </Button>
            )}
          </div>
        </div>
      ) : closed ? (
        <p className="text-sm text-muted" data-testid="join-closed">
          {t(ended ? 'room.join.closed' : 'room.join.started')}
        </p>
      ) : (
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!trimmed) return;
            setBusy(true);
            setJoinError(null);
            try {
              const r = await api.join(roomId, { token, name: trimmed });
              saveSession(roomId, { participantId: r.participantId, session: r.session });
              writeStorage(NAME_KEY, trimmed);
              writeStorage(metaKey(roomId), trimmed);
              goRoom();
            } catch (err) {
              const code = err instanceof ApiError ? err.code : 'unknown';
              setJoinError(
                // A full one-member team whose member is away but still inside the reconnect time.
                code === 'grace_not_elapsed'
                  ? sideText(txt, 'room.join.seatHeld')
                  : players && code === 'team_full'
                    ? t('room.join.noSeat')
                    : players && info.kind === 'open' && code === 'wrong_status'
                      ? t('room.join.started')
                      : translateError(lang, code),
              );
              setBusy(false);
            }
          }}
        >
          <label className="block space-y-1">
            <span className="text-sm font-semibold">{t('room.join.name')}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={ROOM_LIMITS.displayNameMax}
              autoFocus
              autoComplete="nickname"
              required
              aria-describedby={publicName ? 'pb-public-name' : undefined}
              className="h-11 w-full rounded-md border border-border-strong bg-bg px-3 text-base"
            />
            {!publicName && <span className="block text-xs text-muted">{t('room.join.nameHelp')}</span>}
          </label>
          {publicName && (
            <p id="pb-public-name" className="rounded-md border border-warn/50 bg-warn/10 px-3 py-2 text-sm" data-testid="public-name-notice">
              {t('room.join.nameHelp.player')}
            </p>
          )}
          {joinError && (
            <p role="alert" className="text-sm text-ban">
              {joinError}
            </p>
          )}
          <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy} disabled={!trimmed}>
            {t('room.join.submit')}
          </Button>
        </form>
      )}

      {info.kind !== 'manage' && !closed && (
        <p className="text-center text-xs text-muted">
          {t('tutorial.joinHint')}{' '}
          <Link to="/guide" target="_blank" rel="noreferrer" className="text-team1 underline" data-testid="join-guide-link">
            {t('guide.nav')}
          </Link>
          {' · '}
          <Link to="/tutorial" target="_blank" rel="noreferrer" className="text-team1 underline" data-testid="join-tutorial-link">
            {t('tutorial.nav')}
          </Link>
        </p>
      )}
    </main>
  );
}
