// Shared helpers for the browser tests. They drive the real stack (SPA + Worker + Durable Object +
// local D1) through the UI. Labels come from the app's own dictionaries, so the tests follow
// wording changes (the Japanese strings in particular) instead of hard-coding them.
import { expect, type APIRequestContext, type Browser, type BrowserContext, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { commonEn, commonJa } from '../apps/web/src/i18n/common';
import { editorEn, editorJa } from '../apps/web/src/i18n/editor';
import { guideEn, guideJa } from '../apps/web/src/i18n/guide';
import { roomEn, roomJa } from '../apps/web/src/i18n/room';
import { savedEn, savedJa } from '../apps/web/src/i18n/saved';
import { tutorialEn, tutorialJa } from '../apps/web/src/i18n/tutorial';
import { communityCupGroup } from '../packages/core/src/fixtures';

export { communityCupGroup };

// ----------------------------------------------------------------------------- i18n

export type Lang = 'en' | 'ja';
const en = { ...commonEn, ...editorEn, ...guideEn, ...roomEn, ...savedEn, ...tutorialEn };
const ja: Record<keyof typeof en, string> = { ...commonJa, ...editorJa, ...guideJa, ...roomJa, ...savedJa, ...tutorialJa };
const DICTS: Record<Lang, Record<keyof typeof en, string>> = { en, ja };
export type Key = keyof typeof en;

/** The UI string for a key, as the app renders it. */
export function L(lang: Lang, key: Key, vars: Record<string, string | number> = {}): string {
  let s = DICTS[lang][key];
  // "{n|error|errors}": the word for the number in `n`, as the app's translate() picks it.
  s = s.replace(/\{(\w+)\|([^|}]*)\|([^}]*)\}/g, (m, k: string, one: string, other: string) => (k in vars ? (Number(vars[k]) === 1 ? one : other) : m));
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A RegExp for a UI string whose variables are regex sources (e.g. `{ team: 'Alpha|Bravo' }`). */
export function Lre(lang: Lang, key: Key, vars: Record<string, string> = {}, flags = ''): RegExp {
  const parts = DICTS[lang][key].split(/(\{[a-zA-Z]+\})/);
  const src = parts.map((p) => (/^\{[a-zA-Z]+\}$/.test(p) ? `(?:${vars[p.slice(1, -1)] ?? '.*?'})` : esc(p))).join('');
  return new RegExp(src, flags);
}

/** Every key prefix the app uses ("room", "editor", "err", …). */
const KEY_PREFIXES = [...new Set(Object.keys(en).map((k) => k.split('.')[0]!))];
/** Visible text that looks like an untranslated key, e.g. "room.claim" or "err.unknown". */
export const RAW_KEY_RE = new RegExp(`\\b(?:${[...new Set(['room', 'editor', 'history', 'result', 'err', 'saved', ...KEY_PREFIXES])].join('|')})\\.[a-zA-Z]`);

export async function expectNoRawKeys(page: Page): Promise<void> {
  const text = await page.evaluate(() => document.body.innerText);
  const m = RAW_KEY_RE.exec(text);
  expect(m ? text.slice(Math.max(0, m.index - 40), m.index + 60) : null, `raw i18n key visible on ${page.url()}`).toBeNull();
}

// ----------------------------------------------------------------------------- rooms

export interface RoomConfigInput {
  title: string;
  teamNames: [string, string];
  mode: 'staffed' | 'selfService';
  startMode: 'auto' | 'staff';
  joinMode: 'perTeam' | 'open';
  captainGraceSec: number;
  maxTeamMembers: number | null;
}

export interface CreatedRoom {
  roomId: string;
  links: { manage: string; team1?: string; team2?: string; open?: string };
}

/** Creates a room through the API (Turnstile's always-pass test secret accepts the dummy token). */
export async function createRoom(request: APIRequestContext, config: Partial<RoomConfigInput> & Pick<RoomConfigInput, 'title'>, ruleset: unknown = communityCupGroup): Promise<CreatedRoom> {
  const res = await request.post('/api/rooms', {
    data: {
      config: { teamNames: ['Alpha', 'Bravo'], mode: 'selfService', startMode: 'auto', joinMode: 'perTeam', captainGraceSec: 60, ...config },
      ruleset,
      turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX',
    },
  });
  expect(res.ok(), await res.text()).toBe(true);
  return (await res.json()) as CreatedRoom;
}

/** Path + fragment of a full link (links carry the server's origin). */
export const linkPath = (url: string) => {
  const u = new URL(url);
  return `${u.pathname}${u.search}${u.hash}`;
};

// ----------------------------------------------------------------------------- participants

export interface Person {
  ctx: BrowserContext;
  page: Page;
  name: string;
  lang: Lang;
}

/**
 * A browser of its own. It has answered the sound alert question (kept off), so that no window opens over
 * the lobby; with `askSounds` it has not.
 */
export async function newPerson(
  browser: Browser,
  name: string,
  opts: { lang?: Lang; context?: BrowserContextOptions; askSounds?: boolean } = {},
): Promise<Person> {
  const lang = opts.lang ?? 'en';
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...opts.context });
  await ctx.addInitScript((l) => {
    if (!localStorage.getItem('pb.lang')) localStorage.setItem('pb.lang', l);
  }, lang);
  if (!opts.askSounds)
    await ctx.addInitScript(() => {
      if (localStorage.getItem('pb.sounds') === null) localStorage.setItem('pb.sounds', 'off');
    });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${name}] pageerror: ${e.message}`));
  return { ctx, page, name, lang };
}

/** Opens an invitation/staff link, enters a display name and waits for the room. */
export async function join(p: Person, url: string): Promise<void> {
  await p.page.goto(linkPath(url));
  await p.page.getByLabel(L(p.lang, 'room.join.name')).fill(p.name);
  await p.page.getByRole('button', { name: L(p.lang, 'room.join.submit'), exact: true }).click();
  await p.page.waitForURL(/\/r\/[^/]+$/);
  await expect(screen(p)).toBeVisible();
}

export async function joinAs(browser: Browser, url: string, name: string, opts: { lang?: Lang; context?: BrowserContextOptions } = {}): Promise<Person> {
  const p = await newPerson(browser, name, opts);
  await join(p, url);
  return p;
}

export const screen = (p: Person) => p.page.getByTestId('room-screen');

export async function status(p: Person): Promise<string | null> {
  return screen(p).getAttribute('data-status');
}

export async function revision(p: Person): Promise<number> {
  return Number(await screen(p).getAttribute('data-revision'));
}

export async function expectStatus(people: Person[], s: 'lobby' | 'drafting' | 'complete' | 'finalized' | 'abandoned'): Promise<void> {
  for (const p of people) await expect(screen(p)).toHaveAttribute('data-status', s);
}

/** Waits until every page renders the same room revision. */
export async function sync(people: Person[]): Promise<number> {
  let rev = 0;
  await expect
    .poll(async () => {
      const revs = await Promise.all(people.map(revision));
      rev = Math.max(...revs);
      return revs.every((r) => r === rev);
    })
    .toBe(true);
  return rev;
}

export async function claimCaptain(p: Person): Promise<void> {
  await p.page.getByRole('button', { name: L(p.lang, 'room.claim'), exact: true }).click();
  await expect(p.page.getByText(L(p.lang, 'room.lobby.youAreCaptain'))).toBeVisible();
}

export async function setReady(p: Person): Promise<void> {
  // Rooms whose sides are single players have their own wording.
  const ready = (k: Key) => p.page.getByRole('button', { name: L(p.lang, k), exact: true });
  await ready('room.lobby.readyOff').or(ready('room.lobby.readyOff.player')).click();
  // Either the toggle shows ready, or (second team ready with auto start) the draft began.
  await expect(
    p.page.getByRole('button', { name: `✓ ${L(p.lang, 'room.lobby.readyOn')}` }).or(p.page.locator('[data-testid="room-screen"][data-status="drafting"]')),
  ).toBeVisible();
}

// ----------------------------------------------------------------------------- sound alerts

/**
 * Replaces Web Audio with a counter of notes played (window.__notes). With `held`, audio starts
 * suspended and only resumes on a user gesture, as browsers do after a reload. With `broken`, it never resumes.
 */
export async function fakeAudio(p: Person, { held = false, broken = false } = {}): Promise<void> {
  await p.ctx.addInitScript(({ isHeld, isBroken }) => {
    const w = window as unknown as { __notes: number; AudioContext: unknown };
    w.__notes = 0;
    const node = () => ({ connect: (n: unknown) => n });
    w.AudioContext = class {
      state = isHeld ? 'suspended' : 'running';
      onstatechange: (() => void) | null = null;
      currentTime = 0;
      destination = {};
      async resume() {
        // As real browsers do: without a gesture the promise stays pending.
        if (isBroken) return new Promise<void>(() => {});
        if (this.state === 'running' || !navigator.userActivation.isActive) return;
        this.state = 'running';
        this.onstatechange?.();
      }
      createOscillator() {
        w.__notes++;
        return { ...node(), type: 'sine', frequency: { value: 0 }, start() {}, stop() {} };
      }
      createGain() {
        return { ...node(), gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } };
      }
    };
  }, { isHeld: held || broken, isBroken: broken });
}
export const notes = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __notes: number }).__notes);

// ----------------------------------------------------------------------------- draft actions

export const pool = (p: Person) => p.page.getByRole('list', { name: L(p.lang, 'room.pool.label') });
export const availableTiles = (p: Person) => pool(p).getByRole('button', { disabled: false });
export const selectPrompt = (p: Person) => p.page.getByTestId('select-prompt');
export const selectConfirmDialog = (p: Person) => p.page.getByTestId('select-confirm-dialog');
export const confirmSelect = (p: Person) => p.page.getByTestId('confirm-select');
export const remaining = (p: Person, n: number, total = 15) => p.page.getByText(L(p.lang, 'room.pool.remaining', { n, total }), { exact: true });

export type Turn = 'select' | 'choice' | 'map' | 'rights' | 'toss' | null;

/** Confirm buttons on the coin toss card this viewer may press (own team, or any team for staff). */
export const tossConfirms = (p: Person) => p.page.getByTestId('toss-reveal').getByRole('button');

/** What this viewer can do right now (rendered from the current view). */
export async function turnOf(p: Person): Promise<Turn> {
  if (await selectPrompt(p).count()) return 'select';
  if (await p.page.getByTestId('action-choice').getByRole('radio').count()) return 'choice';
  if (await p.page.getByTestId('confirm-map').count()) return 'map';
  if (await p.page.getByTestId('action-rights').getByRole('radio').count()) return 'rights';
  if (await tossConfirms(p).count()) return 'toss';
  return null;
}

/** Selects a killer (the first available one, or one whose localized name starts with `killer`) and confirms. */
export async function selectAndConfirm(p: Person, killer?: string): Promise<string> {
  const tile = killer ? pool(p).getByRole('button', { name: new RegExp(`^${esc(killer)}`) }) : availableTiles(p).first();
  const label = (await tile.getAttribute('aria-label')) ?? '';
  const rev = await revision(p);
  await tile.click();
  await expect(selectConfirmDialog(p)).toBeVisible();
  await expect(confirmSelect(p)).toBeEnabled();
  await confirmSelect(p).click();
  await expect(confirmSelect(p)).toHaveCount(0);
  await applied(p, rev);
  return label;
}

export async function chooseTeam(p: Person, index: 0 | 1 = 0): Promise<void> {
  const rev = await revision(p);
  await p.page.getByTestId('action-choice').getByRole('radio').nth(index).click();
  await p.page.getByTestId('confirm-choice').click();
  await applied(p, rev);
}

/** Bans or picks a map (the first one left, or the one named). */
export async function chooseMap(p: Person, map?: string): Promise<void> {
  const maps = p.page.getByTestId('action-map').getByRole('radio', { disabled: false });
  await (map ? maps.filter({ hasText: map }) : maps).first().click();
  const rev = await revision(p);
  await p.page.getByTestId('confirm-map').click();
  await applied(p, rev);
}

/** Confirms the coin toss result for the first team this viewer may confirm for. */
export async function confirmToss(p: Person): Promise<void> {
  const rev = await revision(p);
  await tossConfirms(p).first().click();
  await applied(p, rev);
}

export async function submitRight(p: Person, index: 0 | 1): Promise<void> {
  const rev = await revision(p);
  const box = p.page.getByTestId('action-rights');
  await box.getByRole('radio').nth(index).click();
  // Selecting, then submitting: the submit button is the confirmation.
  await box.getByRole('button', { name: L(p.lang, 'room.rights.submit'), exact: true }).click();
  await applied(p, rev);
}

/** Waits until this page renders a revision after `rev` (the action was saved and broadcast). */
export async function applied(p: Person, rev: number): Promise<void> {
  await expect.poll(() => revision(p)).toBeGreaterThan(rev);
}

/**
 * One step: once every page shows the same revision, whoever can act does (bans/picks take the
 * first available killer; choices take the first option; rights use `rightFor`). Returns the actor,
 * or null when nobody can act.
 */
export async function step(people: Person[], opts: { rightFor?: (p: Person) => 0 | 1 } = {}): Promise<{ who: Person; turn: Turn } | null> {
  await sync(people);
  for (const p of people) {
    const turn = await turnOf(p);
    if (!turn) continue;
    if (turn === 'select') await selectAndConfirm(p);
    else if (turn === 'choice') await chooseTeam(p);
    else if (turn === 'map') await chooseMap(p);
    else if (turn === 'toss') await confirmToss(p);
    else await submitRight(p, opts.rightFor?.(p) ?? 0);
    return { who: p, turn };
  }
  return null;
}

/** Steps until the draft is complete (every page shows status `complete`). */
export async function runDraft(people: Person[], opts: { rightFor?: (p: Person) => 0 | 1 } = {}): Promise<void> {
  for (let i = 0; i < 80; i++) {
    await sync(people);
    if ((await status(people[0]!)) === 'complete') return;
    const r = await step(people, opts);
    if (!r) throw new Error(`nobody can act (status ${await status(people[0]!)})`);
  }
  throw new Error('draft did not complete');
}

/** Confirms finalization (captain or staff) through the dialog. */
export async function confirmFinalize(p: Person): Promise<void> {
  // The confirmation window opens by itself when the draft completes; reopen it from the action bar if it was closed.
  const dialog = p.page.getByTestId('finalize-confirm-dialog');
  if (!(await dialog.isVisible())) await p.page.getByTestId('finalize-open').click();
  await dialog.getByTestId('confirm-finalize').click();
  await expect(p.page.getByRole('dialog')).toHaveCount(0);
}

export async function resultHref(p: Person): Promise<string> {
  const link = p.page.locator('a[href*="/result/"]').first();
  await expect(link).toBeVisible();
  return linkPath((await link.getAttribute('href'))!);
}

// ----------------------------------------------------------------------------- layout

export async function expectNoPageScroll(page: Page, label = ''): Promise<void> {
  const m = await page.evaluate(() => {
    const se = document.scrollingElement!;
    return { sh: se.scrollHeight, sw: se.scrollWidth, ih: window.innerHeight, iw: window.innerWidth };
  });
  expect(m.sh, `vertical page scroll ${label}`).toBeLessThanOrEqual(m.ih);
  expect(m.sw, `horizontal overflow ${label}`).toBeLessThanOrEqual(m.iw);
}

export async function expectNoHorizontalOverflow(page: Page, label = ''): Promise<void> {
  const m = await page.evaluate(() => ({ sw: document.scrollingElement!.scrollWidth, iw: window.innerWidth }));
  expect(m.sw, `horizontal overflow ${label}`).toBeLessThanOrEqual(m.iw);
}

export async function closeAll(people: (Person | undefined)[]): Promise<void> {
  await Promise.all(people.map((p) => p?.ctx.close().catch(() => {})));
}

// ----------------------------------------------------------------------------- editor

/**
 * Shows the editor's advanced settings (joining and start, killer pool, sequence, sets and sides,
 * timer, preview). A new room from the defaults starts with them folded away.
 */
export async function openAdvanced(page: Page, lang: Lang = 'en'): Promise<void> {
  const toggle = page.getByRole('button', { name: new RegExp(`^${esc(L(lang, 'editor.advanced'))}`) });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

/** The editor's save / export / import bar, below the review (the killer pool has an import of its own). */
export const editorToolbar = (page: Page) => page.getByTestId('editor-toolbar');

/** Text of the element that contains a given locator (for scoping). */
export const parentOf = (l: Locator) => l.locator('xpath=..');
