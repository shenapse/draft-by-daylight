import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { buttonClass, StatusIcon } from '../components/ui';
import { useT } from '../i18n';
import { PageShell } from './PageShell';

/**
 * A page that has nothing to show but a message: not found, expired, a broken link, loading.
 * One sentence, at most one line of detail, and one obvious thing to do. The header leads home.
 */
export function StatusScreen({
  title,
  body,
  tone = 'warn',
  children,
  createRoom = true,
}: {
  title: string;
  body?: string;
  /** `null` shows no icon (loading). */
  tone?: 'info' | 'warn' | 'error' | null;
  /** The main thing to do here, when there is one: "Create a room" then steps back to a plain button. */
  children?: ReactNode;
  createRoom?: boolean;
}) {
  const t = useT();
  return (
    <PageShell>
      <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-4 py-8 text-center">
        {tone && <StatusIcon tone={tone} className="size-10" />}
        <h1 className="text-xl font-semibold text-balance sm:text-2xl">{title}</h1>
        {body && <p className="text-sm text-balance text-muted">{body}</p>}
        {(children || createRoom) && (
          <div className="mt-2 flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:justify-center">
            {children}
            {createRoom && (
              <Link to="/" className={buttonClass(children ? 'secondary' : 'primary', 'lg')} data-testid="status-create-room">
                {t('notFound.createRoom')}
              </Link>
            )}
          </div>
        )}
      </div>
    </PageShell>
  );
}

export function NotFoundPage() {
  const t = useT();
  return <StatusScreen title={t('notFound.page')} />;
}
