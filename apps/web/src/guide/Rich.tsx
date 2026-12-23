import { Fragment } from 'react';
import { useI18n, type MessageKey } from '../i18n';

/**
 * A line of the guide's text (guide/content.ts): **strong**, and {{key}} as the current name of a
 * button, section or setting.
 */
export function Rich({ text }: { text: string }) {
  const { t, lang } = useI18n();
  return text.split(/(\*\*.+?\*\*|\{\{[\w.]+\}\})/).map((part, i) => {
    if (part.startsWith('**'))
      return (
        <strong key={i} className="font-semibold text-fg">
          <Rich text={part.slice(2, -2)} />
        </strong>
      );
    if (part.startsWith('{{')) {
      // Some labels end in a colon where they are shown.
      const name = t(part.slice(2, -2) as MessageKey).replace(/[:：]\s*$/, '');
      return (
        <span key={i} className="font-medium text-fg">
          {lang === 'ja' ? `「${name}」` : `“${name}”`}
        </span>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}
