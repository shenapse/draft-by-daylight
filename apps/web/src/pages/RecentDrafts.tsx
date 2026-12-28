import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button, buttonClass, cx, IconButton, IconCheck, IconClose, IconDown } from '../components/ui';
import { useI18n, type MessageKey } from '../i18n';
import { listRecent, onRecentChange, pruneRecent, removeRecent, saveRecent, type RecentDraft, type RecentStatus } from '../lib/recent';
import { shownTeamNames } from '../lib/sideNames';

const SHOWN = 3;

const STATUS: Record<RecentStatus, { label: MessageKey; className: string }> = {
  drafting: { label: 'home.recent.status.drafting', className: '' },
  complete: { label: 'home.recent.status.complete', className: 'font-semibold text-warn' },
  finalized: { label: 'home.recent.status.finalized', className: 'font-semibold text-pick-text' },
};

/** Home: the way back to drafts of the last days, for whoever closed a room or result. Absent without any. */
export function RecentDrafts() {
  const { t } = useI18n();
  const [list, setList] = useState(() => listRecent());
  const [all, setAll] = useState(false);
  const [removed, setRemoved] = useState<RecentDraft | null>(null);
  /** The room whose link takes the focus once its row is back. */
  const [restored, setRestored] = useState<string | null>(null);
  const undoRef = useRef<HTMLSpanElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  useEffect(() => {
    pruneRecent();
    return onRecentChange(() => setList(listRecent()));
  }, []);

  // The button that had the focus is gone after either action.
  useEffect(() => {
    if (removed) undoRef.current?.querySelector('button')?.focus();
  }, [removed]);
  useEffect(() => {
    if (!restored) return;
    listRef.current?.querySelector<HTMLElement>(`[data-room="${restored}"] a`)?.focus();
    setRestored(null);
  }, [restored]);

  if (!list.length && !removed) return null;

  const undo = (entry: RecentDraft) => {
    saveRecent(entry);
    if (listRecent().findIndex((e) => e.roomId === entry.roomId) >= SHOWN) setAll(true);
    setRemoved(null);
    setRestored(entry.roomId);
  };

  return (
    <section aria-labelledby="recent-h" className="mb-5" data-testid="recent-drafts">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 id="recent-h" className="text-lg font-semibold">
          {t('home.recent.title')}
        </h2>
        {list.length > SHOWN && (
          <Button variant="ghost" size="sm" aria-controls={listId} onClick={() => setAll((v) => !v)}>
            {/* The label tells the state, so no aria-expanded on top of it. */}
            {all ? t('home.recent.showLess') : t('home.recent.showAll', { n: list.length })}
            <IconDown className={cx('size-3.5 transition-transform', all && 'rotate-180')} />
          </Button>
        )}
      </div>
      <p className="mb-2 text-xs text-muted">{t('home.recent.hint')}</p>
      {list.length > 0 && (
        <ul ref={listRef} id={listId} className="grid gap-1.5">
          {(all ? list : list.slice(0, SHOWN)).map((e) => (
            <RecentRow
              key={e.roomId}
              entry={e}
              onRemove={() => {
                removeRecent(e.roomId);
                setRemoved(e);
              }}
            />
          ))}
        </ul>
      )}
      <div className={cx('flex flex-wrap items-center gap-2 text-xs text-muted', removed && 'mt-2')}>
        <span role="status" className="min-w-0 break-words">
          {removed && t('home.recent.removed', { name: removed.title })}
        </span>
        {removed && (
          <span ref={undoRef}>
            <Button size="sm" onClick={() => undo(removed)}>
              {t('home.recent.undo')}
            </Button>
          </span>
        )}
      </div>
    </section>
  );
}

function RecentRow({ entry: e, onRemove }: { entry: RecentDraft; onRemove: () => void }) {
  const { t, lang } = useI18n();
  const id = useId();
  const nameId = `${id}-name`;
  const actionId = `${id}-action`;
  const teams = e.teamNames.some(Boolean) ? shownTeamNames(e.teamNames, e.sideNames, t).join(' vs ') : null;
  const status = STATUS[e.status];
  // No year: entries are days old.
  const date = new Intl.DateTimeFormat(lang === 'ja' ? 'ja-JP' : 'en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(e.updatedAt);
  return (
    <li
      data-room={e.roomId}
      className="relative flex min-w-0 items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 hover:border-border-strong has-[a:focus-visible]:border-focus"
    >
      <div className="min-w-0 flex-1">
        <p id={nameId} className="font-medium break-words max-sm:line-clamp-2 sm:truncate">
          {e.title}
        </p>
        <div className="text-xs text-muted sm:flex sm:items-baseline sm:gap-1.5">
          {teams && (
            <>
              <p className="truncate">{teams}</p>
              <span aria-hidden className="max-sm:hidden">
                ·
              </span>
            </>
          )}
          <p className="shrink-0">
            <span className={cx('inline-flex items-baseline gap-1', status.className)}>
              {e.status === 'finalized' && <IconCheck className="size-3.5 self-center" />}
              {t(status.label)}
            </span>{' '}
            · <time className="whitespace-nowrap" dateTime={new Date(e.updatedAt).toISOString()}>{date}</time>
          </p>
        </div>
      </div>
      {/* The link covers the whole row; the remove button sits above it. */}
      <Link
        id={actionId}
        to={e.resultId ? `/result/${e.resultId}` : `/r/${e.roomId}`}
        title={e.title}
        aria-labelledby={`${actionId} ${nameId}`}
        className={buttonClass('secondary', 'sm', 'after:absolute after:inset-0 after:rounded-md')}
      >
        {t(e.resultId ? 'room.finalize.open' : 'home.recent.openRoom')}
      </Link>
      <IconButton label={t('home.recent.remove', { name: e.title })} className="relative z-10 size-9" onClick={onRemove}>
        <IconClose />
      </IconButton>
    </li>
  );
}
