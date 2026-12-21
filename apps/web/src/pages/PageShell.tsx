import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LangSwitch } from '../components/LangSwitch';
import { buttonClass } from '../components/ui';
import { useT } from '../i18n';

/** Header with the product name (links home), practice draft link and the language switch. */
export function PageShell({ children, wide, home }: { children: ReactNode; wide?: boolean; home?: boolean }) {
  const t = useT();
  return (
    <div className="min-h-dvh">
      <header className="border-b border-border">
        <div className={`mx-auto flex items-center justify-between gap-3 px-3 sm:px-4 ${home ? 'py-4' : 'h-12'} ${wide ? 'max-w-6xl' : 'max-w-4xl'}`}>
          {home ? (
            <h1 className="text-xl font-bold tracking-tight sm:text-3xl">{t('app.name')}</h1>
          ) : (
            <Link to="/" className="text-sm font-semibold tracking-tight hover:text-white">
              {t('app.name')}
            </Link>
          )}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Link to="/guide" className={buttonClass('ghost', 'sm')} data-testid="nav-guide">
              {t('guide.nav')}
            </Link>
            <Link to="/tutorial" className={buttonClass('ghost', 'sm')} data-testid="nav-tutorial">
              {t('tutorial.nav')}
            </Link>
            <LangSwitch />
          </div>
        </div>
      </header>
      <main className={`mx-auto px-3 py-4 sm:px-4 sm:py-6 ${wide ? 'max-w-6xl' : 'max-w-4xl'}`}>{children}</main>
    </div>
  );
}
