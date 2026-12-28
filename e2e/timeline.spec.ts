// The draft timeline keeps the current step wholly in view on phones and desktops and tells each
// step's details; around it, the practice draft has no desktop page scroll, the phone's turn bar
// stays on top and nothing overflows a 320px screen.
import { expect, test, type Page } from '@playwright/test';
import {
  claimCaptain,
  closeAll,
  confirmToss,
  createRoom,
  expectNoHorizontalOverflow,
  expectNoPageScroll,
  expectStatus,
  joinAs,
  L,
  newPerson,
  setReady,
  step,
  sync,
  type Lang,
  type Person,
} from './helpers';

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1366, height: 768 };
const NARROW = { width: 320, height: 640 };

const list = (page: Page) => page.getByTestId('sequence').getByRole('list', { name: /./ });

/** The current step lies inside the timeline's visible rectangle (polled: it may be sliding there). */
async function expectCurrentInView(page: Page, label: string) {
  await expect
    .poll(
      () =>
        list(page).evaluate((ol) => {
          const current = ol.querySelector('[aria-current="step"]');
          if (!current) return 'no current step';
          const o = ol.getBoundingClientRect();
          const c = current.getBoundingClientRect();
          const out = Math.max(o.left - c.left, c.right - o.right, o.top - c.top, c.bottom - o.bottom);
          return out <= 0.5 ? 'in view' : `out by ${out}px`;
        }),
      { message: label },
    )
    .toBe('in view');
}

/** Exactly the sides that have more to scroll to fade out. */
async function expectFades(page: Page) {
  await expect
    .poll(() =>
      list(page).evaluate((ol) => {
        const left = ol.scrollLeft > 1;
        const right = ol.scrollWidth - ol.clientWidth - ol.scrollLeft > 1;
        return left === ol.hasAttribute('data-fade-left') && right === ol.hasAttribute('data-fade-right');
      }),
    )
    .toBe(true);
}

test('timeline: the current step stays in view from the first to the last step, on phone and desktop', async ({ browser, request }) => {
  test.setTimeout(150_000);
  const room = await createRoom(request, { title: 'E2E timeline', mode: 'selfService', startMode: 'auto' });
  const people: Person[] = [];
  try {
    const a = await joinAs(browser, room.links.team1!, 'Aki', { context: { viewport: PHONE } });
    const b = await joinAs(browser, room.links.team2!, 'ベン', { lang: 'ja', context: { viewport: DESKTOP } });
    people.push(a, b);
    await claimCaptain(a);
    await claimCaptain(b);
    await setReady(a);
    await setReady(b);
    await expectStatus(people, 'drafting');

    const rightFor = (p: Person) => (p === a ? 0 : 1) as 0 | 1;
    let steps = 0;
    for (; steps < 80; steps++) {
      await sync(people);
      if ((await a.page.getByTestId('room-screen').getAttribute('data-status')) !== 'drafting') break;
      await expectCurrentInView(a.page, `step ${steps}, phone`);
      await expectCurrentInView(b.page, `step ${steps}, desktop`);
      await expectFades(a.page);
      // Every few steps the two swap widths: centered again after a resize, without a new step.
      if (steps % 5 === 2) {
        await a.page.setViewportSize(DESKTOP);
        await b.page.setViewportSize(PHONE);
        await expectCurrentInView(a.page, `step ${steps}, phone → desktop`);
        await expectCurrentInView(b.page, `step ${steps}, desktop → phone`);
        await a.page.setViewportSize(NARROW);
        await expectCurrentInView(a.page, `step ${steps}, 320px`);
        await expectNoHorizontalOverflow(a.page, `step ${steps}, 320px`);
        await a.page.setViewportSize(PHONE);
        await b.page.setViewportSize(DESKTOP);
        await expectCurrentInView(a.page, `step ${steps}, back on the phone`);
      }
      if (!(await step(people, { rightFor }))) break;
    }
    expect(steps).toBeGreaterThan(10);
    await expectStatus(people, 'complete');

    // The finalize window has no card over it (short timeout: not one that ran out by itself); it
    // shows the last action itself, which opens the history above it.
    for (const p of people) {
      const finalize = p.page.getByTestId('finalize-confirm-dialog');
      await expect(finalize).toBeVisible();
      await expect(p.page.getByTestId('action-announcement')).toHaveCount(0, { timeout: 500 });
      await expect(finalize.getByTestId('finalize-last-action')).toBeVisible();
    }
    const chip = a.page.getByTestId('finalize-last-action');
    await chip.click();
    const history = a.page.getByRole('dialog', { name: L('en', 'room.history') });
    await expect(history).toBeVisible();
    await a.page.keyboard.press('Escape');
    await expect(history).toHaveCount(0);
    await expect(a.page.getByTestId('finalize-confirm-dialog')).toBeVisible();

    // Done: the last step is in view.
    await expect
      .poll(() =>
        list(a.page).evaluate((ol) => {
          const o = ol.getBoundingClientRect();
          const last = ol.lastElementChild!.getBoundingClientRect();
          return last.left >= o.left - 0.5 && last.right <= o.right + 0.5;
        }),
      )
      .toBe(true);
    await expectFades(a.page);

    // The phone's legend leaves the width to the timeline.
    const seq = (await a.page.getByTestId('sequence').boundingBox())!;
    const ol = (await list(a.page).boundingBox())!;
    expect(seq.width - ol.width).toBeLessThanOrEqual(37);

    // ---- step details: tap, switch, Escape, outside tap, keyboard
    // The finalize window opens by itself on completion.
    await a.page.getByTestId('finalize-confirm-dialog').waitFor();
    await a.page.keyboard.press('Escape');
    await expect(a.page.getByRole('dialog')).toHaveCount(0);
    const buttons = list(a.page).getByRole('button');
    const card = a.page.getByTestId('timeline-detail');
    await buttons.last().click();
    await expect(card).toBeVisible();
    await expect(buttons.last()).toHaveAttribute('aria-expanded', 'true');
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
    await a.page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);

    await buttons.last().click();
    await expect(card).toBeVisible();
    await buttons.last().click();
    await expect(card).toHaveCount(0);
    await buttons.last().click();
    await a.page.getByRole('heading', { level: 1 }).click();
    await expect(card).toHaveCount(0);

    // One step in the Tab order; arrows move between them.
    await expect(list(a.page).locator('button[tabindex="0"]')).toHaveCount(1);
    await list(a.page).focus();
    await a.page.keyboard.press('Tab');
    await expect(list(a.page).locator('button:focus')).toHaveCount(1);
    await a.page.keyboard.press('Home');
    await expect(buttons.first()).toBeFocused();
    await a.page.keyboard.press('ArrowRight');
    await expect(buttons.nth(1)).toBeFocused();
    await a.page.keyboard.press('Enter');
    await expect(card).toBeVisible();
    await expectNoHorizontalOverflow(a.page, 'details open');
  } finally {
    await closeAll(people);
  }
});

test('practice draft: no desktop page scroll; on phones the turn bar stays under the coach bar', async ({ browser }) => {
  const people: Person[] = [];
  try {
    const p = await newPerson(browser, 'player', { context: { viewport: DESKTOP } });
    people.push(p);
    const { page } = p;
    await page.goto('/tutorial');
    await expectStatus([p], 'lobby');
    await claimCaptain(p);
    await expectNoPageScroll(page, 'practice lobby');
    await setReady(p);
    await expectStatus([p], 'drafting');
    await expectNoPageScroll(page, 'practice toss');
    await confirmToss(p);
    await expect(page.getByTestId('select-prompt')).toBeVisible({ timeout: 15_000 });
    await expectNoPageScroll(page, 'practice ban');
    await expectCurrentInView(page, 'practice, desktop');

    await page.setViewportSize(PHONE);
    await expectCurrentInView(page, 'practice, phone');
    // Short enough that the page scrolls well past the room header.
    await page.setViewportSize({ width: PHONE.width, height: 560 });
    await page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight));
    const coach = (await page.getByTestId('tutorial-bar').boundingBox())!;
    const top = (await page.getByTestId('top-bar').boundingBox())!;
    expect(Math.abs(top.y - (coach.y + coach.height))).toBeLessThanOrEqual(1.5);
    // One row: no taller than its minimum.
    expect(top.height).toBeLessThanOrEqual(50);
    await expect(page.getByTestId('top-bar')).toBeInViewport({ ratio: 1 });

    await page.setViewportSize(NARROW);
    await expectNoHorizontalOverflow(page, 'practice, 320px');
    await expectCurrentInView(page, 'practice, 320px');
    expect((await page.getByTestId('top-bar').boundingBox())!.height).toBeLessThanOrEqual(50);
  } finally {
    await closeAll(people);
  }
});

test('320px: the home header and the staff lobby do not overflow', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E narrow', mode: 'staffed', startMode: 'staff' });
  const people: Person[] = [];
  try {
    for (const lang of ['en', 'ja'] as Lang[]) {
      const p = await joinAs(browser, room.links.manage, `Stella ${lang}`, { lang, context: { viewport: NARROW } });
      people.push(p);
      const start = p.page.getByRole('button', { name: `▶ ${L(lang, 'room.lobby.forceStart')}` });
      await expect(start).toBeVisible();
      const box = (await start.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(NARROW.width);
      await expectNoHorizontalOverflow(p.page, `staff lobby (${lang})`);
      await p.page.goto('/');
      await expect(p.page.getByTestId('nav-guide')).toBeVisible();
      await expectNoHorizontalOverflow(p.page, `home (${lang})`);
      await p.page.goto('/guide');
      await expectNoHorizontalOverflow(p.page, `guide (${lang})`);
    }
  } finally {
    await closeAll(people);
  }
});
