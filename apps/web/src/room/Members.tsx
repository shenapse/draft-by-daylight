import { useState } from 'react';
import type { InviteKind, ParticipantView, TeamSlot } from '@pb/core';
import { useT } from '../i18n';
import { serverTime, useRoomModel } from './context';
import { Button, ConfirmDialog, Dialog, fmtClock, OnlineDot, useNow } from './ui';

/**
 * Members of one side. Where sides are called after their players, the only member is shown by
 * connection state alone: the side's heading is already their name.
 */
export function SideMembers({ slot, compact }: { slot: TeamSlot; compact?: boolean }) {
  const t = useT();
  const m = useRoomModel();
  const { view } = m;
  const members = view.participants.filter((p) => p.role === 'member' && p.team === slot);
  const captainId = view.teams[slot === 'team1' ? 0 : 1].captainId;
  if (m.playerSides && !members.length)
    return (
      <p className="text-xs text-faint" data-testid={`side-empty-${slot}`}>
        {t(view.status === 'lobby' ? 'room.members.waitingPlayer' : 'room.members.noPlayer')}
      </p>
    );
  // A room switched to player names in the lobby may still have more members on a side, or no captain.
  const lone = m.playerSides && members.length === 1 && members[0]!.id === captainId;
  return <MemberList members={members} captainId={captainId} compact={compact} statusOnly={lone} />;
}

/** Members of one team (or the unassigned / staff list), with captain and connection state. */
export function MemberList({
  members,
  captainId,
  compact,
  statusOnly,
}: {
  members: ParticipantView[];
  captainId?: string | null;
  compact?: boolean;
  /** Show the connection state in words instead of the name and captain badge. */
  statusOnly?: boolean;
}) {
  const t = useT();
  const m = useRoomModel();
  const [target, setTarget] = useState<ParticipantView | null>(null);
  if (!members.length) return <p className="text-xs text-faint">{t('room.members.none')}</p>;
  return (
    <>
      <ul className={compact ? 'space-y-0.5' : 'space-y-1'}>
        {members.map((p) => {
          const isCap = p.id === captainId;
          const isMe = p.id === m.view.me.participantId;
          const actions = memberActions(m, p);
          return (
            <li key={p.id} className="flex min-w-0 items-center gap-1.5 text-sm">
              {statusOnly ? (
                <>
                  <OnlineDot online={p.connected} />
                  <span className={`text-xs ${p.connected ? 'text-muted' : 'font-semibold text-warn'}`}>{t(p.connected ? 'room.online' : 'room.offline')}</span>
                </>
              ) : (
                <>
                  <OnlineDot online={p.connected} label={t(p.connected ? 'room.online' : 'room.offline')} />
                  <span className={`min-w-0 truncate ${p.connected ? '' : 'text-muted'}`}>{p.name}</span>
                </>
              )}
              {isMe && <span className="shrink-0 text-xs text-faint">{t('room.you')}</span>}
              {isCap && !statusOnly && (
                <span className="shrink-0 rounded bg-warn/15 px-1 text-[11px] font-semibold text-warn">
                  <span aria-hidden>♛ </span>
                  {t('room.captain')}
                </span>
              )}
              {actions.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto !h-6 !px-1.5"
                  aria-label={t('room.members.actionsFor', { name: p.name })}
                  onClick={() => setTarget(p)}
                >
                  ⋯
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {target && <MemberActionsDialog p={target} onClose={() => setTarget(null)} />}
    </>
  );
}

type MemberAction = 'transfer' | 'remove';

function memberActions(m: ReturnType<typeof useRoomModel>, p: ParticipantView): MemberAction[] {
  const { view } = m;
  if (view.status === 'finalized' || view.status === 'abandoned') return [];
  const isMe = p.id === view.me.participantId;
  const out: MemberAction[] = [];
  const team = p.team ? view.teams[p.team === 'team1' ? 0 : 1] : null;
  const canTransfer = p.role === 'member' && team && team.captainId !== p.id && (m.isStaff || (m.isCaptain && m.myTeam === p.team && !isMe));
  if (canTransfer) out.push('transfer');
  if (m.isStaff && !isMe) out.push('remove');
  return out;
}

function MemberActionsDialog({ p, onClose }: { p: ParticipantView; onClose: () => void }) {
  const t = useT();
  const m = useRoomModel();
  const actions = memberActions(m, p);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  // Removal alone doesn't stop someone rejoining with the link they used; replacing it does.
  const [replaceLink, setReplaceLink] = useState(true);
  const inviteKind: InviteKind =
    p.role === 'staff' ? 'manage' : m.view.config.joinMode === 'open' || !p.team ? 'open' : p.team;
  return (
    <>
      <Dialog open={!confirmRemove} onClose={onClose} title={p.name}>
        <div className="flex flex-col gap-2">
          {actions.includes('transfer') && (
            <Button
              busy={busy}
              onClick={async () => {
                setBusy(true);
                await m.send({ type: 'transferCaptain', to: p.id });
                setBusy(false);
                onClose();
              }}
            >
              <span aria-hidden>♛</span> {t('room.members.makeCaptain')}
            </Button>
          )}
          {actions.includes('remove') && (
            <Button variant="danger" onClick={() => setConfirmRemove(true)}>
              {t('room.members.remove')}
            </Button>
          )}
        </div>
      </Dialog>
      <ConfirmDialog
        open={confirmRemove}
        onClose={onClose}
        danger
        title={t('room.members.removeTitle', { name: p.name })}
        body={
          <>
            <p>{t('room.members.removeBody')}</p>
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={replaceLink} onChange={(e) => setReplaceLink(e.target.checked)} />
              <span>{t('room.members.replaceLink')}</span>
            </label>
          </>
        }
        confirmLabel={t('room.members.remove')}
        onConfirm={async () => {
          const r = await m.send({ type: 'removeParticipant', participantId: p.id });
          if (r.ok && replaceLink) await m.send({ type: 'regenerateInvite', which: inviteKind });
        }}
      />
    </>
  );
}

/** "Claim captain" for a teammate when the team has no captain or the captain has been gone for the grace period. */
export function ClaimCaptain({ slot, banner, prominent }: { slot: TeamSlot; banner?: boolean; prominent?: boolean }) {
  const t = useT();
  const m = useRoomModel();
  const now = useNow(500);
  const [busy, setBusy] = useState(false);
  const { view } = m;
  const team = view.teams[slot === 'team1' ? 0 : 1];
  if (view.status === 'finalized' || view.status === 'abandoned' || view.me.role !== 'member' || m.myTeam !== slot || m.isCaptain) return null;
  const captainGone = team.captainId === null || team.captainDisconnectedAt !== null;
  if (!captainGone) return null;
  const left = team.captainId && team.claimableAt ? team.claimableAt - serverTime(m, now) : 0;
  const waiting = left > 0;
  if (banner) {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warn/50 bg-warn/10 px-3 py-1.5 text-xs"
      >
        <span className="font-medium text-warn">{team.captainId ? t('room.captainAway') : t('room.claim')}</span>
        <Button
          size="sm"
          variant="primary"
          busy={busy}
          disabled={waiting}
          onClick={async () => {
            setBusy(true);
            await m.send({ type: 'claimCaptain' });
            setBusy(false);
          }}
        >
          <span aria-hidden>♛</span> {waiting ? t('room.claimIn', { time: fmtClock(left) }) : t('room.claim')}
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      {team.captainId && <p className="text-xs text-warn">{t('room.captainAway')}</p>}
      <Button
        size={prominent ? 'lg' : 'sm'}
        variant="primary"
        busy={busy}
        disabled={waiting}
        className={prominent ? `max-sm:w-full sm:min-w-64 ${waiting || busy ? '' : 'pb-ready-glow'}` : 'w-full'}
        onClick={async () => {
          setBusy(true);
          await m.send({ type: 'claimCaptain' });
          setBusy(false);
        }}
      >
        <span aria-hidden>♛</span> {waiting ? t('room.claimIn', { time: fmtClock(left) }) : t('room.claim')}
      </Button>
    </div>
  );
}
