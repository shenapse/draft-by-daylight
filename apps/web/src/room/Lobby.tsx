import { useState } from 'react';
import { teamMemberLimit, type RoomView, type TeamSlot } from '@pb/core';
import { RoomEditor } from '../editor/RoomEditor';
import { translateError, useI18n } from '../i18n';
import { serverTime, useRoomModel } from './context';
import { RoomHeader, RulesView } from './Header';
import { ClaimCaptain, MemberList } from './Members';
import { SetsRow } from './SetsPanel';
import { LinksPanel } from './StaffPanel';
import { Button, ConfirmDialog, Dialog, fmtClock, TeamName, teamIdx, useNow } from './ui';

export function Lobby() {
  const { t } = useI18n();
  const m = useRoomModel();
  const { view } = m;
  const staffed = view.config.mode === 'staffed';
  const unassigned = view.participants.filter((p) => p.role === 'member' && !p.team);
  const staff = view.participants.filter((p) => p.role !== 'member');
  return (
    <div className="flex min-h-dvh flex-col" data-testid="room-screen" data-status={view.status} data-revision={view.revision}>
      <RoomHeader />
      <main className="mx-auto w-full max-w-6xl space-y-3 p-3">
        <section className="rounded-lg border border-border bg-surface p-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-lg font-semibold">{t('room.lobby.title')}</h2>
            <span className="rounded border border-border-strong px-1.5 py-0.5 text-xs font-semibold">
              {t(staffed ? 'room.mode.staffed' : 'room.mode.selfService')}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted">{t(staffed ? 'room.mode.staffedHelp' : 'room.mode.selfServiceHelp')}</p>
          <p className="mt-1 text-sm text-muted">
            {t(view.config.startMode === 'staff' ? 'room.lobby.startStaff' : 'room.lobby.startAuto')} {t('room.lobby.editClears')}
          </p>
        </section>

        <MyStatus />

        <div className="grid gap-3 md:grid-cols-2">
          <TeamCard slot="team1" />
          <TeamCard slot="team2" />
        </div>

        {(unassigned.length > 0 || staff.length > 0) && (
          <div className="grid gap-3 md:grid-cols-2">
            {unassigned.length > 0 && (
              <section className="rounded-lg border border-border bg-surface p-3">
                <h3 className="mb-1 text-sm font-semibold">{t('room.noTeamYet')}</h3>
                <MemberList members={unassigned} />
              </section>
            )}
            {staff.length > 0 && (
              <section className="rounded-lg border border-border bg-surface p-3">
                <h3 className="mb-1 text-sm font-semibold">{t('room.staffList')}</h3>
                <MemberList members={staff} />
              </section>
            )}
          </div>
        )}

        {m.canManage && <ManageCard />}

        <section className="rounded-lg border border-border bg-surface p-3">
          <h3 className="mb-2 text-sm font-semibold">{t('room.sets')}</h3>
          <SetsRow sets={null} d={m.d} roster={m.roster} setCount={view.ruleset.setCount} sides={view.ruleset.sides} large />
        </section>
        <details className="rounded-lg border border-border bg-surface p-3">
          <summary className="cursor-pointer text-sm font-semibold">{t('room.rules')}</summary>
          <div className="mt-2 text-sm">
            <RulesView d={m.d} ruleset={view.ruleset} roster={m.roster} title={view.config.title} />
          </div>
        </details>
      </main>
    </div>
  );
}

function MyStatus() {
  const { t } = useI18n();
  const m = useRoomModel();
  const { view } = m;
  const [busy, setBusy] = useState(false);
  const now = useNow(500);
  const run = async (cmd: Parameters<typeof m.send>[0]) => {
    setBusy(true);
    await m.send(cmd);
    setBusy(false);
  };
  if (view.me.role !== 'member') return null;
  if (!m.myTeam)
    return (
      <section className="rounded-lg border border-warn/50 bg-surface p-3">
        <h3 className="text-sm font-semibold">{t('room.lobby.chooseTeam')}</h3>
        <div className="mt-2 flex flex-wrap gap-2">
          {(['team1', 'team2'] as const).map((s) => {
            const full = isTeamFull(view, s);
            const team = m.teamNames[teamIdx(s)];
            // A full one-member team whose member is away: its seat opens after the reconnect time.
            const opensAt = full && teamMemberLimit(view.config) === 1 ? view.teams[teamIdx(s)].claimableAt : null;
            const left = opensAt === null ? 0 : opensAt - serverTime(m, now);
            const label =
              opensAt !== null
                ? left > 0
                  ? t('room.lobby.takeOverIn', { team, time: fmtClock(left) })
                  : t('room.lobby.takeOver', { team })
                : `${t('room.lobby.join', { team })}${full ? ` (${t('room.lobby.teamFull')})` : ''}`;
            return (
              <Button
                key={s}
                size="lg"
                variant={s}
                busy={busy}
                disabled={full && (opensAt === null || left > 0)}
                onClick={() => run({ type: 'chooseTeam', team: s })}
              >
                {label}
              </Button>
            );
          })}
        </div>
      </section>
    );
  const team = view.teams[teamIdx(m.myTeam)];
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-3">
      <span className="text-sm">
        {t('room.lobby.youAreIn')} <TeamName slot={m.myTeam} names={m.teamNames} className="align-middle" />
      </span>
      {m.isCaptain ? (
        <>
          <span className="text-sm text-muted">{t('room.lobby.youAreCaptain')}</span>
          <Button
            size="lg"
            variant={team.ready ? 'secondary' : 'primary'}
            className="ml-auto max-sm:w-full"
            busy={busy}
            aria-pressed={team.ready}
            onClick={() => run({ type: 'setReady', ready: !team.ready })}
          >
            {team.ready ? `✓ ${t('room.lobby.readyOn')}` : t('room.lobby.readyOff')}
          </Button>
        </>
      ) : (
        <span className="text-sm text-muted">{team.captainId ? t('room.lobby.captainWillReady') : t('room.lobby.noCaptain')}</span>
      )}
    </section>
  );
}

function isTeamFull(view: RoomView, slot: TeamSlot): boolean {
  const limit = teamMemberLimit(view.config);
  return limit !== null && view.participants.filter((p) => p.role === 'member' && p.team === slot).length >= limit;
}

function TeamCard({ slot }: { slot: TeamSlot }) {
  const { t } = useI18n();
  const m = useRoomModel();
  const { view } = m;
  const team = view.teams[teamIdx(slot)];
  const members = view.participants.filter((p) => p.role === 'member' && p.team === slot);
  const limit = teamMemberLimit(view.config);
  const canSwitch = view.config.joinMode === 'open' && view.me.role === 'member' && m.myTeam && m.myTeam !== slot && !isTeamFull(view, slot);
  return (
    <section
      aria-label={team.name}
      className={`space-y-2 rounded-lg border-2 bg-surface p-3 ${slot === 'team1' ? 'border-team1/50' : 'border-team2/50'}`}
    >
      <div className="flex items-center gap-2">
        <TeamName slot={slot} names={m.teamNames} className="text-lg" />
        <span
          className={`ml-auto rounded px-2 py-0.5 text-xs font-semibold ${team.ready ? 'bg-pick/20 text-pick' : 'bg-surface-3 text-muted'}`}
        >
          {team.ready ? `✓ ${t('room.ready')}` : `… ${t('room.notReady')}`}
        </span>
      </div>
      <p className="text-xs text-muted">
        {limit === null ? t('room.lobby.memberCount', { n: members.length }) : t('room.lobby.memberCountMax', { n: members.length, max: limit })}
        {limit !== null && members.length >= limit && <span className="ml-1.5 font-semibold text-warn">{t('room.lobby.teamFull')}</span>}
      </p>
      <MemberList members={members} captainId={team.captainId} />
      <ClaimCaptain slot={slot} />
      {canSwitch && (
        <Button size="sm" onClick={() => m.send({ type: 'chooseTeam', team: slot })}>
          {t('room.lobby.switch', { team: team.name })}
        </Button>
      )}
    </section>
  );
}

function ManageCard() {
  const { t, lang } = useI18n();
  const m = useRoomModel();
  const { view } = m;
  const [edit, setEdit] = useState(false);
  const [force, setForce] = useState(false);
  const [busy, setBusy] = useState(false);
  const bothReady = view.teams[0].ready && view.teams[1].ready;
  return (
    <section className="space-y-3 rounded-lg border border-warn/40 bg-surface p-3">
      <h3 className="text-sm font-semibold text-warn">{t(m.isStaff ? 'room.staff.title' : 'room.lobby.setup')}</h3>
      <div className="flex flex-wrap gap-2">
        {m.isStaff && (
          <Button
            size="lg"
            variant="primary"
            busy={busy}
            onClick={async () => {
              if (!bothReady) return setForce(true);
              setBusy(true);
              await m.send({ type: 'start' });
              setBusy(false);
            }}
          >
            ▶ {bothReady ? t('room.lobby.start') : t('room.lobby.forceStart')}
          </Button>
        )}
        <Button size="lg" onClick={() => setEdit(true)}>
          ✎ {t('room.lobby.editRules')}
        </Button>
      </div>
      {m.isStaff && !bothReady && <p className="text-xs text-muted">{t('room.lobby.notReadyHint')}</p>}
      {view.links && (
        <div>
          <h4 className="mb-1 text-xs font-semibold text-muted">{t('room.links.title')}</h4>
          <LinksPanel links={view.links} />
        </div>
      )}
      <ConfirmDialog
        open={force}
        onClose={() => setForce(false)}
        danger
        title={t('room.lobby.forceStart')}
        body={
          <>
            <p>⚠ {t('room.lobby.forceBody')}</p>
            <p className="text-muted">{t('room.lobby.forceLogged')}</p>
          </>
        }
        confirmLabel={t('room.lobby.forceStart')}
        onConfirm={() => m.send({ type: 'start', force: true })}
      />
      <Dialog open={edit} onClose={() => setEdit(false)} title={t('room.lobby.editRules')} wide>
        {edit && (
          <RoomEditor
            mode="edit"
            initialConfig={view.config}
            initialRuleset={view.ruleset}
            submitLabel={t('room.lobby.saveRules')}
            onCancel={() => setEdit(false)}
            onSubmit={async (config, ruleset) => {
              const r = await m.send({ type: 'updateRoom', config, ruleset });
              if (!r.ok) throw new Error(translateError(lang, r.error));
              setEdit(false);
            }}
          />
        )}
      </Dialog>
    </section>
  );
}
