// Announcements: what the other team does shows as a card below the turn bar and stays in the action
// bar as the last action; hidden requests are told without their content; a loaded page announces nothing.
import { expect, test, type Page } from '@playwright/test';
import {
  availableTiles,
  chooseTeam,
  claimCaptain,
  closeAll,
  confirmToss,
  createRoom,
  expectNoHorizontalOverflow,
  expectNoRawKeys,
  expectStatus,
  joinAs,
  L,
  newPerson,
  pool,
  selectAndConfirm,
  selectConfirmDialog,
  selectPrompt,
  setReady,
  submitRight,
  sync,
  turnOf,
  type Person,
} from './helpers';

const PHONE = { width: 390, height: 844 };
const SHOTS = process.env.SHOTS;
const card = (page: Page) => page.getByTestId('action-announcement');
const last = (page: Page) => page.getByTestId('last-action');
const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` })));

/** The card lies below the turn bar, inside the screen. */
async function expectBelowTopBar(page: Page) {
  const box = (await card(page).boundingBox())!;
  const bar = (await page.getByTestId('top-bar').boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
}

test('announcements: hidden requests, bans, the last action, dialogs, pause and reload', async ({ browser, request }) => {
  test.setTimeout(120_000);
  const room = await createRoom(request, { title: 'E2E announce', mode: 'staffed', startMode: 'auto' });
  const people: Person[] = [];
  try {
    const staff = await joinAs(browser, room.links.manage, 'Stella');
    const a = await joinAs(browser, room.links.team1!, 'Aki');
    const b = await joinAs(browser, room.links.team2!, 'ベン', { lang: 'ja', context: { viewport: PHONE } });
    people.push(staff, a, b);
    await claimCaptain(a);
    await claimCaptain(b);
    await setReady(a);
    await setReady(b);
    await expectStatus(people, 'drafting');
    await expect(last(a.page)).toHaveText(L('en', 'room.lastAction.none'));

    // ---- a rights request: the other side learns that it is in, not what it is
    await submitRight(a, 0);
    await expect(card(b.page)).toContainText(L('ja', 'room.announce.rightsSubmitted', { team: 'Alpha' }));
    const right = L('en', 'room.right.chooseFirst.ban', { phase: 'Primary bans' });
    const rightJa = L('ja', 'room.right.chooseFirst.ban', { phase: 'Primary bans' });
    await expect(card(b.page)).not.toContainText(rightJa);
    await expect(b.page.getByTestId('announce-live')).not.toContainText(rightJa);
    await shot(b.page, 'submitted-phone');
    await expect(card(a.page)).toHaveCount(0);
    await expect(card(b.page)).toHaveCount(0, { timeout: 4000 });

    // Both in: one card with both requests, for everyone.
    await submitRight(b, 1);
    for (const p of people) {
      await expect(card(p.page)).toContainText(L(p.lang, 'room.announce.rights'));
      await expect(card(p.page)).not.toContainText(L(p.lang, 'room.announce.rightsSubmitted', { team: 'Bravo' }));
    }
    await expect(card(a.page)).toContainText(L('en', 'room.announce.rights.granted', { right }));
    await shot(a.page, 'rights');
    await shot(b.page, 'rights-phone');
    // Alpha has to choose now: the card says so, too.
    await expect(card(a.page).getByTestId('announce-turn')).toContainText(L('en', 'room.pending.chooseFirst', { phase: 'Primary bans' }));

    // ---- a ban: the full card with the killer and the turn it leads to; short for who made it
    await chooseTeam(a, 0);
    await sync(people);
    const label = (await selectAndConfirm(a, 'The Nurse')).split(' — ')[0]!;
    expect(label).toBe('The Nurse');
    const nurseJa = 'ナース';
    await expect(card(b.page)).toContainText(nurseJa);
    await expect(card(b.page)).toHaveAttribute('data-tone', 'ban');
    await expect(card(b.page)).not.toHaveAttribute('data-compact');
    await expect(card(b.page)).toContainText('Alpha');
    await expect(b.page.getByTestId('announce-turn')).toHaveText(`▶${L('ja', 'room.announce.turn', { action: L('ja', 'room.pending.ban') })}`);
    await expectBelowTopBar(b.page);
    await shot(b.page, 'ban-phone');
    await shot(staff.page, 'ban-staff');
    await expect(b.page.getByTestId('announce-live')).toContainText(L('ja', 'history.ban', { team: 'Alpha', killer: nurseJa }));
    await expect(pool(b).locator('[data-recent="ban"]')).toHaveCount(1);
    await expectNoHorizontalOverflow(b.page, 'card on a phone');
    for (const p of people) await expectNoRawKeys(p.page);

    // A tap on a killer asks for a decision: the card gives way, and does not come back. The short
    // timeouts: the card must not merely have run out by itself.
    await expect(card(b.page)).toBeVisible();
    await availableTiles(b).last().click({ timeout: 1000 });
    await expect(selectConfirmDialog(b)).toBeVisible();
    await expect(card(b.page)).toHaveCount(0, { timeout: 500 });
    await selectConfirmDialog(b).getByRole('button', { name: L('ja', 'btn.cancel'), exact: true }).click();
    await expect(selectConfirmDialog(b)).toBeHidden();
    await expect(card(b.page)).toHaveCount(0, { timeout: 500 });

    // It goes by itself; the last action stays.
    for (const p of people) {
      await expect(card(p.page)).toHaveCount(0, { timeout: 8000 });
      await expect(last(p.page)).toContainText(p.lang === 'ja' ? nurseJa : 'The Nurse');
    }
    await shot(b.page, 'chip-phone');
    await shot(a.page, 'chip');
    // The turn is told once, by the turn bar.
    await expect(a.page.getByTestId('waiting-line')).toHaveCount(0);

    // ---- the chip opens the history; the next card shows above that open dialog, and a click closes only the card
    await last(a.page).click();
    const history = a.page.getByRole('dialog', { name: L('en', 'room.history') });
    await expect(history).toContainText(L('en', 'history.ban', { team: 'Alpha', killer: 'The Nurse' }));
    await selectAndConfirm(b, 'ブライト');
    await expect(card(a.page)).toContainText('The Blight');
    await expect(card(b.page)).toHaveAttribute('data-compact', 'true');
    await shot(a.page, 'over-dialog');
    // Opened again above the dialog: a card in the page would be hidden behind it.
    await expect(card(a.page).locator('xpath=..')).toHaveJSProperty('popover', 'manual');
    expect(await card(a.page).evaluate((el) => el.parentElement!.matches(':popover-open'))).toBe(true);
    const box = (await card(a.page).boundingBox())!;
    await a.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(card(a.page)).toHaveCount(0);
    await expect(history).toBeVisible();
    await a.page.keyboard.press('Escape');
    await expect(history).toHaveCount(0);

    // ---- pause and resume: whose turn it is gets told again, on a card of its own
    await sync(people);
    await expect.poll(() => turnOf(b)).toBe('select');
    await expect(card(b.page)).toHaveCount(0, { timeout: 8000 });
    await staff.page.getByRole('button', { name: `⏸ ${L('en', 'room.staff.pause')}` }).click();
    await expect(selectPrompt(b)).toHaveCount(0);
    await staff.page.getByRole('button', { name: `▶ ${L('en', 'room.staff.resume')}` }).click();
    await expect(card(b.page)).toHaveAttribute('data-tone', 'turn');
    await expect(card(b.page)).toHaveText(`▶${L('ja', 'room.announce.turn', { action: L('ja', 'room.pending.ban') })}`);
    await b.page.keyboard.press('Escape');
    await expect(card(b.page)).toHaveCount(0);

    // ---- a background tab waits: the card shows on return, and stays while the pointer is on it
    const setHidden = (hidden: boolean) =>
      a.page.evaluate((h) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    await setHidden(true);
    await selectAndConfirm(b, 'スピリット');
    await expect(last(a.page)).toContainText('The Spirit');
    await a.page.waitForTimeout(600);
    await expect(card(a.page)).toHaveCount(0);
    await setHidden(false);
    await expect(card(a.page)).toContainText('The Spirit');
    await expect(card(a.page).getByTestId('announce-turn')).toBeVisible();
    const over = (await card(a.page).boundingBox())!;
    await a.page.mouse.move(over.x + 30, over.y + 20);
    await a.page.mouse.move(over.x + 40, over.y + 25);
    await a.page.waitForTimeout(5500);
    await expect(card(a.page)).toBeVisible();
    await a.page.mouse.move(5, 760);
    await expect(card(a.page)).toHaveCount(0, { timeout: 6000 });

    // ---- a loaded page announces nothing, but shows the last action
    await a.page.reload();
    await expect(last(a.page)).toContainText('The Spirit');
    await a.page.waitForTimeout(800);
    await expect(card(a.page)).toHaveCount(0);
    await expect(pool(a).locator('[data-recent]')).toHaveCount(0);
  } finally {
    await closeAll(people);
  }
});

test('announcements: the practice draft tells what the opponent did', async ({ browser }) => {
  const people: Person[] = [];
  try {
    const p = await newPerson(browser, 'player');
    people.push(p);
    const { page } = p;
    await page.goto('/tutorial');
    await claimCaptain(p);
    await setReady(p);
    await confirmToss(p);
    // The toss has its own card: nothing is announced for it. Whoever starts, the opponent's ban is.
    await expect(selectPrompt(p)).toBeVisible({ timeout: 10_000 });
    if ((await page.locator('[data-testid="last-action"]').textContent()) === L('en', 'room.lastAction.none')) await selectAndConfirm(p);
    const byOpponent = card(page).filter({ hasText: L('en', 'tutorial.team2') });
    await expect(byOpponent).toHaveAttribute('data-tone', 'ban', { timeout: 10_000 });
    await expect(byOpponent.getByTestId('announce-turn')).toBeVisible();
    await expectBelowTopBar(page);
    await shot(page, 'practice');
    await expect(last(page)).toBeVisible();

    // Starting over forgets it all without a word.
    await page.getByTestId('tutorial-restart').click();
    await expectStatus([p], 'lobby');
    await expect(card(page)).toHaveCount(0);
  } finally {
    await closeAll(people);
  }
});
