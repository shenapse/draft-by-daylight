// Sound alerts are easy to find: the window that asks once a member has a seat, the card in the lobby (right
// above Ready), the offer during the draft, and the header toggle that shows when nothing was answered yet or the browser holds audio back.
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { BUILT_IN_TEMPLATES } from '../packages/core/src/template';
import {
  claimCaptain,
  closeAll,
  createRoom,
  expectNoHorizontalOverflow,
  expectNoPageScroll,
  expectNoRawKeys,
  expectStatus,
  fakeAudio,
  join,
  L,
  newPerson as newAnswered,
  notes,
  screen,
  setReady,
  type Key,
  type Lang,
  type Person,
} from './helpers';

/** Here nobody has answered beforehand. */
const newPerson = (browser: Browser, name: string, opts: Parameters<typeof newAnswered>[2] = {}) => newAnswered(browser, name, { askSounds: true, ...opts });

const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` })));

const toggle = (page: Page) => page.getByTestId('sound-toggle');
const dot = (page: Page) => page.getByTestId('sound-dot');
const card = (page: Page) => page.getByTestId('sound-card');
/** The card while it still asks for an answer. */
const ask = (page: Page) => page.locator('[data-testid="sound-card"][data-offered="true"]');
/** The card says whether the alerts are on, and its button switches them the other way. */
async function expectCard(p: Person, on: boolean): Promise<void> {
  await expect(card(p.page)).toBeVisible();
  await expect(card(p.page).getByTestId('sound-card-state')).toHaveText(`${L(p.lang, 'room.sound.now')} ${L(p.lang, on ? 'room.sound.on' : 'room.sound.off')}`);
  await expect(card(p.page).getByTestId('sound-card-switch')).toHaveText(L(p.lang, on ? 'room.sound.turnOff' : 'room.sound.askOn'));
}
const bar = (page: Page) => page.getByTestId('sound-bar');
const prompt = (page: Page) => page.getByTestId('sound-prompt');
/** Answers the window that opens once a member has a seat. */
async function answerPrompt(page: Page, how: 'on' | 'later' | 'never'): Promise<void> {
  await prompt(page).getByTestId(`sound-prompt-${how}`).click();
  await expect(prompt(page)).toHaveCount(0);
}
const forget = (page: Page) => page.evaluate(() => (localStorage.removeItem('pb.sounds'), sessionStorage.removeItem('pb.sounds.later')));
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('pb.sounds'));
const held = (page: Page) => page.getByTestId('sound-held');
const toastText = (page: Page, lang: Lang, key: Key) => page.locator('[data-toasts]').getByText(L(lang, key), { exact: true });
const toast = (page: Page, lang: Lang) => toastText(page, lang, 'room.sound.turnedOn');

test('the lobby card shows sound alerts on or off, highlighted until answered, in step with the header', async ({ browser, request }) => {
  // Before anyone has a seat, so no window asks.
  const room = await createRoom(request, { title: 'E2E sounds lobby', joinMode: 'open' });
  const people: Person[] = [];
  try {
    const a = await newPerson(browser, 'Aki');
    const b = await newPerson(browser, 'ベン', { lang: 'ja', context: { viewport: { width: 360, height: 740 } } });
    people.push(a, b);
    for (const p of people) await fakeAudio(p);
    for (const p of people) await join(p, room.links.open!);
    for (const p of people) {
      await expect(prompt(p.page)).toHaveCount(0);
      await expect(ask(p.page)).toContainText(L(p.lang, 'room.sound.ask'));
      await expect(ask(p.page)).toContainText(L(p.lang, 'room.sound.askHint'));
      await expect(dot(p.page)).toBeVisible();
      await expect(toggle(p.page)).toHaveAttribute('aria-pressed', 'false');
      await expect(toggle(p.page)).toHaveAccessibleName(L(p.lang, 'room.sound.label'));
      await expect(toggle(p.page)).toHaveAccessibleDescription(L(p.lang, 'room.sound.unsetHelp'));
      await expectCard(p, false);
      expect(await stored(p.page)).toBeNull();
      await expectNoHorizontalOverflow(p.page, p.name);
      await expectNoRawKeys(p.page);
      await shot(p.page, `lobby-${p.lang}`);
    }

    // Accepting plays the turn sound (two notes) and says so.
    await ask(b.page).getByTestId('sound-card-switch').click();
    await expect(ask(b.page)).toHaveCount(0);
    await expect(toast(b.page, 'ja')).toBeVisible();
    await expect.poll(() => notes(b.page)).toBe(2);
    await expect(toggle(b.page)).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle(b.page)).toHaveAccessibleName(L('ja', 'room.sound.label'));
    await expect(dot(b.page)).toHaveCount(0);
    await expectCard(b, true);

    // Declining is remembered, and the header can still switch them on.
    await ask(a.page).getByTestId('sound-card-keep-off').click();
    await expect(ask(a.page)).toHaveCount(0);
    await expect(dot(a.page)).toHaveCount(0);
    expect(await stored(a.page)).toBe('off');
    await a.page.reload();
    await expect(screen(a)).toBeVisible();
    await expectCard(a, false);
    await expect(ask(a.page)).toHaveCount(0);
    expect(await notes(a.page)).toBe(0);
    await toggle(a.page).click();
    await expect(toast(a.page, 'en')).toBeVisible();
    await expect.poll(() => notes(a.page)).toBe(2);
    expect(await stored(a.page)).toBe('1');

    // The header answers the offer too.
    await a.page.evaluate(() => localStorage.removeItem('pb.sounds'));
    await a.page.reload();
    await expect(ask(a.page)).toBeVisible();
    await toggle(a.page).click();
    await expect(ask(a.page)).toHaveCount(0);
    await expectCard(a, true);

    // The card switches off as well, and stays.
    await card(a.page).getByTestId('sound-card-switch').click();
    await expectCard(a, false);
    await expect(toggle(a.page)).toHaveAttribute('aria-pressed', 'false');
    expect(await stored(a.page)).toBe('off');
  } finally {
    await closeAll(people);
  }
});

test('the draft offers sound alerts to those with turns who never chose', async ({ browser, request }) => {
  test.setTimeout(120_000);
  const room = await createRoom(request, { title: 'E2E sounds draft', mode: 'staffed' });
  const people: Person[] = [];
  try {
    const staff = await newPerson(browser, 'Stella');
    const a = await newPerson(browser, 'Aki');
    const b = await newPerson(browser, 'ベン', { lang: 'ja', context: { viewport: { width: 320, height: 640 } } });
    people.push(staff, a, b);
    for (const p of people) await fakeAudio(p);
    await join(staff, room.links.manage);
    await join(a, room.links.team1!);
    await join(b, room.links.team2!);
    for (const p of [a, b]) await answerPrompt(p.page, 'never');
    for (const p of [a, b]) await claimCaptain(p);
    for (const p of [a, b]) await setReady(p);
    await expectStatus(people, 'drafting');
    for (const p of [a, b]) {
      await forget(p.page);
      await p.page.reload();
    }

    // Joining halfway through the draft.
    const late = await newPerson(browser, 'Mika', { context: { viewport: { width: 390, height: 844 } } });
    people.push(late);
    await fakeAudio(late);
    await join(late, room.links.team1!);

    for (const p of [a, b, late]) {
      await expect(prompt(p.page)).toHaveCount(0);
      await expect(bar(p.page)).toContainText(L(p.lang, 'room.sound.ask'));
      await expectNoHorizontalOverflow(p.page, p.name);
      await expectNoRawKeys(p.page);
      // Right below the header, and slim.
      const header = (await p.page.locator('header').first().boundingBox())!;
      const box = (await bar(p.page).boundingBox())!;
      expect(Math.abs(box.y - (header.y + header.height))).toBeLessThanOrEqual(1);
      expect(box.height).toBeLessThanOrEqual(44);
      await shot(p.page, `draft-${p.name === 'ベン' ? 'ben' : p.name}`);
    }
    await expectNoPageScroll(a.page, 'with the sound bar');

    // Staff only while they act for a team.
    await expect(bar(staff.page)).toHaveCount(0);
    const actFor = staff.page.getByRole('radiogroup', { name: L('en', 'room.staff.actFor') });
    await actFor.getByRole('radio', { name: 'Bravo' }).click();
    await expect(bar(staff.page)).toBeVisible();

    // Declining keeps them off, and is remembered.
    await bar(late.page).getByTestId('sound-bar-off').click();
    await expect(bar(late.page)).toHaveCount(0);
    expect(await stored(late.page)).toBe('off');
    expect(await notes(late.page)).toBe(0);
    await late.page.reload();
    await expect(screen(late)).toBeVisible();
    await expect(toggle(late.page)).toHaveAttribute('aria-pressed', 'false');
    await expect(bar(late.page)).toHaveCount(0);

    // Every tab of the browser follows a choice, wherever it was made.
    const tab = await staff.ctx.newPage();
    await tab.goto(staff.page.url());
    await expect(toggle(tab)).toHaveAttribute('data-state', 'unset');
    await toggle(tab).click();
    await expect(bar(staff.page)).toHaveCount(0);
    await expect(toggle(staff.page)).toHaveAttribute('aria-pressed', 'true');

    // The prompt for the pending choice is a window over the board: the bar stays usable.
    const before = await notes(b.page);
    await bar(b.page).getByTestId('sound-bar-on').click();
    await expect(bar(b.page)).toHaveCount(0);
    await expect(toast(b.page, 'ja')).toBeVisible();
    await expect.poll(() => notes(b.page)).toBe(before + 2);
    await expect(toggle(b.page)).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await closeAll(people);
  }
});

test('a choice that cannot be stored still closes the offer', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E sounds storage', joinMode: 'open' });
  const people: Person[] = [];
  try {
    const a = await newPerson(browser, 'Aki');
    people.push(a);
    await fakeAudio(a);
    await join(a, room.links.open!);
    await a.page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('full', 'QuotaExceededError');
      };
    });
    await ask(a.page).getByTestId('sound-card-switch').click();
    await expect(ask(a.page)).toHaveCount(0);
    await expect(toggle(a.page)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => notes(a.page)).toBe(2);
  } finally {
    await closeAll(people);
  }
});

test('audio held back by the browser is shown, and any click releases it', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E sounds held', joinMode: 'open' });
  const people: Person[] = [];
  try {
    const a = await newPerson(browser, 'Aki');
    people.push(a);
    await fakeAudio(a, { held: true });
    await join(a, room.links.open!);
    const { page } = a;
    await toggle(page).click();
    await expect(toggle(page)).toHaveAttribute('data-state', 'on');
    await expect.poll(() => notes(page)).toBe(2);

    const reload = async () => {
      await page.reload();
      await expect(toggle(page)).toHaveAttribute('data-state', 'blocked');
      await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
      await expect(dot(page)).toBeVisible();
      await expect(toggle(page)).toHaveAccessibleDescription(L('en', 'room.sound.blockedHelp'));
    };
    await reload();
    await shot(page, 'held');
    await page.getByRole('heading', { name: L('en', 'room.lobby.title') }).click();
    await expect(toggle(page)).toHaveAttribute('data-state', 'on');
    await expect(dot(page)).toHaveCount(0);

    // The toggle itself releases it too, by pointer or keyboard, instead of switching off.
    await reload();
    await toggle(page).click();
    await expect(toggle(page)).toHaveAttribute('data-state', 'on');
    await expect.poll(() => notes(page)).toBe(2);
    await reload();
    await toggle(page).focus();
    await page.keyboard.press('Enter');
    await expect(toggle(page)).toHaveAttribute('data-state', 'on');
    // Then it is an ordinary toggle again.
    await toggle(page).click();
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(dot(page)).toHaveCount(0);
  } finally {
    await closeAll(people);
  }
});

/** From the lobby, with one person of each team in it. */
async function startDraft(people: Person[]): Promise<void> {
  for (const p of people) await claimCaptain(p);
  for (const p of people) await setReady(p);
  await expectStatus(people, 'drafting');
}
/** A click without the press before it, as assistive technology may send. */
const clickAlone = (page: Page) => toggle(page).evaluate((el: HTMLElement) => el.click());
const switchedOn = (p: Person) => p.ctx.addInitScript(() => localStorage.setItem('pb.sounds', '1'));

test('during the draft, held-back audio has a button that stays put under the press', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E sounds held draft' });
  const people: Person[] = [];
  try {
    const small = { context: { viewport: { width: 320, height: 640 } } };
    const a = await newPerson(browser, 'Aki', small);
    const b = await newPerson(browser, 'ベン', { lang: 'ja', ...small });
    people.push(a, b);
    for (const p of people) {
      await switchedOn(p);
      await fakeAudio(p, { held: true });
    }
    await join(a, room.links.team1!);
    await join(b, room.links.team2!);
    await startDraft(people);

    for (const p of people) {
      const { page, lang } = p;
      await page.reload();
      await expect(held(page)).toHaveAttribute('data-held', 'true');
      const on = held(page).getByRole('button', { name: L(lang, 'room.sound.unblock'), exact: true });
      await expect(on).toBeVisible();
      await expect(held(page).getByRole('button', { name: L(lang, 'room.sound.turnOff'), exact: true })).toBeVisible();
      await expectNoHorizontalOverflow(page, p.name);
      await expectNoRawKeys(page);
      const box = (await held(page).boundingBox())!;
      expect(box.height).toBeLessThanOrEqual(44);
      for (const btn of await held(page).getByRole('button').all()) {
        const r = (await btn.boundingBox())!;
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(320);
      }
      await shot(page, `held-320-${lang}`);

      // The press releases the audio at once: the button neither moves nor goes until its click.
      const btn = page.getByTestId('sound-held-on');
      const before = (await btn.boundingBox())!;
      await btn.hover();
      await page.mouse.down();
      await expect(toggle(page)).toHaveAttribute('data-state', 'on');
      await page.waitForTimeout(1800); // longer than the bar outlives a release
      expect(await btn.boundingBox()).toEqual(before);
      await page.mouse.up();
      await expect(held(page)).toHaveCount(0);
      await expect(toastText(page, lang, 'room.sound.released')).toBeVisible();
      await expect(toast(page, lang)).toHaveCount(0);
      await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
      expect(await notes(page)).toBeGreaterThanOrEqual(2);
    }

    // A press elsewhere releases it too. The bar goes only after a pause, so that nothing moves under the press.
    const { page } = a;
    await page.reload();
    await expect(held(page)).toBeVisible();
    await page.locator('header h1').click();
    await expect(toggle(page)).toHaveAttribute('data-state', 'on');
    await expect(held(page)).toHaveAttribute('data-held', 'false');
    await expect(held(page)).toHaveCount(0);

    // Switching off from the bar, by keyboard.
    await page.reload();
    await expect(held(page)).toBeVisible();
    await page.getByTestId('sound-held-off').focus();
    await page.keyboard.press('Enter');
    await expect(held(page)).toHaveCount(0);
    await expect(toggle(page)).toBeFocused();
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await closeAll(people);
  }
});

test('the offers fit a 320px phone in English, and a keyboard answer keeps the focus', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E sounds focus', joinMode: 'open' });
  const people: Person[] = [];
  try {
    const a = await newPerson(browser, 'Aki', { context: { viewport: { width: 320, height: 640 } } });
    const b = await newPerson(browser, 'Bo');
    people.push(a, b);
    for (const p of people) await fakeAudio(p);
    await join(a, room.links.open!);
    const { page } = a;
    const askAgain = async () => {
      await forget(page);
      await page.reload();
    };
    await expect(ask(page).getByRole('button', { name: L('en', 'room.sound.askOff'), exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page, 'lobby');
    await shot(page, 'lobby-320-en');

    for (const [id, pressed] of [['sound-card-switch', 'true'], ['sound-card-keep-off', 'false']] as const) {
      await page.getByTestId(id).focus();
      // Held down: the repeats reach the card's switch, which must not switch back.
      await page.keyboard.down('Enter');
      await page.keyboard.down('Enter');
      await page.keyboard.up('Enter');
      await expect(ask(page)).toHaveCount(0);
      await expect(page.getByTestId('sound-card-switch')).toBeFocused();
      await expect(toggle(page)).toHaveAttribute('aria-pressed', pressed);
      await askAgain();
    }
    await join(b, room.links.open!);
    for (const [p, team] of [[a, 'Alpha'], [b, 'Bravo']] as const) {
      await p.page.getByRole('button', { name: L('en', 'room.lobby.join', { team }), exact: true }).click();
      await answerPrompt(p.page, 'never');
    }
    await startDraft(people);
    await askAgain();
    for (const [id, pressed] of [['sound-bar-on', 'true'], ['sound-bar-off', 'false']] as const) {
      await expect(bar(page)).toBeVisible();
      await expectNoHorizontalOverflow(page, 'draft');
      expect((await bar(page).boundingBox())!.height).toBeLessThanOrEqual(44);
      await shot(page, 'draft-320-en');
      await page.getByTestId(id).focus();
      await page.keyboard.press('Space');
      await expect(bar(page)).toHaveCount(0);
      await expect(toggle(page)).toBeFocused();
      await expect(toggle(page)).toHaveAttribute('aria-pressed', pressed);
      await askAgain();
    }
  } finally {
    await closeAll(people);
  }
});

test('the toggle: a click alone does not switch held-back alerts off, and an old key press is forgotten', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E sounds click' });
  const people: Person[] = [];
  try {
    const a = await newPerson(browser, 'Aki');
    people.push(a);
    await switchedOn(a);
    await fakeAudio(a, { held: true });
    await join(a, room.links.team1!);
    const { page } = a;

    await page.reload();
    await expect(toggle(page)).toHaveAttribute('data-state', 'blocked');
    await expect(dot(page)).toHaveText('!');
    await clickAlone(page);
    await expect(toastText(page, 'en', 'room.sound.released')).toBeVisible();
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');

    // Tab and an abandoned Space release the audio, but are no press of the toggle: the next click switches off.
    for (const key of ['Tab', 'Space']) {
      await page.reload();
      await expect(toggle(page)).toHaveAttribute('data-state', 'blocked');
      await toggle(page).focus();
      await page.keyboard.down(key);
      if (key === 'Space') await page.keyboard.press('Tab');
      await page.keyboard.up(key);
      await expect(toggle(page)).toHaveAttribute('data-state', 'on');
      await clickAlone(page);
      await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
    }
  } finally {
    await closeAll(people);
  }
});

test('a preview that cannot play is not reported as a success', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E sounds broken', joinMode: 'open' });
  const people: Person[] = [];
  try {
    const a = await newPerson(browser, 'Aki');
    people.push(a);
    await fakeAudio(a, { broken: true });
    await join(a, room.links.open!);
    const { page } = a;
    await ask(page).getByTestId('sound-card-switch').click();
    await expect(toastText(page, 'en', 'room.sound.failed')).toBeVisible();
    await expect(toast(page, 'en')).toHaveCount(0);
    await expect(toggle(page)).toHaveAttribute('data-state', 'blocked');
    expect(await notes(page)).toBe(0);
    // The toggle tries once more, then they can still be switched off.
    await clickAlone(page);
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
    await toggle(page).click();
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await closeAll(people);
  }
});

/** A lies entirely above b, and on the screen without scrolling. */
async function expectAbove(page: Page, a: Locator, b: Locator): Promise<void> {
  await expect(b).toBeVisible();
  await expect(a).toBeInViewport({ ratio: 1 });
  const [x, y] = [(await a.boundingBox())!, (await b.boundingBox())!];
  expect(x.y + x.height).toBeLessThanOrEqual(y.y);
}

const duel = async (request: Parameters<typeof createRoom>[0], title: string) => {
  const { config, ruleset } = BUILT_IN_TEMPLATES.find((x) => x.id === 'builtin-1v1')!.template;
  return createRoom(request, { ...config, title }, ruleset);
};
const phone = (width: number, height = 740) => ({ viewport: { width, height }, hasTouch: true, isMobile: true });

for (const width of [320, 390]) {
  test(`built-in 1v1 on a ${width}px phone: the window asks before Ready, and each answer is kept`, async ({ browser, request }) => {
    const room = await duel(request, 'E2E 1v1 sounds');
    const people: Person[] = [];
    try {
      const context = phone(width);
      // One phone has an "off" from an earlier version, the other never chose.
      const old = await newPerson(browser, 'アキ', { lang: 'ja', context });
      const fresh = await newPerson(browser, 'Bo', { context });
      people.push(old, fresh);
      await old.ctx.addInitScript(() => {
        if (localStorage.getItem('pb.sounds') === null) localStorage.setItem('pb.sounds', '0');
      });
      for (const p of people) await fakeAudio(p);

      for (const p of people) {
        const { page, lang } = p;
        await join(p, room.links.open!);
        // The room seats them by itself, and the window is there at once.
        await expect(prompt(page)).toBeInViewport({ ratio: 1 });
        await expect(prompt(page)).toHaveAccessibleName(L(lang, 'room.sound.prompt.title'));
        await expect(prompt(page)).toHaveAccessibleDescription(L(lang, 'room.sound.prompt.body'));
        await expect(prompt(page).getByRole('heading')).toBeFocused();
        // Three choices, one below the other, over the full width.
        const boxes = [];
        for (const [i, key] of (['on', 'later', 'never'] as const).entries()) {
          const btn = prompt(page).getByRole('button').nth(i);
          await expect(btn).toHaveText(L(lang, `room.sound.prompt.${key}`));
          boxes.push((await btn.boundingBox())!);
        }
        await expect(prompt(page).getByRole('button')).toHaveCount(3);
        for (const [i, b] of boxes.entries()) {
          expect(b.width).toBeGreaterThan(width - 80);
          expect(b.height).toBeGreaterThanOrEqual(44);
          if (i) expect(b.y).toBeGreaterThanOrEqual(boxes[i - 1]!.y + boxes[i - 1]!.height);
        }
        await expectNoHorizontalOverflow(page, p.name);
        await expectNoRawKeys(page);
        await expect(prompt(page).getByTestId('sound-prompt-on')).toBeEnabled();
        await shot(page, `duel-prompt-${width}-${lang}`);
      }

      // "Not now" leaves what is saved alone; turning on plays the sound and says so.
      await prompt(old.page).getByTestId('sound-prompt-later').tap();
      await expect(prompt(old.page)).toHaveCount(0);
      expect(await stored(old.page)).toBe('0');
      expect(await notes(old.page)).toBe(0);
      await prompt(fresh.page).getByTestId('sound-prompt-on').tap();
      await expect(prompt(fresh.page)).toHaveCount(0);
      await expect(toast(fresh.page, 'en')).toBeVisible();
      await expect.poll(() => notes(fresh.page)).toBe(2);
      expect(await stored(fresh.page)).toBe('1');

      // The card stays above Ready, now without asking.
      for (const p of people) {
        const ready = p.page.getByRole('button', { name: L(p.lang, 'room.lobby.readyOff.player'), exact: true });
        await expectAbove(p.page, card(p.page), ready);
        await expect(ask(p.page)).toHaveCount(0);
        await expect(dot(p.page)).toHaveCount(0);
        await expectCard(p, p === fresh);
        await expect(p.page.getByTestId('sound-toggle-word')).toHaveText(L(p.lang, p === fresh ? 'room.sound.on' : 'room.sound.off'));
        await expectNoHorizontalOverflow(p.page, p.name);
        await shot(p.page, `duel-ready-${width}-${p.lang}`);
      }
      // Nor does a reload ask again.
      for (const p of people) {
        await p.page.reload();
        await expect(screen(p)).toBeVisible();
        await expectCard(p, p === fresh);
        await expect(prompt(p.page)).toHaveCount(0);
      }
      // The second Ready starts the draft by itself, without the offer.
      for (const p of people) await p.page.getByRole('button', { name: L(p.lang, 'room.lobby.readyOff.player'), exact: true }).tap();
      await expectStatus(people, 'drafting');
      for (const p of people) {
        await expect(toggle(p.page)).toHaveAttribute('aria-pressed', String(p === fresh));
        await expect(bar(p.page)).toHaveCount(0);
        await expect(prompt(p.page)).toHaveCount(0);
        await expectNoHorizontalOverflow(p.page, p.name);
        await shot(p.page, `duel-draft-${width}-${p.lang}`);
      }
    } finally {
      await closeAll(people);
    }
  });
}

test('"not now" lasts for the tab, "do not ask again" for the browser', async ({ browser, request }) => {
  const room = await duel(request, 'E2E sounds again');
  const people: Person[] = [];
  try {
    const p = await newPerson(browser, 'Aki', { context: phone(390) });
    people.push(p);
    await fakeAudio(p);
    await join(p, room.links.open!);
    await answerPrompt(p.page, 'later');
    expect(await stored(p.page)).toBeNull();

    // The next visit: a new tab of the same browser, already seated.
    const next = await p.ctx.newPage();
    await next.goto(p.page.url());
    await expect(prompt(next)).toBeVisible();
    await answerPrompt(next, 'never');
    expect(await stored(next)).toBe('off');
    expect(await notes(next)).toBe(0);
    await expect(toastText(next, 'en', 'room.sound.turnedOn')).toHaveCount(0);

    const third = await p.ctx.newPage();
    await third.goto(p.page.url());
    await expectCard({ ...p, page: third }, false);
    await expect(prompt(third)).toHaveCount(0);
  } finally {
    await closeAll(people);
  }
});

test('the window asks members without the captaincy too, and goes away when the draft starts or another tab answers', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E sounds auto start' });
  const people: Person[] = [];
  try {
    const a = await newAnswered(browser, 'Aki');
    const b = await newAnswered(browser, 'Bo');
    const mate = await newPerson(browser, 'ミカ', { lang: 'ja', context: phone(390) });
    people.push(a, b, mate);
    await fakeAudio(mate);
    await join(a, room.links.team1!);
    await join(b, room.links.team2!);
    // A saved "off" is not asked.
    for (const p of [a, b]) {
      await expect(card(p.page)).toBeVisible();
      await expect(prompt(p.page)).toHaveCount(0);
    }
    await claimCaptain(a);
    await claimCaptain(b);
    await join(mate, room.links.team1!);
    await expect(prompt(mate.page)).toBeVisible();

    // Two tabs ask; an answer in one closes both.
    const tab = await mate.ctx.newPage();
    await tab.goto(mate.page.url());
    await answerPrompt(tab, 'on');
    await expect(prompt(mate.page)).toHaveCount(0);
    await expect(toggle(mate.page)).toHaveAttribute('aria-pressed', 'true');
    await tab.close();

    await forget(mate.page);
    await mate.page.reload();
    await expect(prompt(mate.page)).toBeVisible();
    const spots = [];
    for (const btn of await prompt(mate.page).getByRole('button').all()) spots.push((await btn.boundingBox())!);
    await setReady(a);
    await setReady(b);
    await expectStatus(people, 'drafting');
    // A tap meant for the window lands on the board instead, where a member without the captaincy changes nothing.
    const board = () => screen(mate).getAttribute('data-revision');
    const before = await board();
    for (const s of spots) await mate.page.touchscreen.tap(s.x + s.width / 2, s.y + s.height / 2);
    await mate.page.waitForTimeout(500);
    expect(await board()).toBe(before);
    await shot(mate.page, 'taps-after-start');
    // Closed without an answer: the bar repeats the offer.
    await expect(prompt(mate.page)).toHaveCount(0);
    await expect(bar(mate.page)).toBeVisible();
    expect(await stored(mate.page)).toBeNull();
    expect(await mate.page.evaluate(() => sessionStorage.getItem('pb.sounds.later'))).toBeNull();
    await bar(mate.page).getByTestId('sound-bar-off').tap();
    await expect(bar(mate.page)).toHaveCount(0);
  } finally {
    await closeAll(people);
  }
});

test('the window takes no accidental answer, and Esc or a press beside it means "not now"', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E sounds guard', joinMode: 'open' });
  const people: Person[] = [];
  try {
    const a = await newPerson(browser, 'Aki');
    people.push(a);
    await fakeAudio(a);
    const { page } = a;
    // The time stands still for the page, to look at it right after it opened.
    await page.clock.install();
    await join(a, room.links.open!);
    await expect(prompt(page)).toHaveCount(0);
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    const seat = page.getByRole('button', { name: L('en', 'room.lobby.join', { team: 'Alpha' }), exact: true });
    await seat.click();
    const heading = prompt(page).getByRole('heading');
    await expect(heading).toBeFocused();
    const on = prompt(page).getByTestId('sound-prompt-on');
    const buttons = await prompt(page).getByRole('button').all();
    const looks = () =>
      Promise.all(
        buttons.map((btn) =>
          btn.evaluate((el) => {
            const { backgroundColor, color, boxShadow, opacity, cursor } = getComputedStyle(el);
            return { backgroundColor, color, boxShadow, opacity, cursor };
          }),
        ),
      );
    for (const btn of buttons) await expect(btn).toBeDisabled();
    const guarded = await looks();
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 5);
    await expect(prompt(page)).toBeVisible();
    await page.clock.runFor(450);
    await expect(on).toBeEnabled();
    // No flicker: they looked the same while they took no answer.
    expect(await looks()).toEqual(guarded);

    // Enter held since before does nothing; a press that begins in the window and ends beside it neither.
    await page.keyboard.down('Enter');
    await on.focus();
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(prompt(page)).toBeVisible();
    await page.locator('[data-testid="sound-prompt"] p').hover();
    await page.mouse.down();
    await page.mouse.move(5, 5);
    await page.mouse.up();
    await expect(prompt(page)).toBeVisible();
    await page.clock.resume();

    // Esc: the seat button is gone, so the focus goes to the card.
    await page.keyboard.press('Escape');
    await expect(prompt(page)).toHaveCount(0);
    await expect(page.getByTestId('sound-card-switch')).toBeFocused();
    await expect(ask(page)).toHaveCount(0);
    expect(await stored(page)).toBeNull();

    await forget(page);
    await page.reload();
    await expect(on).toBeEnabled();
    await page.mouse.click(5, 5);
    await expect(prompt(page)).toHaveCount(0);
    expect(await stored(page)).toBeNull();
    await page.reload();
    await expectCard(a, false);
    await expect(prompt(page)).toHaveCount(0);

    // Answered by keyboard: the held key does not switch back.
    await forget(page);
    await page.reload();
    await expect(on).toBeEnabled();
    await on.focus();
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(prompt(page)).toHaveCount(0);
    await expect(page.getByTestId('sound-card-switch')).toBeFocused();
    await expectCard(a, true);
  } finally {
    await closeAll(people);
  }
});

test('the lobby behind the window does not scroll, a low window does, and closing it gives the scrolling back', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E sounds scroll' });
  const people: Person[] = [];
  try {
    const p = await newPerson(browser, 'Aki', { context: { viewport: { width: 640, height: 240 } } });
    people.push(p);
    const { page } = p;
    await fakeAudio(p);
    await join(p, room.links.team1!);
    const pageY = () => page.evaluate(() => window.scrollY);
    const rootStyle = () => page.evaluate(() => document.documentElement.getAttribute('style') ?? '');
    const wheel = async (x: number, y: number) => {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(300);
    };
    // Answered with a button, with Esc, and by the browser closing the window itself.
    for (const how of ['button', 'escape', 'browser'] as const) {
      await expect(prompt(page).getByTestId('sound-prompt-on')).toBeEnabled();
      const start = await pageY();
      await wheel(5, 120);
      expect(await pageY(), how).toBe(start);
      // Over the window: its last button comes into view, and at its end the page still stays.
      await wheel(320, 120);
      await expect(prompt(page).getByTestId('sound-prompt-never')).toBeInViewport({ ratio: 1 });
      await wheel(320, 120);
      expect(await pageY(), how).toBe(start);

      if (how === 'button') await prompt(page).getByTestId('sound-prompt-later').click();
      else if (how === 'escape') await page.keyboard.press('Escape');
      else await prompt(page).evaluate((d) => (d as HTMLDialogElement).close());
      await expect(prompt(page)).toHaveCount(0);
      expect(await rootStyle()).not.toMatch(/overflow|scrollbar/);
      await page.evaluate(() => window.scrollTo(0, 0));
      await wheel(5, 120);
      expect(await pageY(), how).toBeGreaterThan(0);
      await forget(page);
      await page.reload();
    }
  } finally {
    await closeAll(people);
  }
});

test('the window closes even where nothing can be stored', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E sounds no storage' });
  const people: Person[] = [];
  try {
    for (const how of ['later', 'never', 'on'] as const) {
      const p = await newPerson(browser, how);
      people.push(p);
      await fakeAudio(p);
      await join(p, room.links.team1!);
      await expect(prompt(p.page)).toBeVisible();
      await p.page.evaluate(() => {
        Storage.prototype.setItem = () => {
          throw new DOMException('full', 'QuotaExceededError');
        };
      });
      await answerPrompt(p.page, how);
      await expectCard(p, how === 'on');
      await expect(ask(p.page)).toHaveCount(0);
    }
  } finally {
    await closeAll(people);
  }
});

test('the card comes before the choice of a team as well', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E sounds seat', joinMode: 'open' });
  const people: Person[] = [];
  try {
    const p = await newPerson(browser, 'ベン', { lang: 'ja', context: { viewport: { width: 320, height: 640 } } });
    people.push(p);
    await fakeAudio(p);
    await join(p, room.links.open!);
    const seat = p.page.getByRole('button', { name: L('ja', 'room.lobby.join', { team: 'Alpha' }), exact: true });
    await expectAbove(p.page, card(p.page), seat);
    await shot(p.page, 'seat-320-ja');
    await card(p.page).getByTestId('sound-card-switch').click();
    await expectCard(p, true);
    await seat.click();
    await expect(p.page.getByTestId('my-status')).toBeVisible();
    await expect(card(p.page)).toHaveCount(1);
    await expectCard(p, true);
    await shot(p.page, 'on-320-ja');
  } finally {
    await closeAll(people);
  }
});

test('staff and organizers have the card too, and a saved "on" stays on', async ({ browser, request }) => {
  const people: Person[] = [];
  try {
    for (const mode of ['staffed', 'selfService'] as const) {
      const room = await createRoom(request, { title: `E2E sounds ${mode}`, mode });
      const p = await newPerson(browser, 'Stella');
      people.push(p);
      if (mode === 'selfService') await switchedOn(p);
      await fakeAudio(p);
      await join(p, room.links.manage);
      await expect(card(p.page)).toHaveCount(1);
      await expect(prompt(p.page)).toHaveCount(0);
      await expect(ask(p.page)).toHaveCount(mode === 'staffed' ? 1 : 0);
      await expectCard(p, mode === 'selfService');
    }
  } finally {
    await closeAll(people);
  }
});
