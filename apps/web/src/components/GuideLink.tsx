// Ways into the guides: a link to one place in them, and the ways from one guide to the others.
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { GUIDE_PATHS, guidePath, type GuideAnchor, type GuideId } from '../guide/anchors';
import { useT } from '../i18n';
import { cx, IconExternal } from './ui';

/** Opens in a new tab: whatever is being edited or run on this page stays as it is. */
export function GuideLink({ to, children, className }: { to: GuideAnchor; children: ReactNode; className?: string }) {
  const t = useT();
  return (
    <Link
      to={guidePath(to)}
      target="_blank"
      rel="noopener"
      className={cx('inline-flex items-center gap-1 whitespace-nowrap', className ?? 'text-xs text-muted underline hover:text-fg')}
      data-testid={`guide-link-${to}`}
    >
      {children}
      <IconExternal className="size-3" />
      <span className="sr-only">{t('guide.newTab')}</span>
    </Link>
  );
}

const GUIDES: readonly GuideId[] = ['player', 'room', 'organizer'];

/** The guides by what the reader wants to do. */
export function GuideSwitch({ current }: { current: GuideId }) {
  const t = useT();
  return (
    <nav aria-label={t('guide.switch')} className="mb-5 flex">
      <div className="inline-flex max-w-full rounded-lg border border-border bg-surface p-0.5 max-sm:w-full">
        {GUIDES.map((g) => (
          <Link
            key={g}
            to={GUIDE_PATHS[g]}
            aria-current={g === current ? 'page' : undefined}
            className={cx(
              'flex min-h-9 flex-1 items-center justify-center rounded-md px-2 py-1 text-center text-xs leading-tight font-semibold break-keep sm:px-4 sm:text-sm sm:whitespace-nowrap',
              g === current ? 'bg-surface-3 text-fg' : 'text-muted hover:text-fg',
            )}
            data-testid={`guide-switch-${g}`}
          >
            {t(`guide.switch.${g}`)}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** At the end of a guide: the other two, and what each is for. */
export function GuideNext({ current }: { current: GuideId }) {
  const t = useT();
  return (
    <nav aria-labelledby="guide-next-h" className="border-t border-border pt-5" data-testid="guide-next">
      <h2 id="guide-next-h" className="mb-2 text-sm font-semibold">
        {t('guide.next')}
      </h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {GUIDES.filter((g) => g !== current).map((g) => (
          <li key={g}>
            <Link to={GUIDE_PATHS[g]} className="block h-full rounded-lg border border-border bg-surface px-4 py-3 hover:border-border-strong hover:bg-surface-2">
              <span className="block text-sm font-bold">{t(`guide.switch.${g}`)}</span>
              <span className="mt-0.5 block text-xs text-muted">{t(`guide.next.${g}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
