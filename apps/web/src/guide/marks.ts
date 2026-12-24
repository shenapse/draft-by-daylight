// The marks allowed in the text of the guides, shown by Rich.tsx and read as plain text by the search.
import type { Lang } from '@pb/core';
import type { MessageKey, TFn } from '../i18n';
import type { GuideAnchor } from './anchors';
import { GUIDE_COMMON } from './common';

/** Splits a text into marks and what is between them. */
export const MARKS = /(\*\*.+?\*\*|\{\{[\w.]+\}\}|\[\[[\w-]+\]\])/;

/** The current name of a button, section or setting, for its mark `{{key}}`. */
export function labelName(mark: string, lang: Lang, t: TFn): string {
  // Some labels end in a colon where they are shown.
  const name = t(mark.slice(2, -2) as MessageKey).replace(/[:：]\s*$/, '');
  return lang === 'ja' ? `「${name}」` : `“${name}”`;
}

/** A text as the reader sees it, without its marks. */
export function plainText(text: string, lang: Lang, t: TFn): string {
  return text
    .split(MARKS)
    .map((part) => {
      if (part.startsWith('**')) return plainText(part.slice(2, -2), lang, t);
      if (part.startsWith('{{')) return labelName(part, lang, t);
      if (part.startsWith('[[')) return GUIDE_COMMON[lang].titles[part.slice(2, -2) as GuideAnchor];
      return part;
    })
    .join('')
    .replaceAll('\u200b', '');
}
