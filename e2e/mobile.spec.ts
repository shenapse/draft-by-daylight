// Phone viewport (the `mobile` project): a captain can request, select and confirm, and staff
// controls are reachable through the drawer.
import { devices, expect, test } from '@playwright/test';
import { GUIDE_COMMON } from '../apps/web/src/guide/common';
import {
  availableTiles,
  claimCaptain,
  closeAll,
  confirmSelect,
  createRoom,
  expectNoHorizontalOverflow,
  expectNoRawKeys,
  expectStatus,
  joinAs,
  newPerson,
  L,
  remaining,
  revision,
  selectConfirmDialog,
  selectPrompt,
  setReady,
  step,
  submitRight,
  sync,
  turnOf,
  chooseTeam,
  type Person,
} from './helpers';

const phone = devices['Pixel 7'];

test('phone: captain selects and confirms; staff controls reachable', async ({ browser, request }) => {
  test.setTimeout(120_000);
  const room = await createRoom(request, { title: 'E2E mobile', mode: 'staffed', startMode: 'auto' });
  const people: Person[] = [];
  try {
    const opts = { context: { ...phone } };
    const staff = await joinAs(browser, room.links.manage, 'Stella', opts);
    const a = await joinAs(browser, room.links.team1!, 'Aki', opts);
    const b = await joinAs(browser, room.links.team2!, 'ベン', { ...opts, lang: 'ja' });
    people.push(staff, a, b);
    expect(a.page.viewportSize()!.width).toBeLessThan(500);
    await claimCaptain(a);
    await claimCaptain(b);
    await setReady(a);
    await setReady(b);
    const all = [staff, a, b];
    await expectStatus(all, 'drafting');
    for (const p of all) {
      await expectNoHorizontalOverflow(p.page, p.name);
      await expectNoRawKeys(p.page);
    }

    // ---- rights through the bottom action bar
    await submitRight(a, 0);
    await submitRight(b, 1);
    await sync(all);
    // Alpha holds "choose who bans first" and picks itself.
    await chooseTeam(a, 0);
    await sync(all);
    await expect.poll(() => turnOf(a)).toBe('select');

    // ---- select a killer by tapping, then confirm from the confirmation dialog
    const rev = await revision(a);
    const tile = availableTiles(a).first();
    await expect(confirmSelect(a)).toHaveCount(0);
    await tile.tap();
    await expect(selectConfirmDialog(a)).toBeVisible();
    await expect(confirmSelect(a)).toBeInViewport();
    await expect(confirmSelect(a)).toBeEnabled();
    await confirmSelect(a).tap();
    await expect(confirmSelect(a)).toHaveCount(0);
    await expect.poll(() => revision(a)).toBeGreaterThan(rev);
    for (const p of all) await expect(remaining(p, 14)).toBeVisible();
    await expectNoHorizontalOverflow(a.page, 'after ban');

    // ---- footer with undo sits below the sets row in normal flow (never fixed over content)
    const footer = a.page.getByTestId('draft-footer');
    await expect(footer).toBeVisible();
    expect(await footer.evaluate((el) => getComputedStyle(el).position)).not.toBe('fixed');
    const setsBox = await a.page.getByRole('region', { name: L('en', 'room.sets') }).boundingBox();
    const footerBox = await footer.boundingBox();
    expect(setsBox).not.toBeNull();
    expect(footerBox).not.toBeNull();
    expect(footerBox!.y).toBeGreaterThanOrEqual(setsBox!.y + setsBox!.height - 1);

    // ---- staff controls in the drawer: pause / resume, act for a team, participants
    const sp = staff.page;
    const openDrawer = sp.getByRole('button', { name: `⚙ ${L('en', 'room.staff.open')}` });
    await expect(openDrawer).toBeInViewport();
    await openDrawer.tap();
    const drawer = sp.getByRole('dialog', { name: L('en', 'room.staff.title') });
    await expect(drawer).toBeVisible();
    await drawer.getByRole('button', { name: `⏸ ${L('en', 'room.staff.pause')}` }).tap();
    await expect(b.page.getByText(L('ja', 'room.pausedByStaff'))).toBeVisible();
    await expect(selectPrompt(b)).toHaveCount(0);
    await drawer.getByRole('button', { name: `▶ ${L('en', 'room.staff.resume')}` }).tap();
    await expect(b.page.getByText(L('ja', 'room.pausedByStaff'))).toHaveCount(0);
    await expect(selectPrompt(b)).toBeVisible();

    // Act for Bravo from the drawer, then ban on its behalf.
    await drawer.getByRole('radiogroup', { name: L('en', 'room.staff.actFor') }).getByRole('radio', { name: 'Bravo' }).tap();
    await drawer.getByRole('button', { name: L('en', 'btn.close') }).tap();
    await expect(drawer).toHaveCount(0);
    await sync(all);
    await expect.poll(() => turnOf(staff)).toBe('select');
    await expect(sp.getByRole('status').filter({ hasText: L('en', 'room.actingFor', { team: 'Bravo' }) })).toBeVisible();
    const srev = await revision(staff);
    await availableTiles(staff).first().tap();
    await expect(confirmSelect(staff)).toBeInViewport();
    await confirmSelect(staff).tap();
    await expect.poll(() => revision(staff)).toBeGreaterThan(srev);
    for (const p of all) await expect(remaining(p, 13)).toBeVisible();

    // Participants dialog from the drawer.
    await openDrawer.tap();
    await drawer.getByRole('button', { name: L('en', 'room.staff.participants'), exact: true }).tap();
    const peopleDlg = sp.getByRole('dialog', { name: L('en', 'room.staff.participants') });
    await expect(peopleDlg.getByText('Aki', { exact: true })).toBeInViewport();
    await peopleDlg.getByRole('button', { name: L('en', 'btn.close') }).tap();
    await expect(peopleDlg).toHaveCount(0);
    await expect(drawer.getByRole('button', { name: `⟲ ${L('en', 'room.staff.restart')}` })).toBeVisible();
    await drawer.getByRole('button', { name: L('en', 'btn.close') }).tap();

    // The captains carry on.
    await drawer.waitFor({ state: 'detached' });
    await step([a, b]);
    for (const p of all) await expect(remaining(p, 12)).toBeVisible();
  } finally {
    await closeAll(people);
  }
});

test('phone: the long guides fit, and their contents unfold and lead on', async ({ browser }) => {
  const people: Person[] = [];
  try {
    const p = await newPerson(browser, 'organizer', { lang: 'ja', context: phone });
    people.push(p);
    const { page } = p;
    const { titles } = GUIDE_COMMON.ja;
    for (const [guide, part, chapter] of [['room', 'live-fix', 'live'], ['organizer', 'run-live', 'run']] as const) {
      await page.goto('/guide');
      await page.getByTestId(`guide-switch-${guide}`).tap();
      const toc = page.getByTestId('toc-mobile');
      const link = toc.getByRole('link', { name: titles[part], exact: true });
      await expect(link).toBeHidden();
      await toc.locator('summary').tap();
      await link.tap();
      await expect(link).toBeHidden();
      const heading = page.locator(`#${part}-h`);
      await expect(heading).toBeInViewport();
      // The bar stays at the top without covering the heading.
      const bar = (await toc.boundingBox())!;
      expect(bar.y).toBe(0);
      expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(bar.height);
      await expect(toc).toContainText(titles[chapter]);

      await page.evaluate(() => document.querySelectorAll('article details').forEach((d) => ((d as HTMLDetailsElement).open = true)));
      await expectNoHorizontalOverflow(page, `${guide} guide`);
      await expectNoRawKeys(page);

      // The search is behind the same bar, which closes on the way to what was found.
      await toc.locator('summary').tap();
      await toc.getByRole('searchbox').fill(titles[part]);
      await expectNoHorizontalOverflow(page, `${guide} guide, search`);
      const found = toc.getByTestId('guide-results').getByRole('link').first();
      await expect(found).toContainText(titles[part]);
      await found.tap();
      await expect(found).toBeHidden();
      await expect(heading).toBeInViewport();
      await expect(toc.getByRole('searchbox')).toBeHidden();
      expect((await heading.boundingBox())!.y).toBeGreaterThanOrEqual(bar.height);

      await page.goto(`/guide/${guide}`);
      await expect(page.getByTestId('chapter-index')).toBeVisible();
      await expectNoHorizontalOverflow(page, `${guide} guide, overview`);
    }
  } finally {
    await closeAll(people);
  }
});
