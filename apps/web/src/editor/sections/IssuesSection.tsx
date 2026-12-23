import type { RulesetIssue } from '@pb/core';
import { GuideLink } from '../../components/GuideLink';
import { Notice, Section, StatusIcon, cx } from '../../components/ui';
import { useI18n, type MessageKey } from '../../i18n';
import { fieldAnchor, sectionAnchor, useEditor } from '../context';
import { issueAnchor, issueMessage, issueSection, issueWhere, type DescribeCtx } from '../describe';

export function IssuesSection({ issues }: { issues: RulesetIssue[] }) {
  const { t, lang } = useI18n();
  const { roomIssues: room, validation, reveal, teamName, blockName } = useEditor();
  const c: DescribeCtx = { t, lang, teamName, blockName };
  const all = [
    ...room.map((r) => ({
      severity: r.severity,
      message: t(`editor.roomIssue.${r.field}` as MessageKey),
      where: t('editor.sec.room'),
      go: () => reveal(fieldAnchor(r.field), 'room'),
    })),
    ...issues.map((i) => ({
      severity: i.severity,
      message: issueMessage(i, c),
      where: issueWhere(i, c) ?? t(`editor.sec.${issueSection(i)}`),
      go: () => reveal(issueAnchor(i), issueSection(i)),
    })),
  ].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
  const errors = all.filter((x) => x.severity === 'error').length;
  const warnings = all.length - errors;

  return (
    <Section
      id={sectionAnchor('issues')}
      title={t('editor.sec.issues')}
      description={<GuideLink to="check-errors">{t('guide.link.issues')}</GuideLink>}
      status={
        <span className="text-xs font-normal text-muted" aria-live="polite">
          {t('editor.issues.count', { errors, warnings })}
        </span>
      }
    >
      {!validation.ok && (
        <Notice tone="warn" className="mb-2">
          {t('editor.issues.engineMissing')}
        </Notice>
      )}
      {all.length === 0 ? (
        <p className="flex items-center gap-2 text-sm">
          <StatusIcon tone="ok" />
          {t('editor.issues.none')}
        </p>
      ) : (
        <ul className="grid gap-1">
          {all.map((x, k) => (
            <li key={k}>
              <button
                type="button"
                onClick={x.go}
                className={cx(
                  'flex w-full items-start gap-2 rounded-md border bg-bg/40 px-2.5 py-1.5 text-left text-sm hover:bg-surface-2',
                  x.severity === 'error' ? 'border-ban/50' : 'border-warn/40',
                )}
              >
                <StatusIcon tone={x.severity === 'error' ? 'error' : 'warn'} className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="mr-1.5 text-xs font-semibold">{t(x.severity === 'error' ? 'editor.issues.error' : 'editor.issues.warning')}</span>
                  {x.message}
                  <span className="mt-0.5 block text-xs text-muted">{x.where}</span>
                </span>
                <span className="shrink-0 self-center text-xs text-muted">{t('editor.issues.show')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
