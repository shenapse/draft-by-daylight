// Recent drafts on the home page: the way back for someone who closed the room or the result.
import { expect, test, type Page } from '@playwright/test';
import { claimCaptain, closeAll, confirmFinalize, createRoom, esc, expectNoRawKeys, expectStatus, joinAs, L, newPerson, runDraft, setReady, type Lang, type Person } from './helpers';

const section = (page: Page) => page.getByTestId('recent-drafts');
const rows = (page: Page) => section(page).getByRole('listitem');
/** Clicks the row away from its buttons, as a pointer would: the link covers the whole row. */
async function clickRow(page: Page, title: string): Promise<void> {
  const box = (await rows(page).getByText(title).boundingBox())!;
  await page.mouse.click(box.x + 10, box.y + box.height / 2);
}
const id = (n: number) => String(n).padStart(22, 'r');

/** Puts entries into the browser's list, the newest first. */
async function seed(p: Person, titles: string[], over: object = {}): Promise<void> {
  await p.page.goto('/');
  await p.page.evaluate(
    ({ list, o }) => localStorage.setItem('pb.recent', JSON.stringify(list.map((e, i) => ({ ...e, updatedAt: Date.now() - i * 60_000, ...o })))),
    {
      list: titles.map((title, i) => ({ roomId: id(i), resultId: id(100 + i), title, teamNames: ['Alpha', 'Bravo'], sideNames: 'fixed', status: 'finalized' })),
      o: over,
    },
  );
  await p.page.reload();
}

test('a player who left before the last confirmation gets back to the room, then to the result', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E recent' });
  const people: Person[] = [];
  try {
    const a = await joinAs(browser, room.links.team1!, 'Aki');
    const b = await joinAs(browser, room.links.team2!, 'Bo');
    people.push(a, b);
    await claimCaptain(a);
    await claimCaptain(b);
    // Not started: nothing to come back to.
    await a.page.goto('/');
    await expect(a.page.getByRole('heading', { level: 1 }).or(a.page.getByText(L('en', 'home.pitch'))).first()).toBeVisible();
    await expect(section(a.page)).toHaveCount(0);
    await a.page.goto(`/r/${room.roomId}`);
    await setReady(a);
    await setReady(b);
    await runDraft([a, b]);
    await confirmFinalize(a);

    await a.page.goto('/');
    await expect(rows(a.page)).toHaveCount(1);
    await expect(rows(a.page)).toContainText('Alpha vs Bravo');
    await expect(rows(a.page)).toContainText(L('en', 'home.recent.status.complete'));
    await expectNoRawKeys(a.page);

    // The other captain confirms meanwhile: the room has the result, and the list learns of it.
    await confirmFinalize(b);
    await expectStatus([b], 'finalized');
    await a.page.getByRole('link', { name: `${L('en', 'home.recent.openRoom')} E2E recent` }).click();
    await expectStatus([a], 'finalized');
    await expect(a.page.getByTestId('open-result')).toBeVisible();
    await a.page.goto('/');
    await expect(rows(a.page)).toContainText(L('en', 'home.recent.status.finalized'));

    // Anywhere on the row opens the result, in this tab.
    await clickRow(a.page, 'E2E recent');
    await a.page.waitForURL(/\/result\//);
    await expect(a.page.getByRole('heading', { level: 1, name: 'E2E recent' })).toBeVisible();

    // Someone who only views the shared result has no such list.
    const viewer = await newPerson(browser, 'Viewer');
    people.push(viewer);
    await viewer.page.goto(a.page.url());
    await expect(viewer.page.getByRole('heading', { level: 1, name: 'E2E recent' })).toBeVisible();
    await viewer.page.goto('/');
    await expect(viewer.page.getByText(L('en', 'home.pitch'))).toBeVisible();
    await expect(section(viewer.page)).toHaveCount(0);

    await a.page.goBack();
    await expect(rows(a.page)).toHaveCount(1);
  } finally {
    await closeAll(people);
  }
});

test('shows three until asked for all; removing can be undone, by keyboard too', async ({ browser }) => {
  const p = await newPerson(browser, 'Kay');
  try {
    await seed(p, ['One', 'Two', 'Three', 'Four']);
    await expect(rows(p.page)).toHaveCount(3);
    const toggle = p.page.getByRole('button', { name: L('en', 'home.recent.showAll', { n: 4 }) });
    const less = p.page.getByRole('button', { name: L('en', 'home.recent.showLess'), exact: true });
    await toggle.click();
    await expect(rows(p.page)).toHaveCount(4);
    await less.click();
    await expect(rows(p.page)).toHaveCount(3);
    await toggle.click();

    await p.page.getByRole('button', { name: L('en', 'home.recent.remove', { name: 'Two' }) }).press('Enter');
    await expect(rows(p.page)).toHaveCount(3);
    await expect(less).toHaveCount(0);
    await expect(section(p.page).getByRole('status')).toHaveText(L('en', 'home.recent.removed', { name: 'Two' }));
    const undo = p.page.getByRole('button', { name: L('en', 'home.recent.undo'), exact: true });
    await expect(undo).toBeFocused();
    await undo.press('Enter');
    await expect(rows(p.page)).toHaveCount(4);
    await expect(rows(p.page).nth(1)).toContainText('Two');
    await expect(p.page.getByRole('link', { name: new RegExp(`${esc('Two')}$`) })).toBeFocused();

    // Removing the last one leaves the undo until the page is left.
    await seed(p, ['Only']);
    await p.page.getByRole('button', { name: L('en', 'home.recent.remove', { name: 'Only' }) }).click();
    await expect(rows(p.page)).toHaveCount(0);
    await expect(undo).toBeVisible();
    await p.page.reload();
    await expect(p.page.getByText(L('en', 'home.pitch'))).toBeVisible();
    await expect(section(p.page)).toHaveCount(0);
  } finally {
    await closeAll([p]);
  }
});

test('a room that is gone leaves the list once opened', async ({ browser }) => {
  const p = await newPerson(browser, 'Gone');
  try {
    await seed(p, ['Old room'], { resultId: null, status: 'drafting' });
    await clickRow(p.page, 'Old room');
    await expect(p.page.getByText(L('en', 'room.noSession.title'))).toBeVisible();
    await p.page.getByRole('link', { name: L('en', 'nav.home') }).click();
    await expect(p.page.getByText(L('en', 'home.pitch'))).toBeVisible();
    await expect(section(p.page)).toHaveCount(0);
  } finally {
    await closeAll([p]);
  }
});

for (const lang of ['en', 'ja'] as Lang[])
  test(`fits a phone, long names included (${lang})`, async ({ browser }) => {
    const p = await newPerson(browser, 'Pho', { lang, context: { viewport: { width: 375, height: 667 } } });
    try {
      await seed(p, ['W'.repeat(80), 'Short', 'Third', 'Fourth'], { teamNames: ['M'.repeat(40), ''], resultId: null, status: 'complete' });
      await expect(rows(p.page)).toHaveCount(3);
      expect(await p.page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
      // A long name takes two lines, no more.
      const height = async (i: number) => (await rows(p.page).nth(i).locator('p').first().boundingBox())!.height;
      expect(await height(0)).toBeCloseTo(2 * (await height(1)), 0);
      await expect(rows(p.page).first()).toBeInViewport({ ratio: 1 });
      const box = await rows(p.page).first().getByRole('button').boundingBox();
      expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(36);
      await expectNoRawKeys(p.page);
    } finally {
      await closeAll([p]);
    }
  });
