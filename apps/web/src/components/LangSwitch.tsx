import { LANGS } from '@pb/core';
import { useI18n } from '../i18n';

/** Per-viewer language. Changing it affects only this browser. */
export function LangSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <div role="group" aria-label={t('lang.label')} className="inline-flex overflow-hidden rounded-md border border-border text-xs">
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
          className={`px-2 py-1 ${lang === l ? 'bg-surface-3 text-fg' : 'text-muted hover:text-fg'}`}
        >
          {t(`lang.${l}`)}
        </button>
      ))}
    </div>
  );
}
