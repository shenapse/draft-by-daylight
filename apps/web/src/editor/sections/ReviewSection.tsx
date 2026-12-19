import { useCallback, useEffect, useState } from 'react';
import { Button, Notice, Section, StatusIcon } from '../../components/ui';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { sectionAnchor, useEditor } from '../context';
import { RoomSummary } from '../RoomSummary';
import { TitleExample } from '../TemplateSaveDialog';
import { Turnstile } from '../Turnstile';

export function ReviewSection({
  errors,
  warnings,
  submitLabel,
  submitting,
  submitError,
  turnstileReset,
  onSubmit,
  onCancel,
}: {
  errors: number;
  warnings: number;
  submitLabel: string;
  submitting: boolean;
  submitError: string | null;
  turnstileReset: number;
  onSubmit: (token: string) => void;
  onCancel?: () => void;
}) {
  const { t, lang } = useI18n();
  const { mode, state, ruleset, preview } = useEditor();
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const [configFailed, setConfigFailed] = useState(false);
  const [token, setToken] = useState<string | null>(null);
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

  const c = state.config;
  const template = mode === 'template';
  const needToken = mode === 'create';
  const blocked = errors > 0 || submitting || (needToken && !token);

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

      <p className="mb-3 flex items-center gap-2 text-sm" aria-live="polite">
        <StatusIcon tone={errors ? 'error' : warnings ? 'warn' : 'ok'} />
        {errors ? t('editor.review.hasErrors', { n: errors }) : warnings ? t('editor.review.warningsOnly', { n: warnings }) : t(template ? 'editor.template.ready' : 'editor.review.ready')}
      </p>

      {needToken && (
        <div className="mb-3">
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
                onToken={setToken}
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

      {submitError && (
        <Notice tone="error" className="mb-3">
          <span role="alert">{submitError}</span>
        </Notice>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" size="lg" disabled={blocked} onClick={() => onSubmit(token ?? '')}>
          {submitting ? t('editor.review.submitting') : submitLabel}
        </Button>
        {onCancel && (
          <Button variant="ghost" size="lg" onClick={onCancel}>
            {t('btn.cancel')}
          </Button>
        )}
        {blocked && !submitting && (
          <span className="text-xs text-muted">
            {errors > 0 ? t('editor.review.fixFirst') : needToken && !token ? t('editor.review.waitHuman') : null}
          </span>
        )}
      </div>
    </Section>
  );
}
