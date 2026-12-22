import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { finalDraftEntries, indexRoster, type DraftSet, type ResultDoc, type RoomHistoryEntry, type RosterIndex } from '@pb/core';
import { LangSwitch } from '../components/LangSwitch';
import { IconDown, IconUp, LogoMark, Segmented } from '../components/ui';
import { translateError, useI18n } from '../i18n';
import { api, ApiError } from '../lib/api';
import { shownTeamNames } from '../lib/sideNames';
import { StatusScreen } from '../pages/NotFoundPage';
import type { FromRoomState } from '../pages/NewRoomPage';
import { fmtDateTime, killerName, mapName, publicHistory, resultAsText, teamName, type DescribeCtx } from '../room/describe';
import { HistoryDownload, HistoryList, RulesView } from '../room/Header';
import { Button, CopyButton, Portrait, TeamBadge, TeamName } from '../room/ui';
import { ShareImageButton } from '../share/ShareImage';
import { buildResolvedRights, buildResultPool, buildResultTimeline, type ResultPoolItem } from './model';
import { ResultTimeline } from './ResultTimeline';

/** /result/:resultId — read-only shared result. */
export function ResultPage() {
  const { resultId = '' } = useParams();
  const { t, lang } = useI18n();
  const [doc, setDoc] = useState<ResultDoc | null>(null);
  const [error, setError] = useState<string | null>(null);
  useNoindex();
  useEffect(() => {
    let off = false;
    api
      .result(resultId)
      .then((d) => !off && setDoc(d))
      .catch((e: unknown) => !off && setError(e instanceof ApiError ? e.code : 'unknown'));
    return () => {
      off = true;
    };
  }, [resultId]);
  if (error)
    return error === 'expired' ? (
      <StatusScreen title={t('result.expired.title')} body={t('result.expired.body')} />
    ) : error === 'not_found' ? (
      <StatusScreen title={t('result.notFound.title')} body={t('result.notFound.body')} />
    ) : (
      <StatusScreen tone="error" title={t('result.error')} body={translateError(lang, error)} />
    );
  if (!doc) return <StatusScreen tone={null} title={t('room.loading')} createRoom={false} />;
  return <ResultView doc={doc} />;
}

/** Adds <meta name="robots" content="noindex"> while mounted. */
function useNoindex() {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
}

type HistoryMode = 'final' | 'all';

export function ResultView({ doc, practice }: { doc: ResultDoc; practice?: boolean }) {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [historyMode, setHistoryMode] = useState<HistoryMode>('final');
  const roster = useMemo(() => indexRoster(doc.roster), [doc.roster]);
  const teamNames = shownTeamNames(doc.teamNames, doc.sideNames, t);
  const d: DescribeCtx = useMemo(
    () => ({ t, lang, ruleset: doc.ruleset, roster, teamNames, sideNames: doc.sideNames, includeNames: false }),
    [t, lang, doc.ruleset, roster, teamNames, doc.sideNames],
  );
  const history = useMemo(() => publicHistory(doc.history), [doc.history]);
  // As the draft ended: entries an undo took back are not listed twice.
  const draftEntries = useMemo(() => finalDraftEntries(doc.history), [doc.history]);
  const finalHistory = useMemo<RoomHistoryEntry[]>(
    () => draftEntries.map((entry) => ({ at: entry.at, type: 'draft', entry })),
    [draftEntries],
  );
  const timeline = useMemo(() => buildResultTimeline(d, draftEntries), [d, draftEntries]);
  const pool = useMemo(() => buildResultPool(d, draftEntries, doc.sets, timeline), [d, draftEntries, doc.sets, timeline]);
  const rights = useMemo(() => buildResolvedRights(d, draftEntries), [d, draftEntries]);
  const url = practice ? `${location.origin}/tutorial` : `${location.origin}/result/${doc.resultId}`;

  useEffect(() => {
    const prev = document.title;
    document.title = `${doc.roomTitle} — ${t('result.title')}`;
    return () => {
      document.title = prev;
    };
  }, [doc.roomTitle, t]);

  const fromResult: FromRoomState = { fromRoom: { ruleset: doc.ruleset } };

  return (
    <div className="min-h-dvh">
      <div aria-hidden className="h-1.5 w-full bg-gradient-to-r from-team1 to-team2" />
      <main className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:py-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted">
            <Link to="/" className="flex items-center gap-1.5 hover:text-fg">
              <LogoMark className="size-4" />
              {t('app.name')}
            </Link>
            <span aria-hidden className="text-faint">
              ·
            </span>
            <span>{t('result.title')}</span>
          </div>
          <LangSwitch />
        </div>

        <header className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{doc.roomTitle}</h1>
          <p className="flex flex-wrap items-center gap-2 text-base sm:text-lg">
            <TeamName slot="team1" names={teamNames} />
            <span className="text-sm text-muted">vs</span>
            <TeamName slot="team2" names={teamNames} />
          </p>
          <p className="text-sm text-muted">
            {practice ? (
              t('tutorial.resultNotice')
            ) : (
              <>
                {t('result.completed')}
                {t('room.list.colon')}
                {fmtDateTime(lang, doc.completedAt)} · {t('result.expires', { date: fmtDateTime(lang, doc.expiresAt) })}
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <ShareImageButton
              size="md"
              variant="primary"
              input={{ d, title: doc.roomTitle, completedAt: doc.completedAt, sets: doc.sets, history: doc.history, url }}
            />
            <CopyButton size="md" text={resultAsText(d, doc, url)} label={t('result.copyText')} />
            {!practice && <CopyButton size="md" text={url} label={t('result.copyLink')} />}
          </div>
        </header>

        <ResultSets sets={doc.sets} d={d} roster={roster} />

        <ResultTimeline items={timeline} rights={rights} d={d} roster={roster} />

        <ResultPool pool={pool} d={d} roster={roster} />

        <Disclosure title={t('result.history')} testId="result-history">
          <Segmented
            size="sm"
            label={t('result.history.filter')}
            value={historyMode}
            onChange={setHistoryMode}
            options={[
              { value: 'final', label: t('result.history.final') },
              { value: 'all', label: t('result.history.all') },
            ]}
          />
          <div className="mt-3 text-sm">
            <HistoryList d={d} history={historyMode === 'final' ? finalHistory : history} />
          </div>
          <div className="mt-3 border-t border-border pt-3">
            <HistoryDownload d={d} history={history} room={doc.roomTitle} resultUrl={url} />
          </div>
        </Disclosure>

        <Disclosure
          title={t('result.rules')}
          testId="result-rules"
          action={
            <Button size="sm" onClick={() => navigate('/new', { state: fromResult })}>
              {t('result.newRoom')}
            </Button>
          }
        >
          <div className="text-sm">
            <RulesView d={d} ruleset={doc.ruleset} roster={roster} title={doc.roomTitle} hidePoolList hideOpenSides />
          </div>
        </Disclosure>
      </main>
    </div>
  );
}

// ----------------------------------------------------------------------------- details

/**
 * A section most viewers never need, closed until asked for. The whole heading is the switch;
 * `action` stays in reach beside it either way.
 */
function Disclosure({ title, action, testId, children }: { title: string; action?: ReactNode; testId: string; children: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <section className="rounded-lg border border-border bg-surface" data-testid={testId}>
      <div className="flex flex-wrap items-center gap-2 p-1.5">
        <h2 className="min-w-0 flex-1 font-semibold">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((v) => !v)}
            className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left hover:bg-surface-2 sm:px-2.5"
          >
            <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-3 text-fg">
              {open ? <IconUp /> : <IconDown />}
            </span>
            <span className="min-w-0 flex-1 truncate">{title}</span>
            <span aria-hidden className="shrink-0 text-xs font-medium text-muted">
              {t(open ? 'btn.hide' : 'btn.show')}
            </span>
          </button>
        </h2>
        {action && <div className="shrink-0 pr-1.5">{action}</div>}
      </div>
      {open && (
        <div id={panelId} className="border-t border-border p-3 sm:p-4">
          {children}
        </div>
      )}
    </section>
  );
}

// ----------------------------------------------------------------------------- sets

function setGridCols(n: number): string {
  if (n <= 1) return 'grid-cols-1 max-w-sm';
  if (n === 2) return 'grid-cols-1 sm:grid-cols-2 max-w-2xl';
  if (n === 3) return 'grid-cols-1 sm:grid-cols-3';
  if (n === 4) return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';
  return 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5';
}

function ResultSets({ sets, d, roster }: { sets: readonly DraftSet[]; d: DescribeCtx; roster: RosterIndex }) {
  const { t } = d;
  return (
    <section aria-label={t('room.sets')} className="space-y-2.5">
      <h2 className="text-lg font-semibold">{t('result.sets')}</h2>
      <ol className={`grid gap-3 ${setGridCols(sets.length)}`}>
        {sets.map((s) => (
          <ResultSetCard key={s.index} s={s} d={d} roster={roster} />
        ))}
      </ol>
    </section>
  );
}

function ResultSetCard({ s, d, roster }: { s: DraftSet; d: DescribeCtx; roster: RosterIndex }) {
  const { t } = d;
  const killer = s.killer ? roster.killer(s.killer) : undefined;
  const mapObj = s.map ? roster.map(s.map) : undefined;
  const mapLabel = mapName(d, s.map);
  const portraitSrc = killer?.portrait || killer?.icon || null;
  const mapSrc = mapObj?.image || null;
  const [portraitFailed, setPortraitFailed] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);

  const stripeColor = s.pickedBy === 'team1' ? 'bg-team1' : s.pickedBy === 'team2' ? 'bg-team2' : 'bg-border-strong';
  const initials = (killer?.name ?? s.killer ?? '—').replace(/^The\s+/i, '').slice(0, 2).toUpperCase();

  return (
    <li className="flex flex-col overflow-hidden rounded-lg border border-border bg-surface-2">
      <div aria-hidden className={`h-1.5 w-full shrink-0 ${stripeColor}`} />
      <div className="flex min-w-0 flex-1 items-stretch sm:flex-col">
        {/* Artwork: compact left thumbnail on narrow mobile, tall portrait over map on sm+ */}
        <div className="relative w-24 shrink-0 overflow-hidden bg-surface-3 sm:h-48 sm:w-full">
          {mapSrc && !mapFailed && (
            <img
              src={mapSrc}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setMapFailed(true)}
              className="absolute inset-0 size-full object-cover opacity-45"
            />
          )}
          {portraitSrc && !portraitFailed ? (
            <img
              src={portraitSrc}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setPortraitFailed(true)}
              className="relative mx-auto size-full object-cover object-top sm:w-[88%] sm:pt-1"
            />
          ) : (
            <div aria-hidden className="relative flex size-full items-center justify-center text-lg font-bold text-muted sm:text-2xl">
              {s.killer ? initials : '—'}
            </div>
          )}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-14 bg-gradient-to-t from-surface-2 to-transparent sm:block" />
          <span className="absolute top-1.5 left-1.5 rounded bg-bg/85 px-1.5 py-0.5 text-[11px] font-bold text-fg">
            {t('room.setN', { n: s.index + 1 })}
          </span>
        </div>

        {/* Details: killer name, picking team, map and starting side */}
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 p-3 text-xs leading-snug">
          <div className="flex flex-wrap items-center gap-1.5">
            {s.pickedBy && (
              <span
                className="inline-flex items-center gap-1 text-[11px] font-medium text-muted"
                title={t('room.set.pickedBy', { team: teamName(d, s.pickedBy) })}
              >
                <TeamBadge slot={s.pickedBy} className="!size-3.5 !text-[9px]" />
                {t('room.set.picked')}
              </span>
            )}
            {s.overridden && <span className="text-[11px] font-semibold text-warn">* {t('room.set.overridden')}</span>}
          </div>
          <div className="truncate text-base font-bold text-fg">{s.killer ? killerName(d, s.killer) : '—'}</div>
          {mapLabel && <div className="truncate text-muted">{mapLabel}</div>}
          {s.killerFirst && (
            <div className="flex min-w-0 items-center gap-1 pt-0.5">
              <span className="shrink-0 text-muted">{t('room.set.killerFirstLabel')}</span>
              <TeamName slot={s.killerFirst} names={d.teamNames} />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

// ----------------------------------------------------------------------------- killer pool

function ResultPool({ pool, d, roster }: { pool: readonly ResultPoolItem[]; d: DescribeCtx; roster: RosterIndex }) {
  const { t } = d;
  if (!pool.length) return null;

  let pickedCount = 0;
  let bannedCount = 0;
  for (const p of pool) {
    if (p.use?.kind === 'pick') pickedCount++;
    else if (p.use?.kind === 'ban') bannedCount++;
  }
  const unusedCount = pool.length - pickedCount - bannedCount;
  const hasMaps = pool.some((p) => p.map !== null);

  return (
    <section
      aria-label={t('room.pool.label')}
      className="rounded-lg border border-border bg-surface p-3 sm:p-4"
      data-testid="result-pool"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          {t('room.pool.label')} <span className="text-sm font-normal text-muted">({pool.length})</span>
        </h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-3 w-3.5 rounded-[3px] border-2 border-pick" />
            {t('room.pool.picked')} ({pickedCount})
          </span>
          <span className="inline-flex items-center gap-1">
            <span aria-hidden className="font-black text-ban">✕</span>
            {t('room.pool.banned')} ({bannedCount})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-3 w-3.5 rounded-[3px] border border-border-strong" />
            {t('result.pool.unused')} ({unusedCount})
          </span>
        </div>
      </div>

      <ul className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))]">
        {pool.map((p) => (
          <ResultPoolTile key={p.killer} item={p} d={d} roster={roster} showMap={hasMaps} />
        ))}
      </ul>
    </section>
  );
}

function ResultPoolTile({
  item: p,
  d,
  roster,
  showMap,
}: {
  item: ResultPoolItem;
  d: DescribeCtx;
  roster: RosterIndex;
  showMap: boolean;
}) {
  const { t } = d;
  const picked = p.use?.kind === 'pick' ? p.use : null;
  const banned = p.use?.kind === 'ban' ? p.use : null;

  const statusText = picked
    ? t('room.pool.pickedFor', { n: picked.set + 1 })
    : banned
      ? banned.team
        ? t('room.pool.bannedBy', { team: teamName(d, banned.team) })
        : t('room.pool.bannedRandom')
      : t('result.pool.unused');
  const fullTitle = [p.name, statusText, p.map ?? ''].filter(Boolean).join(' — ');

  const frameClass = picked
    ? 'border-2 border-pick'
    : banned
      ? `border-2 border-dashed ${
          banned.team === 'team1' ? 'border-team1' : banned.team === 'team2' ? 'border-team2' : 'border-muted'
        }`
      : 'border border-border';

  return (
    <li title={fullTitle} aria-label={fullTitle} className="flex flex-col items-center gap-1 text-center">
      <div className={`relative aspect-square w-full max-w-16 overflow-hidden rounded-lg bg-surface-3 ${frameClass}`}>
        <Portrait
          roster={roster}
          slug={p.killer}
          lang={d.lang}
          className={`size-full rounded-none ${banned ? 'opacity-65 grayscale' : picked ? '' : 'opacity-80'}`}
        />
        {picked && (
          <span className="absolute top-0.5 left-0.5 inline-flex items-center gap-0.5 rounded-[2px] bg-bg/85 px-1 text-[9px] leading-tight font-extrabold text-pick-text">
            {picked.team && <TeamBadge slot={picked.team} className="!size-2.5 !text-[7px]" />}
            {t('room.seq.setTag', { n: picked.set + 1 })}
          </span>
        )}
        {banned && (
          <>
            {banned.team && (
              <span className="absolute top-0.5 left-0.5 rounded-[2px] bg-bg/80 p-0.5 leading-none">
                <TeamBadge slot={banned.team} className="!size-2.5 !text-[7px]" />
              </span>
            )}
            <span
              aria-hidden
              className={`absolute right-1 -bottom-0.5 text-sm leading-none font-black drop-shadow-[0_1px_2px_rgb(0_0_0)] ${
                banned.team ? 'text-ban' : 'text-fg'
              }`}
            >
              {banned.team ? '✕' : '⚄'}
            </span>
          </>
        )}
      </div>
      <span
        className={`line-clamp-2 text-[11px] leading-tight ${
          picked ? 'font-bold text-fg' : banned ? 'text-faint' : 'text-fg/85'
        }`}
      >
        {p.name}
      </span>
      {showMap && p.map && <span className="w-full truncate text-[10px] leading-tight text-faint">{p.map}</span>}
    </li>
  );
}
