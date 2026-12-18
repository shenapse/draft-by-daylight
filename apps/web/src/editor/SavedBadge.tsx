import { cx } from '../components/ui';
import { useI18n } from '../i18n';
import type { SavedPool, SavedRuleset } from './storage';

/** Where a saved item lives: only in this browser, or on the server (and what this browser's link allows). */
export function SavedBadge({ entry, className }: { entry: SavedRuleset | SavedPool; className?: string }) {
  const { t } = useI18n();
  const s = entry.server;
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[11px] leading-4 font-medium whitespace-nowrap',
        s ? 'border-focus/50 text-focus' : 'border-border-strong text-muted',
        className,
      )}
    >
      <span aria-hidden="true">{s ? '☁' : '▣'}</span>
      {s ? t(s.access === 'manage' ? 'saved.badge.manage' : 'saved.badge.copy') : t('saved.badge.local')}
    </span>
  );
}
