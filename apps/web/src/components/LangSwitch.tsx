import { LANGS } from '@pb/core';
import { useI18n } from '../i18n';

// Heights and corners follow the buttons of the same size (components/ui/button.ts).
const SIZE = {
  sm: { group: 'h-7 text-xs', item: 'px-2.5' },
  nav: { group: 'h-8 text-[13px]', item: 'px-3' },
};

/** Per-viewer language. Changing it affects only this browser. */
export function LangSwitch({ size = 'sm' }: { size?: keyof typeof SIZE }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t('lang.label')}
      className={`inline-flex items-stretch overflow-hidden rounded-lg border border-border ${SIZE[size].group}`}
    >
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
          className={`${SIZE[size].item} ${
            lang === l ? 'bg-surface-3 font-semibold text-fg' : 'font-medium text-muted hover:text-fg ja:font-normal'
          }`}
        >
          {t(`lang.${l}`)}
        </button>
      ))}
    </div>
  );
}
