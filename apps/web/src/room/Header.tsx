import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { LangSwitch } from '../components/LangSwitch';
import { IconDownload, IconMuted, LogoMark, IconSound, downloadText, fileSlug } from '../components/ui';
import { rulesetFileJson } from '../editor/storage';
import { useI18n, useT } from '../i18n';
import { useRoomModel } from './context';
import { describeHistory, fmtTime, killerName, mapNames, rulesetSummary, sideText, type DescribeCtx } from './describe';
import { historyCsv, historyJson } from './historyExport';
import { ClaimCaptain, SideMembers } from './Members';
import { Button, Drawer, Hint, Portrait, TeamName } from './ui';
import { useSoundPref } from './sounds';
import type { ConnStatus } from './useRoom';
import type { RoomHistoryEntry, RosterIndex, Ruleset } from '@pb/core';
import { mapsOf, sortByLocalName } from '@pb/core';

export function ConnPill({ status, live = true }: { status: ConnStatus; /** Announced on its own (not where the banner does). */ live?: boolean }) {
  const t = useT();
  const ok = status === 'open';
  return (
    <span
      role={live ? 'status' : undefined}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs ${
        ok ? 'border-pick/40 text-pick' : 'border-warn/50 text-warn'
      }`}
    >
      <span aria-hidden className={`size-2 rounded-full ${ok ? 'bg-pick' : 'animate-pulse bg-warn'}`} />
      {t(ok ? 'room.conn.open' : status === 'connecting' ? 'room.conn.connecting' : 'room.conn.reconnecting')}
    </span>
  );
}

/**
 * While the connection is lost: a bar that stays at the top of the room. Its height is published as
 * --pb-conn-height for what else sticks or floats there. The live region is always present.
 */
export function ReconnectBanner() {
  const t = useT();
  const down = useRoomModel().status === 'reconnecting';
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !down) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty('--pb-conn-height', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--pb-conn-height');
    };
  }, [down]);
  return (
    <div ref={box} role="status" aria-live="polite" className="sticky top-[var(--pb-top-offset,0px)] z-40 shrink-0" data-testid="reconnect-banner">
      {down && (
        <p className="flex items-center justify-center gap-2 border-b border-warn/50 bg-[#2a2410] px-3 py-1.5 text-center text-xs font-semibold text-warn">
          <span aria-hidden className="size-2 shrink-0 animate-pulse rounded-full bg-warn" />
          {t('room.conn.banner')}
        </p>
      )}
    </div>
  );
}

/** Notification sounds on or off (this browser). */
function SoundToggle() {
  const t = useT();
  const [on, setOn] = useSoundPref();
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-pressed={on}
      title={t(on ? 'room.sound.onHelp' : 'room.sound.offHelp')}
      onClick={() => setOn(!on)}
      data-testid="sound-toggle"
    >
      {on ? <IconSound /> : <IconMuted />}
      <span className="hidden sm:inline">{t(on ? 'room.sound.on' : 'room.sound.off')}</span>
      <span className="sr-only sm:hidden">{t('room.sound.label')}</span>
    </Button>
  );
}

/** Phones: one button that switches to the other language, so the header stays on one row. */
function LangToggle() {
  const { lang, setLang, t } = useI18n();
  const other = lang === 'en' ? 'ja' : 'en';
  return (
    <Button size="sm" variant="ghost" className="sm:hidden" aria-label={`${t('lang.label')}: ${t(`lang.${other}`)}`} onClick={() => setLang(other)} data-testid="lang-toggle">
      {t(`lang.${other}`)}
    </Button>
  );
}

export function RoomHeader() {
  const m = useRoomModel();
  const t = useT();
  const { view, panel, setPanel } = m;
  // Lobby and draft each have their own header: a panel does not stay open from one to the other.
  useEffect(() => () => setPanel(null), [setPanel]);
  const meRole =
    m.isStaff ? t('room.role.staff') : m.isOrganizer ? t('room.role.organizer') : m.myTeam ? (m.isCaptain ? t('room.role.captain') : t('room.role.member')) : sideText(m.d, 'room.role.noTeam');
  const anyOffline = view.participants.some((p) => p.role === 'member' && p.team && !p.connected);
  const staffedRoom = view.config.mode === 'staffed';
  const modeName = t(staffedRoom ? 'room.mode.staffed' : 'room.mode.selfService');
  const modeHelp = sideText(m.d, staffedRoom ? 'room.mode.staffedHelp' : 'room.mode.selfServiceHelp');
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-surface px-3 py-1.5 max-sm:gap-x-1.5 max-sm:px-2 max-sm:[&_button]:px-1.5">
      <Link to="/" className="flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-fg max-sm:hidden">
        <LogoMark className="size-4" />
        {t('app.name')}
      </Link>
      <h1 className="min-w-0 flex-1 truncate text-sm font-semibold sm:flex-none">{view.config.title}</h1>
      <Hint text={modeHelp} className="max-sm:hidden" buttonClassName="rounded border border-border px-1.5 py-0.5 text-[11px] text-muted hover:text-fg">
        {modeName}
      </Hint>
      {/* Quiet while all is well: the pill appears only when the connection needs attention. */}
      {m.status !== 'open' && <ConnPill status={m.status} live={false} />}
      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <span className="hidden max-w-[16rem] truncate text-xs text-muted md:inline">
          {m.playerSides && m.myTeam && m.isCaptain ? (
            // The side's name is the viewer's own.
            <>
              <TeamName slot={m.myTeam} names={m.teamNames} className="align-middle" /> {t('room.you')}
            </>
          ) : (
            <>
              {t('room.me', { name: view.me.name, role: meRole })}
              {m.myTeam && (
                <>
                  {' · '}
                  {/* The margin keeps team 2's diamond, wider than its box, off the dot. */}
                  <TeamName slot={m.myTeam} names={m.teamNames} className="ml-1 align-middle" />
                </>
              )}
            </>
          )}
        </span>
        <SoundToggle />
        {view.draft && (
          <Button size="sm" variant="ghost" onClick={() => setPanel('members')}>
            {anyOffline && <span aria-hidden className="size-1.5 rounded-full bg-warn" />}
            {t('room.members')}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => setPanel('history')}>
          {t('room.history')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setPanel('rules')}>
          {t('room.rules')}
        </Button>
        <span className="max-sm:hidden">
          <LangSwitch />
        </span>
        <LangToggle />
      </div>
      <Drawer open={panel === 'members'} onClose={() => setPanel(null)} title={t('room.members')}>
        <div className="space-y-4">
          {(['team1', 'team2'] as const).map((slot, idx) => (
            <section key={slot} aria-label={m.teamNames[idx]} className="space-y-2 rounded-lg border border-border bg-surface-2 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <TeamName slot={slot} names={m.teamNames} className="text-sm" />
                {m.myTeam === slot && !m.playerSides && (
                  <span className="rounded bg-surface-3 px-1.5 py-0.5 text-[11px] text-muted">{t('room.yourTeam')}</span>
                )}
              </div>
              <SideMembers slot={slot} />
              <ClaimCaptain slot={slot} />
            </section>
          ))}
        </div>
      </Drawer>
      <Drawer open={panel === 'history'} onClose={() => setPanel(null)} title={t('room.history')}>
        <div className="space-y-4">
          <HistoryList d={m.d} history={view.history} />
          {view.history.length > 0 && (
            <div className="border-t border-border pt-3">
              <HistoryDownload d={m.d} history={view.history} room={view.config.title} />
            </div>
          )}
        </div>
      </Drawer>
      <Drawer open={panel === 'rules'} onClose={() => setPanel(null)} title={t('room.rules')}>
        {/* Phones have no room for the badge in the header. */}
        <p className="mb-3 border-b border-border pb-3 sm:hidden">
          <strong className="block text-xs text-muted">{modeName}</strong>
          {modeHelp}
        </p>
        <RulesView d={m.d} ruleset={view.ruleset} roster={m.roster} title={view.config.title} />
      </Drawer>
    </header>
  );
}

export function HistoryList({ d, history }: { d: DescribeCtx; history: readonly RoomHistoryEntry[] }) {
  const t = d.t;
  if (!history.length) return <p className="text-muted">{t('room.history.empty')}</p>;
  return (
    <ol className="space-y-1.5">
      {history.map((h, i) => (
        <li key={i} className="flex gap-2">
          <time className="shrink-0 font-mono text-xs leading-5 text-faint">{fmtTime(d.lang, h.at)}</time>
          <span className={h.type === 'draft' ? '' : 'text-muted italic'}>{describeHistory(d, h)}</span>
        </li>
      ))}
    </ol>
  );
}

/** Buttons to save the history as JSON or CSV, named after the room. */
export function HistoryDownload({
  d,
  history,
  room,
  resultUrl,
}: {
  d: DescribeCtx;
  history: readonly RoomHistoryEntry[];
  room: string;
  resultUrl?: string;
}) {
  const t = d.t;
  if (!history.length) return null;
  const base = `${fileSlug(room, 'draft')}.history`;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => downloadText(`${base}.json`, historyJson(d, history, { room, resultUrl }))}>
          <IconDownload className="size-3.5" />
          {t('room.history.downloadJson')}
        </Button>
        {/* The byte order mark lets spreadsheet apps read Japanese names as UTF-8. */}
        <Button size="sm" onClick={() => downloadText(`${base}.csv`, `\uFEFF${historyCsv(d, history)}`, 'text/csv;charset=utf-8')}>
          <IconDownload className="size-3.5" />
          {t('room.history.downloadCsv')}
        </Button>
      </div>
      <p className="mt-1 text-xs text-faint">{t('room.history.downloadHint')}</p>
    </div>
  );
}

/** Download the ruleset as the editor's ruleset JSON file, named after the ruleset or else the room. */
function downloadRuleset(ruleset: Ruleset, title: string) {
  const name = ruleset.name.trim() || title;
  downloadText(`${fileSlug(name, 'ruleset')}.ruleset.json`, rulesetFileJson({ ...ruleset, name }));
}

export function RulesView({
  d,
  ruleset,
  roster,
  title,
  hidePoolList = false,
  hideOpenSides = false,
  extraActions,
}: {
  d: DescribeCtx;
  ruleset: Ruleset;
  roster: RosterIndex;
  title: string;
  hidePoolList?: boolean;
  /** Leave out the starting-side line when the draft decides no side. */
  hideOpenSides?: boolean;
  extraActions?: ReactNode;
}) {
  const t = d.t;
  const killers = sortByLocalName(
    ruleset.pool.map((slug) => roster.killer(slug) ?? { id: slug, name: slug, aliases: [], portrait: null }),
    d.lang,
  );
  return (
    <div className="space-y-4">
      <dl className="space-y-2">
        {rulesetSummary(d, hideOpenSides).map((l, i) => (
          <div key={i}>
            <dt className="text-xs font-semibold text-muted">{l.title}</dt>
            <dd>{l.text}</dd>
          </div>
        ))}
      </dl>
      {!hidePoolList && (
        <div>
          <h3 className="mb-1 text-xs font-semibold text-muted">{t('room.rules.poolList')}</h3>
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {killers.map((k) => {
              const map = mapNames(d, mapsOf(ruleset.killerMaps, k.id));
              return (
                <li key={k.id} className="flex items-center gap-2">
                  <Portrait roster={roster} slug={k.id} lang={d.lang} className="size-6" />
                  <span className="min-w-0">
                    <span className="block truncate">{killerName(d, k.id)}</span>
                    {map && <span className="block truncate text-xs text-muted">{map}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div className="border-t border-border pt-3">
        <div className="flex flex-wrap gap-2">
          {extraActions}
          <Button size="sm" onClick={() => downloadRuleset(ruleset, title)}>
            <IconDownload className="size-3.5" />
            {t('room.rules.download')}
          </Button>
        </div>
        <p className="mt-1 text-xs text-faint">{t('room.rules.downloadHint')}</p>
      </div>
    </div>
  );
}
