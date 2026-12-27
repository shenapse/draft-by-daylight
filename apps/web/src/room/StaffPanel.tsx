import { useState, type ReactNode } from 'react';
import { mapsOf, localName, sortByLocalName, type InviteKind, type RoomLinks, type TeamSlot } from '@pb/core';
import { useT } from '../i18n';
import { useAnnounceCover } from './AnnounceProvider';
import { useRoomModel } from './context';
import { inviteLabel, killerName, sideText } from './describe';
import { MemberList, SideMembers } from './Members';
import { GuideLink } from '../components/GuideLink';
import { Button, ConfirmDialog, CopyButton, Dialog, Drawer, onRadioKeys, TeamName } from './ui';

/** Staff tools during the draft. Desktop: a collapsible row. Mobile: a button that opens a drawer. */
export function StaffBar() {
  const t = useT();
  const m = useRoomModel();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  if (!m.isStaff || m.view.status === 'lobby') return null;
  return (
    <>
      <div className="hidden items-center gap-2 border-b border-warn/30 bg-[#1d1a10] px-3 py-1 lg:flex">
        <Button size="sm" variant="ghost" aria-expanded={!collapsed} onClick={() => setCollapsed((c) => !c)} className="!text-warn">
          {collapsed ? '▸' : '▾'} {t('room.staff.title')}
        </Button>
        {!collapsed && <StaffControls layout="row" />}
      </div>
      <div className="border-b border-warn/30 bg-[#1d1a10] px-3 py-1.5 lg:hidden">
        <Button size="sm" variant="secondary" className="w-full !border-warn/60 !text-warn" onClick={() => setDrawer(true)}>
          ⚙ {t('room.staff.open')}
        </Button>
      </div>
      <Drawer open={drawer} onClose={() => setDrawer(false)} title={t('room.staff.title')} side="bottom">
        <StaffControls layout="column" />
      </Drawer>
    </>
  );
}

function StaffControls({ layout }: { layout: 'row' | 'column' }) {
  const t = useT();
  const m = useRoomModel();
  const { view } = m;
  const [dlg, setDlg] = useState<'restart' | 'abandon' | 'override' | 'links' | 'people' | null>(null);
  const [busy, setBusy] = useState(false);
  const drafting = view.status === 'drafting';
  const live = drafting || view.status === 'complete';
  const run = async (cmd: Parameters<typeof m.send>[0]) => {
    setBusy(true);
    await m.send(cmd);
    setBusy(false);
  };
  const col = layout === 'column';
  return (
    <div className={col ? 'flex flex-col gap-3' : 'flex flex-1 flex-wrap items-center gap-2'}>
      {drafting && (
        <Button size="sm" busy={busy} variant={view.paused ? 'primary' : 'secondary'} onClick={() => run({ type: view.paused ? 'resume' : 'pause' })}>
          {view.paused ? `▶ ${t('room.staff.resume')}` : `⏸ ${t('room.staff.pause')}`}
        </Button>
      )}
      {drafting && (
        <div role="radiogroup" aria-label={t('room.staff.actFor')} onKeyDown={onRadioKeys} className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-muted">{t('room.staff.actFor')}</span>
          <ActForOption value={null} label={t('room.staff.actForNone')} />
          <ActForOption value="team1" />
          <ActForOption value="team2" />
        </div>
      )}
      <div className={`flex flex-wrap items-center gap-2 ${col ? '' : 'ml-auto'}`}>
        <GuideLink to="live-staff">{t('guide.link.live')}</GuideLink>
        {view.status === 'complete' && (
          <Button size="sm" onClick={() => setDlg('override')}>
            ✎ {t('room.staff.override')}
          </Button>
        )}
        <Button size="sm" onClick={() => setDlg('people')}>
          {t('room.staff.participants')}
        </Button>
        {view.links && (
          <Button size="sm" onClick={() => setDlg('links')}>
            {t('room.links.title')}
          </Button>
        )}
        {live && (
          <Button size="sm" variant="dangerSoft" onClick={() => setDlg('restart')}>
            ⟲ {t('room.staff.restart')}
          </Button>
        )}
        {live && (
          <Button size="sm" variant="dangerSoft" onClick={() => setDlg('abandon')}>
            ✕ {t('room.staff.abandon')}
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={dlg === 'restart'}
        onClose={() => setDlg(null)}
        danger
        title={t('room.staff.restartTitle')}
        body={<p>{t('room.staff.restartBody')}</p>}
        requireText={t('room.staff.restartWord')}
        confirmLabel={t('room.staff.restart')}
        onConfirm={() => m.send({ type: 'restart' })}
      />
      <ConfirmDialog
        open={dlg === 'abandon'}
        onClose={() => setDlg(null)}
        danger
        title={t('room.staff.abandonTitle')}
        body={<p>{t('room.staff.abandonBody')}</p>}
        requireText={t('room.staff.abandonWord')}
        confirmLabel={t('room.staff.abandon')}
        onConfirm={() => m.send({ type: 'abandon' })}
      />
      {dlg === 'override' && <OverrideDialog onClose={() => setDlg(null)} />}
      <Dialog open={dlg === 'links'} onClose={() => setDlg(null)} title={t('room.links.title')}>
        {view.links && <LinksPanel links={view.links} />}
      </Dialog>
      <Dialog open={dlg === 'people'} onClose={() => setDlg(null)} title={t('room.staff.participants')}>
        <ParticipantsOverview />
      </Dialog>
    </div>
  );
}

function ActForOption({ value, label }: { value: TeamSlot | null; label?: string }) {
  const m = useRoomModel();
  const on = m.actingFor === value;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={() => m.setActingFor(value)}
      className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs ${on ? 'border-warn bg-warn/15 text-fg' : 'border-border text-muted hover:text-fg'}`}
    >
      {value ? <TeamName slot={value} names={m.teamNames} /> : label}
    </button>
  );
}

export function ParticipantsOverview() {
  const t = useT();
  const m = useRoomModel();
  const ps = m.view.participants;
  const unassigned = ps.filter((p) => p.role === 'member' && !p.team);
  const staff = ps.filter((p) => p.role !== 'member');
  const groups: { title: ReactNode; body: ReactNode }[] = [
    { title: <TeamName slot="team1" names={m.teamNames} />, body: <SideMembers slot="team1" /> },
    { title: <TeamName slot="team2" names={m.teamNames} />, body: <SideMembers slot="team2" /> },
  ];
  if (unassigned.length) groups.push({ title: sideText(m.d, 'room.noTeamYet'), body: <MemberList members={unassigned} /> });
  if (staff.length) groups.push({ title: t('room.staffList'), body: <MemberList members={staff} /> });
  return (
    <div className="space-y-3">
      {groups.map((g, i) => (
        <div key={i}>
          <h3 className="mb-1 text-xs font-semibold text-muted">{g.title}</h3>
          {g.body}
        </div>
      ))}
    </div>
  );
}

/** Staff override of a set's killer and/or starting side, once every step is done. */
function OverrideDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const m = useRoomModel();
  const sets = m.view.draft?.sets ?? [];
  const [setIndex, setSetIndex] = useState(0);
  const cur = sets[setIndex];
  const [killer, setKiller] = useState<string>('');
  const [side, setSide] = useState<TeamSlot | ''>('');
  const [busy, setBusy] = useState(false);
  useAnnounceCover(true);
  const used = new Set(sets.map((s) => s.killer).filter(Boolean) as string[]);
  const candidates = sortByLocalName(
    (m.view.draft?.available ?? []).filter((k) => !used.has(k)).map((slug) => m.roster.killer(slug) ?? { id: slug, name: slug, aliases: [], portrait: null }),
    m.d.lang,
  );
  const changed = (killer && killer !== cur?.killer) || (side && side !== cur?.killerFirst);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('room.staff.override')}
      footer={
        <>
          <Button onClick={onClose}>{t('btn.cancel')}</Button>
          <Button
            variant="primary"
            disabled={!changed}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              const r = await m.send({
                type: 'act',
                action: {
                  kind: 'override',
                  setIndex,
                  ...(killer && killer !== cur?.killer ? { killer } : {}),
                  ...(side && side !== cur?.killerFirst ? { killerFirst: side } : {}),
                },
              });
              setBusy(false);
              if (r.ok) onClose();
            }}
          >
            {t('room.staff.overrideApply')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-muted">{t('room.staff.overrideHelp')}</p>
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-muted">{t('room.sets')}</span>
          <select
            value={setIndex}
            onChange={(e) => {
              setSetIndex(Number(e.target.value));
              setKiller('');
              setSide('');
            }}
            className="h-9 w-full rounded-md border border-border-strong bg-bg px-2"
          >
            {sets.map((s) => (
              <option key={s.index} value={s.index}>
                {t('room.setN', { n: s.index + 1 })} — {s.killer ? killerName(m.d, s.killer) : '—'}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-muted">{t('room.staff.overrideKiller')}</span>
          <select value={killer} onChange={(e) => setKiller(e.target.value)} className="h-9 w-full rounded-md border border-border-strong bg-bg px-2">
            <option value="">{t('room.staff.keep', { what: cur?.killer ? killerName(m.d, cur.killer) : '—' })}</option>
            {candidates.map((k) => (
              <option key={k.id} value={k.id}>
                {localName(k, m.d.lang)}
              </option>
            ))}
          </select>
        </label>
        {killer && mapsOf(m.view.ruleset.killerMaps, killer).length > 1 && (
          <p role="status" className="rounded bg-warn/15 px-2.5 py-1.5 text-xs font-semibold text-warn">
            ⚠ {t('room.staff.overrideMaps', { killer: killerName(m.d, killer), set: setIndex + 1 })}
          </p>
        )}
        <fieldset className="space-y-1">
          <legend className="text-xs font-semibold text-muted">{t('room.staff.overrideSide')}</legend>
          <div className="flex flex-wrap gap-2">
            {(['', 'team1', 'team2'] as const).map((s) => (
              <label key={s || 'keep'} className="inline-flex items-center gap-1.5 rounded border border-border px-2 py-1">
                <input type="radio" name="ovside" checked={side === s} onChange={() => setSide(s)} />
                {s ? <TeamName slot={s} names={m.teamNames} /> : t('room.staff.keepShort')}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </Dialog>
  );
}

/** Invitation links with copy and regenerate (staff and organizer). */
export function LinksPanel({ links: initial }: { links: RoomLinks }) {
  const t = useT();
  const m = useRoomModel();
  // A regenerated link from the ack, until the server's next view carries it.
  const [override, setOverride] = useState<{ base: RoomLinks; links: RoomLinks } | null>(null);
  const [confirm, setConfirm] = useState<InviteKind | null>(null);
  const links = override && override.base === initial ? override.links : initial;
  const mode = m.view.config.mode;
  const entries: { which: InviteKind; url: string }[] = [];
  if (links.team1) entries.push({ which: 'team1', url: links.team1 });
  if (links.team2) entries.push({ which: 'team2', url: links.team2 });
  if (links.open) entries.push({ which: 'open', url: links.open });
  entries.push({ which: 'manage', url: links.manage });
  const canRegenerate = m.canManage && m.view.status !== 'finalized' && m.view.status !== 'abandoned';
  return (
    <div className="space-y-2">
      {entries.map((e) => (
        <div key={e.which} className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            <span>{inviteLabel(m.d, e.which, mode)}</span>
            {e.which === 'manage' && <span className="text-warn">{t('room.links.private')}</span>}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              readOnly
              value={e.url}
              onFocus={(ev) => ev.currentTarget.select()}
              aria-label={inviteLabel(m.d, e.which, mode)}
              className="h-7 min-w-0 flex-1 rounded border border-border bg-bg px-2 font-mono text-[11px] text-muted"
            />
            <CopyButton text={e.url} />
            {canRegenerate && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setConfirm(e.which)}
                title={t('room.links.regenerate')}
                aria-label={t('room.links.regenerateFor', { which: inviteLabel(m.d, e.which, mode) })}
              >
                ⟳
              </Button>
            )}
          </div>
        </div>
      ))}
      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={t('room.links.regenerate')}
        body={<p>{t('room.links.regenerateBody', { which: confirm ? inviteLabel(m.d, confirm, mode) : '' })}</p>}
        confirmLabel={t('room.links.regenerate')}
        onConfirm={async () => {
          if (!confirm) return;
          const r = await m.send({ type: 'regenerateInvite', which: confirm });
          if (r.ok && r.data?.links) setOverride({ base: initial, links: r.data.links });
        }}
      />
    </div>
  );
}
