import { useState } from 'react';
import { GuideLink } from '../components/GuideLink';
import { IconSound } from '../components/ui';
import { otherTeam, ROOM_LIMITS, sideNamesOf, teamMemberLimit, type RoomView, type TeamSlot } from '@pb/core';
import { RoomEditor } from '../editor/RoomEditor';
import { translateError, useI18n } from '../i18n';
import { sidePlaceholder } from '../lib/sideNames';
import { serverTime, useRoomModel } from './context';
import { sideText } from './describe';
import { ReconnectBanner, RoomHeader, RulesView } from './Header';
import { ClaimCaptain, MemberList, SideMembers } from './Members';
import { LinksPanel } from './StaffPanel';
import { soundsChosen, useSoundPref } from './sounds';
import { Button, ConfirmDialog, Dialog, fmtClock, TeamName, teamIdx, useNow } from './ui';

export function Lobby() {
  const { t } = useI18n();
  const m = useRoomModel();
  const { view } = m;
  const staffed = view.config.mode === 'staffed';
  const unassigned = view.participants.filter((p) => p.role === 'member' && !p.team);
  const staff = view.participants.filter((p) => p.role !== 'member');
  return (
    <div className="flex min-h-[calc(100dvh-var(--pb-top-offset,0px))] flex-col" data-testid="room-screen" data-status={view.status} data-revision={view.revision}>
      <ReconnectBanner />
      <RoomHeader />
      <main className="mx-auto w-full max-w-6xl space-y-3 p-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-1">
          <h2 className="text-lg font-semibold">{t('room.lobby.title')}</h2>
          <p className="text-sm text-muted">{sideText(m.d, view.config.startMode === 'staff' ? 'room.lobby.startStaff' : 'room.lobby.startAuto')}</p>
        </div>

        {/* What this viewer has to do comes first. */}
        {m.canManage && <ManageCard />}
        <MyStatus />
        <SoundAsk />

        <div className="grid gap-3 md:grid-cols-2">
          <TeamCard slot="team1" />
          <TeamCard slot="team2" />
        </div>

        {(unassigned.length > 0 || staff.length > 0) && (
          <div className="grid gap-3 md:grid-cols-2">
            {unassigned.length > 0 && (
              <section className="rounded-lg border border-border bg-surface p-3">
                <h3 className="mb-1 text-sm font-semibold">{sideText(m.d, 'room.noTeamYet')}</h3>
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

        {m.canManage && view.links && (
          <section className="rounded-lg border border-warn/40 bg-surface p-3">
            <h3 className="mb-2 text-sm font-semibold text-warn">{t('room.links.title')}</h3>
            <LinksPanel links={view.links} />
          </section>
        )}

        <details className="rounded-lg border border-border bg-surface p-3" data-testid="lobby-rules">
          <summary className="cursor-pointer text-sm font-semibold">
            {t('room.rules')}
            <span className="ml-2 font-normal text-muted">
              {t('room.lobby.rulesSummary', { sets: view.ruleset.setCount, killers: view.ruleset.pool.length })}
            </span>
          </summary>
          <div className="mt-2 space-y-3 text-sm">
            <p className="text-muted">
              <span className="mr-1.5 rounded border border-border-strong px-1.5 py-0.5 text-xs font-semibold text-fg">
                {t(staffed ? 'room.mode.staffed' : 'room.mode.selfService')}
              </span>
              {sideText(m.d, staffed ? 'room.mode.staffedHelp' : 'room.mode.selfServiceHelp')}
            </p>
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
        <h3 className="text-sm font-semibold">{sideText(m.d, 'room.lobby.chooseTeam')}</h3>
        <div className="mt-2 flex flex-wrap gap-2">
          {(['team1', 'team2'] as const).map((s) => {
            const full = isTeamFull(view, s);
            const team = m.teamNames[teamIdx(s)];
            // Named by its number; only taking over names the player it belongs to.
            const seat = m.playerSides ? sidePlaceholder(s, 'player', t) : team;
            // A full one-member team whose member is away: its seat opens after the reconnect time.
            const opensAt = full && teamMemberLimit(view.config) === 1 ? view.teams[teamIdx(s)].claimableAt : null;
            const left = opensAt === null ? 0 : opensAt - serverTime(m, now);
            const label =
              opensAt !== null
                ? left > 0
                  ? sideText(m.d, 'room.lobby.takeOverIn', { team, time: fmtClock(left) })
                  : sideText(m.d, 'room.lobby.takeOver', { team })
                : `${sideText(m.d, 'room.lobby.join', { team: seat })}${full ? ` (${sideText(m.d, 'room.lobby.teamFull')})` : ''}`;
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
        {m.playerSides && <PublicNameNotice className="mt-2" />}
      </section>
    );
  const team = view.teams[teamIdx(m.myTeam)];
  // Alone on their side: no captain to speak of.
  const solo = m.playerSides && m.isCaptain;
  // The one thing the room waits for from this viewer: light up the button until it is pressed.
  const mustReady = m.isCaptain && !team.ready;
  const otherReady = view.teams[teamIdx(otherTeam(m.myTeam))].ready;
  // No captain yet: claiming is the one thing to do.
  const mustClaim = !m.isCaptain && team.captainId === null;
  return (
    <section
      className={`flex flex-col items-start gap-2.5 rounded-lg border bg-surface p-3 ${mustReady || mustClaim ? 'border-accent-hover' : 'border-border'}`}
      data-testid="my-status"
    >
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span>
          {solo ? sideText(m.d, 'room.lobby.youAreIn') : t('room.lobby.youAreIn')} <TeamName slot={m.myTeam} names={m.teamNames} className="ml-1 align-middle" />
        </span>
        {m.isCaptain ? (
          <>
            {!solo && <span className="text-muted">{t('room.lobby.youAreCaptain')}</span>}
            {mustReady && otherReady && <span className="font-semibold">{sideText(m.d, 'room.lobby.otherReady')}</span>}
          </>
        ) : (
          <span className="text-muted">{team.captainId ? t('room.lobby.captainWillReady') : t('room.lobby.noCaptain')}</span>
        )}
      </p>
      {m.isCaptain ? (
        <>
          <Button
            size="lg"
            variant={team.ready ? 'secondary' : 'primary'}
            className={`max-sm:w-full sm:min-w-64 ${team.ready ? 'bg-pick/20! text-pick-text!' : busy ? '' : 'pb-ready-glow'}`}
            busy={busy}
            aria-pressed={team.ready}
            onClick={() => run({ type: 'setReady', ready: !team.ready })}
          >
            {team.ready ? `✓ ${t('room.lobby.readyOn')}` : sideText(m.d, 'room.lobby.readyOff')}
          </Button>
        </>
      ) : (
        <ClaimCaptain slot={m.myTeam} prominent />
      )}
      {m.playerSides && <PublicNameNotice className="w-full" />}
    </section>
  );
}

/** Asked once per browser: the turn sound is the surest "your turn" signal, and it starts off. */
function SoundAsk() {
  const { t } = useI18n();
  const [, setOn] = useSoundPref();
  const [asked, setAsked] = useState(soundsChosen);
  if (asked) return null;
  const choose = (on: boolean) => {
    setOn(on);
    setAsked(true);
  };
  return (
    <section className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm" data-testid="sound-ask">
      <IconSound className="size-4 shrink-0 text-muted" />
      <span className="mr-auto max-sm:basis-[calc(100%-2rem)]">{t('room.sound.ask')}</span>
      <Button size="sm" variant="secondary" onClick={() => choose(true)}>
        {t('room.sound.askOn')}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => choose(false)}>
        {t('room.sound.askOff')}
      </Button>
    </section>
  );
}

/** Player rooms: repeated here for those who joined before the room started using player names. */
function PublicNameNotice({ className }: { className: string }) {
  const { t } = useI18n();
  return (
    <p className={`text-xs text-muted ${className}`} data-testid="public-name-notice">
      {t('room.lobby.publicName')}
    </p>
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
  const count = view.participants.filter((p) => p.role === 'member' && p.team === slot).length;
  const limit = teamMemberLimit(view.config);
  const canSwitch =
    !m.playerSides && view.config.joinMode === 'open' && view.me.role === 'member' && m.myTeam && m.myTeam !== slot && !isTeamFull(view, slot);
  const canName = sideNamesOf(view.config) === 'captain' && m.isCaptain && m.myTeam === slot;
  return (
    <section
      aria-label={m.teamNames[teamIdx(slot)]}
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
      {canName && <TeamNameEditor name={team.name} />}
      {!m.playerSides && (
        <p className="text-xs text-muted">
          {limit === null ? t('room.lobby.memberCount', { n: count }) : t('room.lobby.memberCountMax', { n: count, max: limit })}
          {limit !== null && count >= limit && <span className="ml-1.5 font-semibold text-warn">{t('room.lobby.teamFull')}</span>}
        </p>
      )}
      <SideMembers slot={slot} />
      {canSwitch && (
        <Button size="sm" onClick={() => m.send({ type: 'chooseTeam', team: slot })}>
          {t('room.lobby.switch', { team: m.teamNames[teamIdx(slot)] })}
        </Button>
      )}
    </section>
  );
}

/** The captain names their own team: an invitation while it has no name, always optional. */
function TeamNameEditor({ name }: { name: string }) {
  const { t, lang } = useI18n();
  const m = useRoomModel();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Keyboard focus goes back to the button once the form closes.
  const [edited, setEdited] = useState(false);
  const close = () => {
    setDraft(null);
    setError(null);
  };
  if (draft === null)
    return (
      <div className="flex flex-wrap items-center gap-2">
        {!name && <p className="text-xs text-muted">{t('room.lobby.nameInvite')}</p>}
        <Button
          size="sm"
          autoFocus={edited}
          data-testid="team-name-edit"
          onClick={() => {
            setDraft(name);
            setEdited(true);
          }}
        >
          <span aria-hidden>✎</span> {t(name ? 'room.lobby.renameTeam' : 'room.lobby.nameTeam')}
        </Button>
      </div>
    );
  const trimmed = draft.trim();
  return (
    <form
      className="space-y-1"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!trimmed || busy) return;
        setBusy(true);
        setError(null);
        const r = await m.send({ type: 'setTeamName', name: trimmed }, { quiet: true });
        setBusy(false);
        if (r.ok) close();
        else setError(translateError(lang, r.error));
      }}
      onKeyDown={(e) => {
        // Not the Escape that cancels a Japanese input conversion.
        if (e.key === 'Escape' && !e.nativeEvent.isComposing && !busy) close();
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={ROOM_LIMITS.teamNameMax}
          aria-label={t('room.lobby.teamName')}
          aria-invalid={error !== null}
          autoFocus
          autoComplete="off"
          data-testid="team-name-input"
          className="h-9 min-w-40 flex-1 rounded-md border border-border-strong bg-bg px-2 text-sm"
        />
        <Button type="submit" variant="primary" busy={busy} disabled={!trimmed} data-testid="team-name-save">
          {t('room.lobby.saveName')}
        </Button>
        <Button onClick={close} disabled={busy}>
          {t('btn.cancel')}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-ban" data-testid="team-name-error">
          {error}
        </p>
      )}
    </form>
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
            // The long labels wrap on narrow phones.
            className="max-sm:h-auto! max-sm:min-h-11 max-sm:w-full max-sm:py-2 max-sm:whitespace-normal!"
            busy={busy}
            onClick={async () => {
              if (!bothReady) return setForce(true);
              setBusy(true);
              await m.send({ type: 'start' });
              setBusy(false);
            }}
          >
            ▶ {bothReady ? t('room.lobby.start') : sideText(m.d, 'room.lobby.forceStart')}
          </Button>
        )}
        <Button size="lg" onClick={() => setEdit(true)}>
          ✎ {t('room.lobby.editRules')}
        </Button>
      </div>
      <p className="text-xs text-muted">
        {m.isStaff && !bothReady && <>{sideText(m.d, 'room.lobby.notReadyHint')} </>}
        {sideText(m.d, 'room.lobby.editClears')} <GuideLink to="live-lobby">{t('guide.link.start')}</GuideLink>
      </p>
      <ConfirmDialog
        open={force}
        onClose={() => setForce(false)}
        danger
        title={sideText(m.d, 'room.lobby.forceStart')}
        body={
          <>
            <p>⚠ {sideText(m.d, 'room.lobby.forceBody')}</p>
            <p className="text-muted">{t('room.lobby.forceLogged')}</p>
          </>
        }
        confirmLabel={sideText(m.d, 'room.lobby.forceStart')}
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
