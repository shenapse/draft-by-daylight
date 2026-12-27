// Keyboard and touch use, toasts over modal dialogs and the reconnect banner.
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import {
  applied,
  availableTiles,
  claimCaptain,
  closeAll,
  confirmSelect,
  createRoom,
  expectNoHorizontalOverflow,
  expectNoRawKeys,
  expectStatus,
  join,
  joinAs,
  L,
  Lre,
  newPerson,
  revision,
  selectConfirmDialog,
  setReady,
  step,
  sync,
  type Person,
} from './helpers';

const PHONE = { width: 390, height: 844 };
const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` })));

/** The page's room socket, so a test can cut it and speak as the server. */
async function tapSocket(page: Page) {
  let current: WebSocketRoute | null = null;
  let down = false;
  await page.routeWebSocket(/\/api\/rooms\/[^/]+\/ws$/, (ws) => {
    if (down) return void ws.close();
    current = ws;
    ws.connectToServer();
  });
  return {
    error: (error: string) => current!.send(JSON.stringify({ type: 'error', error })),
    async cut() {
      down = true;
      await current!.close();
    },
    async restore() {
      down = false;
      // Without waiting out the backoff.
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
    },
  };
}

const prompt = (p: Person) => p.page.getByTestId('action-prompt-modal');
const toasts = (p: Person) => p.page.locator('[data-toasts] [role="alert"]');

async function startRoom(people: Person[]) {
  for (const p of people) await claimCaptain(p);
  for (const p of people) await setReady(p);
  await expectStatus(people, 'drafting');
}

test('prompt keys, hints, toasts over dialogs and the reconnect banner', async ({ browser, request }) => {
  test.setTimeout(150_000);
  const room = await createRoom(request, { title: 'E2E a11y', mode: 'selfService', startMode: 'auto' });
  const people: Person[] = [];
  try {
    const a = await newPerson(browser, 'Aki');
    const b = await newPerson(browser, 'ベン', { lang: 'ja', context: { viewport: PHONE } });
    people.push(a, b);
    const socket = await tapSocket(a.page);
    const socketB = await tapSocket(b.page);
    await join(a, room.links.team1!);
    await join(b, room.links.team2!);
    await startRoom(people);

    // ---- the prompt takes the focus; arrows choose, around the ends
    const radios = prompt(a).getByRole('radio');
    await expect(prompt(a)).toHaveRole('dialog');
    await expect(radios.first()).toBeFocused();
    await expect(radios.first()).not.toBeChecked();
    for (const [key, at] of [['ArrowDown', 1], ['ArrowDown', 0], ['ArrowUp', 1], ['ArrowRight', 0], ['ArrowLeft', 1]] as const) {
      await a.page.keyboard.press(key);
      await expect(radios.nth(at)).toBeFocused();
      await expect(radios.nth(at)).toBeChecked();
    }

    // ---- Escape is "view board"; the button that brings the prompt back has the focus
    await a.page.keyboard.press('Escape');
    await expect(prompt(a)).toHaveCount(0);
    await expect(a.page.getByTestId('action-prompt-open')).toBeFocused();
    await a.page.keyboard.press('Enter');
    await expect(radios.first()).toBeFocused();

    // ---- what is on top takes Escape first: a drawer, then a hint
    await a.page.getByRole('button', { name: L('en', 'room.history'), exact: true }).click();
    const history = a.page.getByRole('dialog', { name: L('en', 'room.history') });
    await expect(history).toBeVisible();
    await a.page.keyboard.press('Escape');
    await expect(history).toHaveCount(0);
    await expect(prompt(a)).toBeVisible();

    const mode = a.page.getByRole('button', { name: L('en', 'room.mode.selfService'), exact: true });
    await mode.click();
    await expect(a.page.getByTestId('hint')).toHaveText(L('en', 'room.mode.selfServiceHelp'));
    await shot(a.page, 'hint-mode');
    await a.page.keyboard.press('Escape');
    await expect(a.page.getByTestId('hint')).toHaveCount(0);
    await expect(prompt(a)).toBeVisible();
    await mode.press('Enter');
    await expect(a.page.getByTestId('hint')).toBeVisible();
    await a.page.mouse.click(5, 700);
    await expect(a.page.getByTestId('hint')).toHaveCount(0);

    // ---- on a phone the mode is told in the rules
    await b.page.keyboard.press('Escape');
    await b.page.getByRole('button', { name: L('ja', 'room.rules'), exact: true }).click();
    const rules = b.page.getByRole('dialog', { name: L('ja', 'room.rules') });
    await expect(rules).toContainText(L('ja', 'room.mode.selfServiceHelp'));
    await b.page.keyboard.press('Escape');
    await expect(rules).toHaveCount(0);
    await b.page.getByTestId('action-prompt-open').click();

    // ---- on to the first ban
    for (let i = 0; i < 8; i++) {
      await sync(people);
      if (await a.page.getByTestId('select-prompt').count()) break;
      await step(people);
    }
    await expect(a.page.getByTestId('select-prompt')).toBeVisible();

    // ---- a toast over a modal dialog is on top and usable
    await availableTiles(a).first().click();
    const dialog = selectConfirmDialog(a);
    await expect(dialog).toBeVisible();
    socket.error('stale');
    await expect(dialog.locator('[data-toasts] [role="alert"]')).toBeVisible();
    await shot(a.page, 'toast-over-dialog');
    await toasts(a).getByRole('button', { name: L('en', 'btn.close') }).click(); // fails if inert or covered
    await expect(toasts(a)).toHaveCount(0);
    await expect(dialog).toBeVisible();

    // ---- it stays while the pointer is on it, or the focus
    socket.error('stale');
    await toasts(a).hover();
    await a.page.waitForTimeout(7000);
    await expect(toasts(a)).toBeVisible();
    await a.page.mouse.move(5, 700);
    await expect(toasts(a)).toHaveCount(0, { timeout: 8000 });

    socket.error('stale');
    await toasts(a).getByRole('button').focus();
    await a.page.waitForTimeout(7000);
    await expect(toasts(a)).toBeVisible();
    await dialog.getByRole('button', { name: L('en', 'btn.cancel') }).focus();
    await expect(toasts(a)).toHaveCount(0, { timeout: 8000 });

    // ---- it outlives the dialog it was in
    await dialog.getByRole('button', { name: L('en', 'btn.cancel') }).click();
    await expect(dialog).toBeHidden();
    await availableTiles(a).first().click();
    await expect(dialog).toBeVisible();
    socket.error('stale');
    await expect(dialog.locator('[data-toasts] [role="alert"]')).toBeVisible();
    await a.page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(toasts(a)).toBeVisible();
    await toasts(a).getByRole('button').click();
    await expect(toasts(a)).toHaveCount(0);

    // ---- the connection drops: a bar says so, above the turn bar; what is done meanwhile is sent after
    const banner = (p: Person) => p.page.getByTestId('reconnect-banner');
    await expect(banner(a)).toBeHidden();
    await socketB.cut();
    await expect(banner(b)).toHaveText(L('ja', 'room.conn.banner'));
    await b.page.evaluate(() => window.scrollTo(0, 400));
    const bar = (await banner(b).boundingBox())!;
    const top = (await b.page.getByTestId('top-bar').boundingBox())!;
    expect(bar.y).toBeCloseTo(0, 0);
    expect(top.y).toBeGreaterThanOrEqual(bar.y + bar.height - 0.5);
    await expectNoHorizontalOverflow(b.page, 'banner on a phone');
    await shot(b.page, 'banner-phone');
    await socketB.restore();
    await expect(banner(b)).toBeHidden();

    await socket.cut();
    await expect(banner(a)).toHaveText(L('en', 'room.conn.banner'));
    await expect(banner(a)).toHaveAttribute('aria-live', 'polite');
    const rev = await revision(a);
    await availableTiles(a).first().click();
    await confirmSelect(a).click();
    await expect(confirmSelect(a)).toBeDisabled();
    await shot(a.page, 'banner-desktop');
    await socket.restore();
    await expect(banner(a)).toBeHidden();
    await applied(a, rev);
    await expect(dialog).toBeHidden();

    // ---- who picked a set can be read with a tap
    const pickedBy = a.page.getByRole('button', { name: Lre('en', 'room.set.pickedBy') }).first();
    for (let i = 0; i < 30; i++) {
      await sync(people);
      if (await pickedBy.count()) break;
      await step(people);
    }
    await sync(people);
    const name = (await pickedBy.getAttribute('aria-label'))!;
    if (await prompt(a).count()) await a.page.keyboard.press('Escape');
    await pickedBy.click();
    await expect(a.page.getByTestId('hint')).toHaveText(name);
    await expect(a.page.getByTestId('hint')).toBeInViewport({ ratio: 1 });
    await shot(a.page, 'hint-picked-by');
    await pickedBy.click();
    await expect(a.page.getByTestId('hint')).toHaveCount(0);
    for (const p of people) await expectNoRawKeys(p.page);
  } finally {
    await closeAll(people);
  }
});

test('staff: arrows choose whom to act for and the focus stays there', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E a11y staff', mode: 'staffed', startMode: 'auto' });
  const people: Person[] = [];
  try {
    const staff = await joinAs(browser, room.links.manage, 'Stella');
    const a = await joinAs(browser, room.links.team1!, 'Aki');
    const b = await joinAs(browser, room.links.team2!, 'Ben');
    people.push(staff, a, b);
    await claimCaptain(a);
    await claimCaptain(b);
    await setReady(a);
    await setReady(b);
    await expectStatus(people, 'drafting');
    const group = staff.page.getByRole('radiogroup', { name: L('en', 'room.staff.actFor') });
    const options = group.getByRole('radio');
    await options.first().focus();
    await staff.page.keyboard.press('ArrowRight');
    await expect(options.nth(1)).toBeChecked();
    await expect(prompt(staff)).toBeVisible();
    await expect(options.nth(1)).toBeFocused();
    await staff.page.keyboard.press('ArrowRight');
    await expect(options.nth(2)).toBeFocused();
    await staff.page.keyboard.press('ArrowRight');
    await expect(options.first()).toBeChecked();
    // Chosen with a click, the prompt takes the focus.
    await options.nth(1).click();
    await expect(prompt(staff).getByRole('radio').first()).toBeFocused();
  } finally {
    await closeAll(people);
  }
});
