import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LangSwitch } from '../components/LangSwitch';
import { buttonClass, LogoMark } from '../components/ui';
import { useT } from '../i18n';

/** Header with the product name (links home), guide and language switch. */
export function PageShell({ children, wide, home }: { children: ReactNode; wide?: boolean; home?: boolean }) {
  const t = useT();
  return (
    <div className="min-h-dvh">
      <header className="border-b border-border">
        <div className={`mx-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 sm:px-4 ${home ? 'py-4' : 'min-h-12 py-2'} ${wide ? 'max-w-6xl' : 'max-w-4xl'}`}>
          {home ? (
            <h1 aria-label={t('app.name')} className="flex items-center gap-2.5 sm:gap-4">
              <LogoMark className="size-10 sm:size-14" />
              {/* "Draft" at 2.32em is as wide as "by Daylight" in Plus Jakarta Sans (800 / 500). */}
              <span className="flex flex-col gap-1 text-xs sm:gap-1.5 sm:text-sm">
                <span className="text-[2.32em] leading-none font-extrabold tracking-[-0.03em]">Draft</span>
                <span className="leading-none font-medium tracking-[0.02em] text-muted">by Daylight</span>
              </span>
            </h1>
          ) : (
            <Link to="/" className="flex items-center gap-2 text-sm font-semibold tracking-tight hover:text-white">
              <LogoMark />
              {t('app.name')}
            </Link>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap sm:gap-2">
            <Link to="/guide" className={buttonClass('ghost', 'nav')} data-testid="nav-guide">
              {t('guide.nav')}
            </Link>
            <LangSwitch size="nav" />
          </div>
        </div>
      </header>
      <main className={`mx-auto px-3 py-4 sm:px-4 sm:py-6 ${wide ? 'max-w-6xl' : 'max-w-4xl'}`}>{children}</main>
    </div>
  );
}
