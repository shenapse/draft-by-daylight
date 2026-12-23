import { Fragment } from 'react';
import { Link } from 'react-router';
import { useI18n, type MessageKey } from '../i18n';
import { guidePath, type GuideAnchor } from './anchors';
import { GUIDE_COMMON } from './common';

/**
 * A line of a guide's text: **strong**, {{key}} as the current name of a button, section or setting,
 * and [[anchor]] as a link to a place in the guides, by its title.
 */
export function Rich({ text }: { text: string }) {
  const { t, lang } = useI18n();
  return text.split(/(\*\*.+?\*\*|\{\{[\w.]+\}\}|\[\[[\w-]+\]\])/).map((part, i) => {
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
    if (part.startsWith('[[')) {
      const to = part.slice(2, -2) as GuideAnchor;
      return (
        <Link key={i} to={guidePath(to)} className="text-fg underline decoration-border-strong underline-offset-2 hover:decoration-fg">
          {GUIDE_COMMON[lang].titles[to]}
        </Link>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}
