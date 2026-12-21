import { useCallback, useEffect, useState } from 'react';
import { Button, Notice, Section, StatusIcon } from '../../components/ui';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { HUMAN_ANCHOR, sectionAnchor, useEditor } from '../context';
import { RoomSummary } from '../RoomSummary';
import { TitleExample } from '../TemplateSaveDialog';
import { Turnstile } from '../Turnstile';

/** What will be made, and the human check. The button itself is in the bar at the bottom of the view. */
export function ReviewSection({
  ready,
  errors,
  warnings,
  waiting,
  turnstileReset,
  onToken,
  onCheckFailed,
}: {
  /** Nothing stops a submit, shown or not. */
  ready: boolean;
  /** Problems on show. */
  errors: number;
  warnings: number;
  /** The user asked to continue and only the human check is missing. */
  waiting: boolean;
  turnstileReset: number;
  onToken: (token: string | null) => void;
  onCheckFailed: () => void;
}) {
  const { t, lang } = useI18n();
  const { mode, state, ruleset, preview } = useEditor();
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const [configFailed, setConfigFailed] = useState(false);
  const [widgetFailed, setWidgetFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const loadConfig = useCallback(() => {
    setConfigFailed(false);
    api.config().then(
      (c) => setSiteKey(c.turnstileSiteKey),
      () => setConfigFailed(true),
    );
  }, []);
  useEffect(() => {
    if (mode === 'create') loadConfig();
  }, [mode, loadConfig]);

  const checkFailed = configFailed || widgetFailed;
  useEffect(() => {
    if (checkFailed && waiting) onCheckFailed();
  }, [checkFailed, waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  const c = state.config;
  const template = mode === 'template';
  const needToken = mode === 'create';
  const status = errors
    ? t('editor.review.hasErrors', { n: errors })
    : !ready
      ? null
      : warnings
        ? t('editor.review.warningsOnly', { n: warnings })
        : t(template ? 'editor.template.ready' : 'editor.review.ready');

  return (
    <Section id={sectionAnchor('review')} title={t(template ? 'editor.template.review' : 'editor.sec.review')}>
      <div className="mb-3">
        <RoomSummary
          titleLabel={t(template ? 'editor.template.titleText' : 'editor.room.roomTitle')}
          title={
            template ? (
              <TitleExample text={c.title} appendDate={state.template?.appendDate ?? true} fallback={state.template?.name || t('editor.template.name')} />
            ) : (
              c.title.trim() || <span className="text-faint">—</span>
            )
          }
          config={c}
          ruleset={ruleset}
          seq={state.seq}
          remaining={preview.ok ? preview.value.remainingAtEnd : undefined}
        />
      </div>

      <p className="flex items-center gap-2 text-sm empty:hidden" aria-live="polite">
        {status && (
          <>
            <StatusIcon tone={errors ? 'error' : warnings ? 'warn' : 'ok'} />
            {status}
          </>
        )}
      </p>

      {needToken && (
        <div id={HUMAN_ANCHOR} className="mt-3 scroll-mt-16 rounded-md">
          <p className="mb-1 text-xs font-medium text-muted">{t('editor.review.human')}</p>
          {configFailed ? (
            <Notice tone="error">
              {t('editor.review.configFailed')}{' '}
              <Button size="sm" onClick={loadConfig}>
                {t('editor.retry')}
              </Button>
            </Notice>
          ) : siteKey ? (
            <>
              <Turnstile
                key={attempt}
                siteKey={siteKey}
                lang={lang}
                resetKey={turnstileReset}
                onToken={onToken}
                onError={setWidgetFailed}
              />
              {widgetFailed && (
                <Notice tone="error" className="mt-1">
                  {t('editor.review.widgetFailed')}{' '}
                  <Button
                    size="sm"
                    onClick={() => {
                      setWidgetFailed(false);
                      setAttempt((n) => n + 1);
                    }}
                  >
                    {t('editor.retry')}
                  </Button>
                </Notice>
              )}
            </>
          ) : (
            <p className="text-sm text-muted">{t('editor.review.loading')}</p>
          )}
        </div>
      )}
      {waiting && !checkFailed && (
        <p role="status" className="mt-2 text-xs text-muted">
          {t('editor.review.waitHuman')}
        </p>
      )}
    </Section>
  );
}
