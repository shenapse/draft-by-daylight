import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Button, Notice, Section, StatusIcon } from '../../components/ui';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { sectionAnchor, useEditor } from '../context';
import { phasesOf } from '../model';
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
  const { mode, state, ruleset, teamName, preview } = useEditor();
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
  const steps = phasesOf(ruleset.blocks).reduce((n, p) => n + p.steps.length, 0);
  const needToken = mode === 'create';
  const blocked = errors > 0 || submitting || (needToken && !token);

  return (
    <Section id={sectionAnchor('review')} title={t('editor.sec.review')}>
      <dl className="mb-3 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_1fr]">
        <Item label={t('editor.room.roomTitle')}>{c.title.trim() || <span className="text-faint">—</span>}</Item>
        <Item label={t('editor.review.teams')}>
          <span className="text-team1">■</span> {teamName('team1')} <span className="text-muted">vs</span> <span className="text-team2">■</span> {teamName('team2')}
        </Item>
        <Item label={t('editor.room.mode')}>
          {t(c.mode === 'staffed' ? 'editor.room.staffed' : 'editor.room.selfService')} ·{' '}
          {t(c.mode === 'selfService' || c.startMode === 'auto' ? 'editor.room.startAuto' : 'editor.room.startStaff')} ·{' '}
          {t(c.joinMode === 'perTeam' ? 'editor.room.joinPerTeam' : 'editor.room.joinOpen')}
        </Item>
        <Item label={t('editor.review.draft')}>
          {t('editor.review.draftValue', {
            pool: ruleset.pool.length,
            sets: ruleset.setCount,
            steps,
            seq: t(state.seq === 'simple' ? 'editor.seq.simple' : 'editor.seq.custom'),
          })}
          {preview.ok && <span className="text-muted"> · {t('editor.review.left', { n: preview.value.remainingAtEnd })}</span>}
        </Item>
        <Item label={t('editor.review.maps')}>{t('editor.review.mapsValue', { n: Object.keys(ruleset.killerMaps).length })}</Item>
        <Item label={t('editor.sec.timer')}>
          {ruleset.timer.defaultSec === null ? t('editor.timer.off') : t('editor.review.timerValue', { n: ruleset.timer.defaultSec })}
        </Item>
        <Item label={t('editor.room.teamSize')}>
          {c.maxTeamMembers == null ? t('editor.room.teamSizeOff') : t('editor.review.teamSizeValue', { n: c.maxTeamMembers })}
        </Item>
        <Item label={t('editor.room.grace')}>{t('editor.review.graceValue', { n: c.captainGraceSec })}</Item>
      </dl>

      <p className="mb-3 flex items-center gap-2 text-sm" aria-live="polite">
        <StatusIcon tone={errors ? 'error' : warnings ? 'warn' : 'ok'} />
        {errors ? t('editor.review.hasErrors', { n: errors }) : warnings ? t('editor.review.warningsOnly', { n: warnings }) : t('editor.review.ready')}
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

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}
