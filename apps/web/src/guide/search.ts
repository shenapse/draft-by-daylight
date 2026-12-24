// The search of the two long guides. It looks through the text of one guide, in the current language,
// which is loaded with the page anyway.
import type { ChapterId, GuideAnchor, PartId } from './anchors';
import type { OrganizerContent } from './organizerContent';
import type { RoomContent } from './roomContent';

/** The text at every place of a guide, line by line, with its marks. */
export type GuideTexts = Partial<Record<GuideAnchor, string[]>>;

const line = (...xs: (string | undefined)[]) => xs.filter(Boolean).join(' — ');

export function roomTexts(c: RoomContent): GuideTexts {
  const { model: m, life, builder: b } = c;
  const texts: GuideTexts = {};
  for (const [id, lead] of Object.entries(c.leads)) texts[id as ChapterId] = [lead];
  for (const [id, w] of Object.entries(c.ways)) texts[id as PartId] = [w.when, ...w.steps];
  for (const [id, s] of Object.entries(c.specs))
    texts[id as PartId] = [s.what, s.where, ...(s.choices ?? []).map((x) => line(x.name, x.body)), ...s.rules, ...(s.example ? [s.example] : [])];
  texts['live-powers']!.push(...c.powers.map((x) => line(x.action, `${c.labels.staffed}: ${x.staffed}`, `${c.labels.self}: ${x.self}`)));
  texts['simple-order']!.push(c.orderExample);
  texts['overview-model'] = [m.lead, ...[m.template, m.config, m.ruleset, ...m.inRuleset, m.room, m.result].map((x) => line(x.name, x.body)), ...m.points];
  texts['overview-life'] = [...life.rows.map((r) => line(...r)), life.note];
  texts['simple-try'] = [b.lead, b.pool, b.bans, b.sets, line(b.time, b.timeNote), b.extra, line(b.swap, b.swapHint), line(b.save, b.saveHint)];
  texts['check-errors'] = [c.errors.lead, ...c.errors.list.map((x) => line(x.what, x.fix))];
  return texts;
}

export function organizerTexts(c: OrganizerContent): GuideTexts {
  const { plan, examples, design: d, recipes: r, prepare: p } = c;
  const texts: GuideTexts = {};
  for (const [id, lead] of Object.entries(c.leads)) texts[id as ChapterId] = [lead];
  texts['plan-tool'] = [...plan.rows.map((x) => line(...x)), plan.note];
  texts['plan-order'] = plan.order;
  texts.example!.push(examples.note);
  for (const x of examples.list) texts[x.part] = [x.fits, x.assumes, x.flow, ...x.why, ...x.watch, ...x.changes.map((y) => line(y.want, y.how, y.effect))];
  texts['design-presets'] = [d.presetLead, ...d.presets.map((x) => line(x.use, d.presetSetup(x.sets, x.pool, x.bans), x.why)), d.presetNote];
  for (const x of d.topics) texts[x.id] = [line(d.recommended, x.pick), x.why, ...x.options.map((o) => line(o.name, o.good, o.bad))];
  texts['recipes-list'] = [r.lead, ...Object.values(r.examples).flatMap((x) => [x.want, ...x.how, ...(x.watch ? [x.watch] : [])])];
  texts['recipes-limits'] = [r.limitsLead, ...r.limits.map((x) => line(x.rule, x.instead))];
  texts['prepare-rules'] = p.rules;
  texts['prepare-rehearsal'] = [...p.rehearsal, p.rehearsalNote];
  texts['run-staff'] = [...p.roles.map((x) => line(...x)), ...p.rolesNotes];
  for (const s of c.run.steps) texts[s.id] = [s.when, ...s.checks, ...(s.note ? [s.note] : [])];
  texts.trouble!.push(...c.trouble.list.flatMap((x) => [x.q, x.tool, x.event]));
  return texts;
}

// ----------------------------------------------------------------------------- searching

/** A place of the guide as the reader sees it. */
export interface Entry {
  id: GuideAnchor;
  title: string;
  /** Title of the chapter a part is in, with its number. */
  chapter: string | null;
  lines: string[];
}

export interface Result {
  id: GuideAnchor;
  title: string;
  chapter: string | null;
  snippet: string;
}

const QUOTES: Record<string, string> = { '’': "'", '‘': "'", '“': '"', '”': '"' };

/** Upper and lower case, full and half width, and kinds of quotes are the same. Every character keeps its position. */
function fold(s: string): string {
  return Array.from(s, (ch) => {
    const x = QUOTES[ch] ?? ch.normalize('NFKC').toLowerCase();
    return x.length === ch.length ? x : ch;
  }).join('');
}

/** The words searched for. All of them have to be found. */
export const termsOf = (query: string): string[] => [...new Set(fold(query.normalize('NFKC')).split(/\s+/).filter(Boolean))];

const count = (text: string, terms: string[]): number => terms.filter((x) => text.includes(x)).length;

/** Places found, those with the words in their title first, otherwise in the order of the guide. */
export function search(entries: readonly Entry[], terms: string[]): Result[] {
  if (!terms.length) return [];
  return entries
    .flatMap((e) => {
      const title = fold(e.title);
      const lines = e.lines.map(fold);
      const own = [title, ...lines].join('\n');
      // The name of the chapter may complete a search, but does not bring up all of its parts.
      if (count(own, terms) === 0 || count(`${own}\n${fold(e.chapter ?? '')}`, terms) < terms.length) return [];
      const inTitle = count(title, terms);
      const hits = lines.map((x) => count(x, terms));
      // A title that says it all is followed by what the place is about, not by one more mention.
      const best = inTitle === terms.length ? 0 : Math.max(0, hits.indexOf(Math.max(...hits)));
      const rank = inTitle === terms.length ? 0 : inTitle ? 1 : 2;
      return [{ rank, result: { id: e.id, title: e.title, chapter: e.chapter, snippet: snippet(e.lines[best] ?? '', terms) } }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.result);
}

const BEFORE = 24;
const LENGTH = 90;

/** The part of a line around the first word found. */
function snippet(text: string, terms: string[]): string {
  if (text.length <= LENGTH) return text;
  const at = Math.min(...terms.map((x) => fold(text).indexOf(x)).filter((i) => i >= 0), text.length);
  let from = at === text.length ? 0 : Math.max(0, Math.min(at - BEFORE, text.length - LENGTH));
  let to = Math.min(text.length, from + LENGTH);
  // Whole words, where there are spaces.
  if (from > 0) {
    const space = text.indexOf(' ', from);
    if (space >= 0 && space < at) from = space + 1;
  }
  if (to < text.length) {
    const space = text.lastIndexOf(' ', to);
    if (space > to - 15 && space > at + Math.max(...terms.map((x) => x.length))) to = space;
  }
  return `${from > 0 ? '…' : ''}${text.slice(from, to)}${to < text.length ? '…' : ''}`;
}

/** Cuts a text into pieces that are, or are not, words searched for. */
export function highlight(text: string, terms: string[]): { text: string; hit: boolean }[] {
  const folded = fold(text);
  const hit = new Array<boolean>(text.length).fill(false);
  for (const x of terms) for (let i = folded.indexOf(x); i >= 0; i = folded.indexOf(x, i + 1)) hit.fill(true, i, i + x.length);
  const pieces: { text: string; hit: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const last = pieces.at(-1);
    if (last && last.hit === hit[i]) last.text += text[i];
    else pieces.push({ text: text[i]!, hit: hit[i]! });
  }
  return pieces;
}
