import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { finalDraftEntries, indexRoster, type ResultDoc } from '@pb/core';
import { LangSwitch } from '../components/LangSwitch';
import { useI18n } from '../i18n';
import { api, ApiError } from '../lib/api';
import { shownTeamNames } from '../lib/sideNames';
import { fmtDateTime, publicHistory, resultAsText, describeDraftEntry, killerName, type DescribeCtx } from '../room/describe';
import { HistoryDownload, HistoryList, RulesView } from '../room/Header';
import { Notice } from '../room/RoomPage';
import { ShareImageButton } from '../share/ShareImage';
import { SetsRow } from '../room/SetsPanel';
import { CopyButton, TeamName } from '../room/ui';

/** /result/:resultId — read-only shared result. */
export function ResultPage() {
  const { resultId = '' } = useParams();
  const { t } = useI18n();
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
      <Notice title={t('result.expired.title')} body={t('result.expired.body')} />
    ) : error === 'not_found' ? (
      <Notice title={t('result.notFound.title')} body={t('result.notFound.body')} />
    ) : (
      <Notice title={t('result.error')} body={error} />
    );
  if (!doc) return <Notice title={t('room.loading')} />;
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

export function ResultView({ doc }: { doc: ResultDoc }) {
  const { t, lang } = useI18n();
  const roster = useMemo(() => indexRoster(doc.roster), [doc.roster]);
  const teamNames = shownTeamNames(doc.teamNames, doc.sideNames, t);
  const d: DescribeCtx = { t, lang, ruleset: doc.ruleset, roster, teamNames, sideNames: doc.sideNames, includeNames: false };
  const history = publicHistory(doc.history);
  // As the draft ended: entries an undo took back are not listed twice.
  const draftEntries = finalDraftEntries(doc.history);
  const tosses = draftEntries.filter((e) => e.type === 'toss');
  const bans = draftEntries.flatMap((e) => (e.type === 'ban' ? [e] : []));
  const url = `${location.origin}/result/${doc.resultId}`;
  useEffect(() => {
    const prev = document.title;
    document.title = `${doc.roomTitle} — ${t('result.title')}`;
    return () => {
      document.title = prev;
    };
  }, [doc.roomTitle, t]);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted">
          {t('app.name')} · {t('result.title')}
        </span>
        <LangSwitch />
      </div>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{doc.roomTitle}</h1>
        <p className="flex flex-wrap items-center gap-2">
          <TeamName slot="team1" names={teamNames} />
          <span className="text-muted">vs</span>
          <TeamName slot="team2" names={teamNames} />
        </p>
        <p className="text-sm text-muted">
          {t('result.completed')}
          {t('room.list.colon')}
          {fmtDateTime(lang, doc.completedAt)} · {t('result.expires', { date: fmtDateTime(lang, doc.expiresAt) })}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <CopyButton size="md" text={resultAsText(d, doc, url)} label={t('result.copyText')} />
          <CopyButton size="md" text={url} label={t('result.copyLink')} />
          <ShareImageButton
            size="md"
            input={{ d, title: doc.roomTitle, completedAt: doc.completedAt, sets: doc.sets, history: doc.history, url }}
          />
        </div>
      </header>

      <section>
        <h2 className="mb-2 text-lg font-semibold">{t('result.sets')}</h2>
        <SetsRow sets={doc.sets} d={d} roster={roster} setCount={doc.ruleset.setCount} sides={doc.ruleset.sides} large />
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-lg border border-border bg-surface p-3">
          <h2 className="mb-2 font-semibold">{t('result.bans')}</h2>
          <ul className="space-y-1 text-sm">
            {(['team1', 'team2'] as const).map((s) => {
              const list = bans.filter((b) => b.team === s && !b.random);
              return (
                <li key={s} className="flex flex-wrap gap-x-2">
                  <TeamName slot={s} names={teamNames} />
                  <span>{list.length ? list.map((b) => killerName(d, b.killer)).join(t('room.list.sep')) : '—'}</span>
                </li>
              );
            })}
            {bans.some((b) => b.random || !b.team) && (
              <li className="flex flex-wrap gap-x-2">
                <span className="font-semibold text-muted">{t('result.randomBans')}</span>
                <span>
                  {bans
                    .filter((b) => b.random || !b.team)
                    .map((b) => killerName(d, b.killer))
                    .join(t('room.list.sep'))}
                </span>
              </li>
            )}
          </ul>
        </section>
        <section className="rounded-lg border border-border bg-surface p-3">
          <h2 className="mb-2 font-semibold">{t('result.tosses')}</h2>
          {tosses.length ? (
            <ul className="space-y-1 text-sm">
              {tosses.map((e, i) => (
                <li key={i}>⚄ {describeDraftEntry(d, e)}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t('result.noTosses')}</p>
          )}
        </section>
      </div>

      <section className="rounded-lg border border-border bg-surface p-3">
        <h2 className="mb-2 font-semibold">{t('result.history')}</h2>
        <div className="text-sm">
          <HistoryList d={d} history={history} />
        </div>
        <div className="mt-3 border-t border-border pt-3">
          <HistoryDownload d={d} history={history} room={doc.roomTitle} resultUrl={url} />
        </div>
      </section>

      <section className="rounded-lg border border-border bg-surface p-3">
        <h2 className="mb-2 font-semibold">{t('result.rules')}</h2>
        <div className="text-sm">
          <RulesView d={d} ruleset={doc.ruleset} roster={roster} title={doc.roomTitle} />
        </div>
      </section>
    </main>
  );
}
