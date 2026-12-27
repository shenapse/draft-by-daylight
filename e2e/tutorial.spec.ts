// Interactive practice draft tutorial (/tutorial):
// lobby (claim captain + ready) -> coin toss confirmation -> bans & picks against the bot ->
// undo request & automatic approval -> finalization -> local result preview -> restart.
import { expect, test } from '@playwright/test';
import {
  availableTiles,
  claimCaptain,
  closeAll,
  confirmFinalize,
  confirmToss,
  expectNoHorizontalOverflow,
  expectNoRawKeys,
  expectStatus,
  L,
  newPerson,
  screen,
  selectAndConfirm,
  selectPrompt,
  setReady,
  type Person,
} from './helpers';

test('practice draft tutorial: complete walkthrough, undo and result preview', async ({ browser }) => {
  test.setTimeout(90_000);
  const people: Person[] = [];
  try {
    const p = await newPerson(browser, 'player', { askSounds: true });
    people.push(p);
    const { page } = p;

    // Practice is offered above the room cards on the homepage.
    await page.goto('/');
    await expect(page.locator('header a[href="/tutorial"]')).toHaveCount(0);
    await page.getByRole('main').getByRole('link', { name: L('en', 'home.practice.action') }).click();
    await expect(page).toHaveURL(/\/tutorial$/);
    await expectStatus([p], 'lobby');
    await expectNoRawKeys(page);
    await expectNoHorizontalOverflow(page);

    const bar = page.getByTestId('tutorial-bar');
    await expect(bar).toHaveAttribute('data-step', '1');
    // Practice does not open the window that asks about sound alerts; the card is there.
    await expect(page.getByTestId('sound-card')).toBeVisible();
    await expect(page.getByTestId('sound-prompt')).toHaveCount(0);

    // Step 1: Claim captain.
    await claimCaptain(p);
    await expect(bar).toHaveAttribute('data-step', '2');

    // Step 2: Mark team ready -> auto-start into opening coin toss.
    await setReady(p);
    await expectStatus([p], 'drafting');
    await expect(bar).toHaveAttribute('data-step', '3');

    // Step 3: Confirm the coin toss (bot confirms automatically too).
    await confirmToss(p);
    await expect(page.getByTestId('toss-reveal')).toBeHidden({ timeout: 10_000 });

    // Steps 4-6: Play through all 3 player turns (ban -> pick -> extra ban), testing undo once.
    let didUndo = false;
    for (let safety = 0; safety < 15; safety++) {
      const status = await screen(p).getAttribute('data-status');
      if (status === 'complete' || status === 'finalized') break;

      const myTurn = await selectPrompt(p)
        .waitFor({ state: 'visible', timeout: 8000 })
        .then(() => true)
        .catch(() => false);
      if (!myTurn) continue;

      const beforeCount = await availableTiles(p).count();
      await selectAndConfirm(p);

      // Exercise undo once after the player's first confirmed action.
      if (!didUndo) {
        didUndo = true;
        const undoBtn = page.getByRole('button', { name: L('en', 'room.undo.request') });
        await expect(undoBtn).toBeVisible();
        await undoBtn.click();
        await page.getByRole('dialog').getByRole('button', { name: L('en', 'room.undo.request') }).click();
        // Bot approves automatically and the available killer count returns to beforeCount.
        await expect.poll(() => availableTiles(p).count(), { timeout: 8000 }).toBe(beforeCount);
      }
    }

    // Step 7: Finalize.
    await expectStatus([p], 'complete');
    await expect(bar).toHaveAttribute('data-step', '7');
    await confirmFinalize(p);
    await expectStatus([p], 'finalized');
    await expectNoRawKeys(page);

    // Open local result preview and check it renders without a broken server link.
    await page.getByTestId('tutorial-view-result').click();
    await expect(page.getByText(L('en', 'tutorial.resultNotice'))).toBeVisible();
    await expect(page.getByRole('button', { name: L('en', 'result.copyLink') })).toHaveCount(0);
    await expectNoRawKeys(page);

    // Practice decides no starting sides: the sets, the rules and the image options leave them out.
    await expect(page.getByText(L('en', 'room.set.killerFirstLabel'))).toHaveCount(0);
    await page.getByTestId('result-rules').getByRole('button', { name: L('en', 'result.rules') }).first().click();
    await expect(page.getByText(L('en', 'room.rules.timer'), { exact: true })).toBeVisible();
    await expect(page.getByText(L('en', 'room.rules.sidesTitle'), { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: L('en', 'result.image.button') }).click();
    const image = page.getByRole('dialog', { name: L('en', 'result.image.title') });
    await expect(image.getByRole('checkbox', { name: L('en', 'result.image.timeline') })).toBeChecked();
    await expect(image.getByRole('checkbox', { name: L('en', 'result.image.item.side') })).toHaveCount(0);
    await image.getByRole('button', { name: L('en', 'result.image.close') }).click();

    // Switch to Japanese on the result preview and verify localized strings.
    await page.getByRole('button', { name: L('en', 'lang.ja') }).click();
    await expect(page.getByText(L('ja', 'tutorial.resultNotice'))).toBeVisible();
    await expectNoRawKeys(page);

    // Restart returns cleanly to Step 1 in the lobby.
    await page.getByTestId('tutorial-restart').click();
    await expectStatus([p], 'lobby');
    await expect(bar).toHaveAttribute('data-step', '1');
  } finally {
    await closeAll(people);
  }
});

test('quick guide (/guide): roles, collapsed FAQ, language switch and navigation to practice draft', async ({ browser }) => {
  const people: Person[] = [];
  try {
    const p = await newPerson(browser, 'reader');
    people.push(p);
    const { page } = p;

    await page.goto('/');
    await page.getByTestId('nav-guide').click();
    await expect(page).toHaveURL(/\/guide$/);
    await expect(page.getByText(L('en', 'guide.summary'))).toBeVisible();
    await expectNoRawKeys(page);
    await expectNoHorizontalOverflow(page);

    // Every role is shown at once, each under its own name.
    for (const role of ['captain', 'member', 'duel'] as const)
      await expect(page.getByTestId(`guide-role-${role}`).getByRole('heading', { name: L('en', `guide.roles.${role}.tab`) })).toBeVisible();

    // The questions are listed; an answer shows only once its question is opened.
    await expect(page.getByText(L('en', 'guide.faq.1.a'))).toBeHidden();
    await page.getByText(L('en', 'guide.faq.1.q')).click();
    await expect(page.getByText(L('en', 'guide.faq.1.a'))).toBeVisible();

    // Switch to Japanese and check summary & no raw keys.
    await page.getByRole('button', { name: L('en', 'lang.ja') }).click();
    await expect(page.getByText(L('ja', 'guide.summary'))).toBeVisible();
    await expectNoRawKeys(page);
    await expectNoHorizontalOverflow(page);

    // Follow CTA to the practice draft.
    await page.getByTestId('guide-try-top').click();
    await expect(page).toHaveURL(/\/tutorial$/);
    await expectStatus([p], 'lobby');
  } finally {
    await closeAll(people);
  }
});
