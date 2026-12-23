// Ways into the guides: a link to one place in the organizer guide, and the switch between the
// player and the organizer guide.
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { guidePath, type GuideAnchor } from '../guide/anchors';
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

export function GuideSwitch({ current }: { current: 'player' | 'organizer' }) {
  const t = useT();
  return (
    <nav aria-label={t('guide.switch')} className="mb-5 flex">
      <div className="inline-flex max-w-full rounded-lg border border-border bg-surface p-0.5 max-sm:w-full">
        {(['player', 'organizer'] as const).map((g) => (
          <Link
            key={g}
            to={g === 'player' ? '/guide' : guidePath()}
            aria-current={g === current ? 'page' : undefined}
            className={cx(
              'flex min-h-9 flex-1 items-center justify-center rounded-md px-4 text-center text-sm font-semibold sm:whitespace-nowrap',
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
