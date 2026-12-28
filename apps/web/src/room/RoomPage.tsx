import { useEffect, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import type { RoomView } from '@pb/core';
import { LangSwitch } from '../components/LangSwitch';
import { useT } from '../i18n';
import { recordRoom, roomGone } from '../lib/recent';
import { ActionAnnouncer } from './ActionAnnouncer';
import { AnnounceProvider } from './AnnounceProvider';
import { RoomProvider } from './context';
import { DraftScreen } from './DraftScreen';
import { ConnPill } from './Header';
import { Lobby } from './Lobby';
import { ToastProvider } from './toast';
import { TossReveal } from './TossReveal';
import { useRoomSounds } from './useRoomSounds';
import { useRoom, type ConnStatus, type SendFn } from './useRoom';

/** /r/:roomId — the live room for the session stored on this device. */
export function RoomPage() {
  const { roomId = '' } = useParams();
  return (
    <ToastProvider>
      <LiveRoom roomId={roomId} />
    </ToastProvider>
  );
}

function LiveRoom({ roomId }: { roomId: string }) {
  const t = useT();
  const { view, status, clockOffset, send } = useRoom(roomId);
  // The home page lists the drafts this browser took part in, as a way back.
  useEffect(() => {
    if (view) recordRoom(view);
  }, [view]);
  useEffect(() => {
    if (status !== 'connecting' && status !== 'open' && status !== 'reconnecting') roomGone(roomId);
  }, [roomId, status]);
  if (status === 'noSession') return <Notice title={t('room.noSession.title')} body={t('room.noSession.body')} />;
  if (status === 'unauthorized') return <Notice title={t('room.unauthorized.title')} body={t('room.unauthorized.body')} />;
  if (status === 'removed') return <Notice title={t('room.removed.title')} body={t('room.removed.body')} />;
  if (status === 'expired') return <Notice title={t('room.expired.title')} body={t('room.expired.body')} />;
  if (status === 'closed') return <Notice title={t('room.closed.title')} body={t('room.closed.body')} />;
  if (!view)
    return (
      <Notice title={t('room.loading')}>
        <ConnPill status={status} />
      </Notice>
    );
  return <RoomScreen view={view} send={send} status={status} clockOffset={clockOffset} />;
}

/** Renders a RoomView (live, mock or practice). */
export function RoomScreen({
  view,
  send,
  status,
  clockOffset,
  onViewResult,
  practice = false,
}: {
  view: RoomView;
  send: SendFn;
  status: ConnStatus;
  clockOffset: number;
  onViewResult?: () => void;
  /** The tutorial: its own instructions lead, so no window asks about sound alerts. */
  practice?: boolean;
}) {
  return (
    <RoomProvider view={view} send={send} status={status} clockOffset={clockOffset} onViewResult={onViewResult}>
      <AnnounceProvider>
        {view.status === 'lobby' ? <Lobby askSounds={!practice} /> : <DraftScreen />}
        <RoomEffects />
      </AnnounceProvider>
    </RoomProvider>
  );
}

/**
 * Coin toss reveal, action announcements and sound alerts. Mounted across lobby and draft, so a
 * toss made the moment the draft starts (an opening coin toss) is seen as new and revealed.
 */
function RoomEffects() {
  useRoomSounds();
  return (
    <>
      <TossReveal />
      <ActionAnnouncer />
    </>
  );
}

export function Notice({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  const t = useT();
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-3 p-6">
      <div className="flex justify-end">
        <LangSwitch />
      </div>
      <h1 className="text-xl font-semibold">{title}</h1>
      {body && <p className="text-muted">{body}</p>}
      {children}
      <Link to="/" className="text-team1 underline">
        {t('nav.home')}
      </Link>
    </main>
  );
}
