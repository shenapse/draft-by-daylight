import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LangSwitch } from '../components/LangSwitch';
import { useT } from '../i18n';

/** Header with the product name (links home) and the language switch. */
export function PageShell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  const t = useT();
  return (
    <div className="min-h-dvh">
      <header className="border-b border-border">
        <div className={`mx-auto flex h-12 items-center justify-between gap-3 px-3 sm:px-4 ${wide ? 'max-w-6xl' : 'max-w-4xl'}`}>
          <Link to="/" className="text-sm font-semibold tracking-tight hover:text-white">
            {t('app.name')}
          </Link>
          <LangSwitch />
        </div>
      </header>
      <main className={`mx-auto px-3 py-4 sm:px-4 sm:py-6 ${wide ? 'max-w-6xl' : 'max-w-4xl'}`}>{children}</main>
    </div>
  );
}
