// The organizer guide (/guide/organizer): the examples that can be adjusted, taking one to the
// template editor without touching anything else, and the links into it from the other pages.
import { expect, test, type Page } from '@playwright/test';
import { ORGANIZER_CONTENT } from '../apps/web/src/guide/content';
import { closeAll, createRoom, esc, expectNoHorizontalOverflow, expectNoRawKeys, joinAs, L, newPerson, openAdvanced, type Lang, type Person } from './helpers';

const en = ORGANIZER_CONTENT.en;
const GUIDE = '/guide/organizer';
const builder = (page: Page) => page.getByTestId('team-builder');
const killers = (page: Page) => builder(page).getByLabel(en.builder.pool, { exact: true });
const bans = (page: Page) => builder(page).getByLabel(en.builder.bans, { exact: true });
const sets = (page: Page) => builder(page).getByLabel(en.builder.sets, { exact: true });
const figure = (page: Page, id: 'actions' | 'time' | 'extra') => page.getByTestId(`builder-${id}`);

/** The heading of the place a link leads to is on screen, near the top. */
async function expectAt(page: Page, id: string): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`#${id}$`));
  await expect.poll(() => page.evaluate((i) => Math.abs(document.getElementById(i)?.getBoundingClientRect().top ?? 9999), id)).toBeLessThan(120);
  await expect(page.locator(`[id="${id}-h"]`)).toBeInViewport();
}

for (const lang of ['en', 'ja'] as Lang[])
  test(`every part reads well (${lang})`, async ({ browser }) => {
    const people: Person[] = [];
    try {
      const p = await newPerson(browser, 'organizer', { lang });
      people.push(p);
      const { page } = p;
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));

      await page.goto('/guide');
      await page.getByTestId('guide-switch-organizer').click();
      await expect(page).toHaveURL(new RegExp(`${GUIDE}$`));
      await expect(page.getByRole('heading', { level: 1, name: ORGANIZER_CONTENT[lang].title })).toBeVisible();
      await expect(page.getByTestId('guide-switch-organizer')).toHaveAttribute('aria-current', 'page');

      // Everything folded counts too: no key, mark or placeholder is left in the text.
      await page.evaluate(() => document.querySelectorAll('article details').forEach((d) => ((d as HTMLDetailsElement).open = true)));
      await expectNoRawKeys(page);
      expect(await page.locator('article').innerText()).not.toMatch(/\*\*|\{\{|\}\}|\{\w+\}|undefined/);
      await expectNoHorizontalOverflow(page);
      // Each place other pages link to exists once.
      const missing = await page.evaluate(
        (ids) => ids.filter((id) => document.querySelectorAll(`[id="${id}"]`).length !== 1),
        [...Object.keys(ORGANIZER_CONTENT.en.chapters), ...Object.keys(ORGANIZER_CONTENT.en.parts)],
      );
      expect(missing).toEqual([]);
      expect(errors).toEqual([]);

      await page.getByTestId('guide-switch-player').click();
      await expect(page).toHaveURL(/\/guide$/);
    } finally {
      await closeAll(people);
    }
  });

test('contents and links lead to their place', async ({ page }) => {
  await page.goto(`${GUIDE}#run-fix`);
  await expectAt(page, 'run-fix');
  const toc = page.getByTestId('toc-desktop');
  await expect(toc.getByRole('link', { name: en.chapters.run.title })).toHaveAttribute('aria-current', 'true');
  await toc.getByRole('link', { name: en.chapters.design.title }).click();
  await expectAt(page, 'design');
  // It stays in view, and follows the reader.
  await expect(toc.getByRole('link', { name: en.parts['design-order'] })).toBeInViewport();

  // The folded chapter opens for a link to it.
  await expect(page.locator('#sides details')).not.toHaveAttribute('open');
  await toc.getByRole('link', { name: en.chapters.sides.title }).click();
  await expect(page.locator('#sides details')).toHaveAttribute('open');

  // From a question to the chapter that explains it.
  const faq = page.getByTestId('organizer-faq-item').filter({ hasText: en.faq[0]!.q });
  await faq.locator('summary').click();
  await faq.getByRole('link').click();
  await expectAt(page, 'check-errors');
});

test('adjusting Team vs Team: steps, time and problems follow', async ({ page }) => {
  await page.goto(`${GUIDE}#example-team`);
  await expect(killers(page)).toHaveValue('25');
  await expect(bans(page)).toHaveValue('5');
  await expect(sets(page)).toHaveValue('3');
  await expect(figure(page, 'actions')).toHaveText(en.builder.actionsValue(24));
  await expect(figure(page, 'time')).toHaveText(en.builder.timeValue(8, 0));
  await expect(figure(page, 'extra')).toHaveText(en.builder.extraValue(12));
  await expect(builder(page).getByTestId('flow-bans').getByRole('listitem')).toHaveCount(10);
  await expect(page.getByTestId('builder-pool-diff')).toHaveText(en.builder.same);

  await killers(page).fill('15');
  await expect(figure(page, 'actions')).toHaveText(en.builder.actionsValue(14));
  await expect(figure(page, 'time')).toHaveText(en.builder.timeValue(4, 40));
  await expect(figure(page, 'extra')).toHaveText(en.builder.extraValue(2));
  await expect(page.getByTestId('builder-pool').getByRole('listitem')).toHaveCount(15);
  await expect(page.getByTestId('builder-pool-diff')).toContainText(en.builder.removed);

  // Too few killers for the bans: an error, and nothing to save.
  await bans(page).fill('7');
  await expect(page.getByTestId('builder-errors')).toBeVisible();
  await expect(figure(page, 'extra')).toHaveText(en.builder.extraValue(-2));
  await expect(page.getByTestId('builder-save')).toBeDisabled();
  await builder(page).getByRole('button', { name: en.builder.less(en.builder.bans) }).click();
  await expect(bans(page)).toHaveValue('6');
  await expect(page.getByTestId('builder-errors')).toHaveCount(0);

  await sets(page).selectOption('5');
  await expect(page.getByTestId('builder-save')).toBeDisabled();
  await page.getByTestId('builder-reset').click();
  await expect(killers(page)).toHaveValue('25');
  await expect(bans(page)).toHaveValue('5');
  await expect(sets(page)).toHaveValue('3');
  await expect(figure(page, 'actions')).toHaveText(en.builder.actionsValue(24));

  // A recommended setup goes to the example.
  const preset = en.design.presets[4]!;
  await page.getByRole('button', { name: `${en.design.tryIt}: ${preset.use}` }).click();
  await expectAt(page, 'example-team');
  await expect(sets(page)).toHaveValue(String(preset.sets));
  await expect(killers(page)).toHaveValue(String(preset.pool));
});

test('an example becomes a new template; other work stays as it was', async ({ page }) => {
  test.setTimeout(90_000);
  const title = page.getByLabel(L('en', 'editor.template.titleText'));
  const save = page.getByRole('button', { name: L('en', 'home.tpl.save'), exact: true });
  const keep = async (name?: string) => {
    await save.click();
    const dlg = page.getByRole('dialog');
    if (name) await dlg.getByLabel(L('en', 'editor.template.name')).fill(name);
    await dlg.getByRole('button', { name: L('en', 'editor.save'), exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
  };
  const templates = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => /templ/i.test(k))));

  // A saved copy of Team vs Team, and unsaved work on another copy and on a blank template.
  await page.goto('/template/new?from=builtin-team');
  await title.fill('Saved cup');
  await keep('Saved cup');
  const before = await templates();
  expect(before).toContain('Saved cup');
  for (const [url, text] of [['/template/new?from=builtin-team', 'Unsaved copy'], ['/template/new', 'Unsaved blank']] as const) {
    await page.goto(url);
    await title.fill(text);
    await expect.poll(() => page.evaluate((x) => Object.values(sessionStorage).some((v) => v.includes(x)), text)).toBe(true);
  }

  // Adjust the example, choosing one killer by hand, and open it in the editor.
  await page.goto(`${GUIDE}#example-team`);
  await killers(page).fill('15');
  await builder(page).getByText(en.builder.swap, { exact: true }).click();
  const off = builder(page).locator('button[aria-pressed="false"]').first();
  const added = (await off.locator('span').last().innerText()).trim();
  await off.click();
  await expect(killers(page)).toHaveValue('16');
  await builder(page).getByRole('button', { name: en.builder.less(en.builder.bans) }).click();
  await page.getByTestId('builder-save').click();

  await expect(page).toHaveURL(/\/template\/new\?guide=/);
  await expect(page.getByText(L('en', 'home.tpl.guideIntro'))).toBeVisible();
  await expect(save).toBeVisible();
  expect(await templates()).toBe(before);
  await openAdvanced(page);
  await expect(page.getByText(L('en', 'editor.pool.count', { n: 16, total: 45 }), { exact: true })).toBeVisible();

  // Going back finds the example as it was left.
  await page.goBack();
  await expect(killers(page)).toHaveValue('16');
  await expect(bans(page)).toHaveValue('4');
  await expect(page.getByTestId('builder-pool')).toContainText(added);
  await page.goForward();
  await keep();
  const name = en.builder.templateName(3, 16, 4);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await expect(page.getByText('Saved cup', { exact: true })).toBeVisible();

  const saved = await templates();
  const list = (raw: string) => (JSON.parse(raw) as [string, string][]).flatMap(([, v]) => JSON.parse(v) as { name: string; template: { ruleset: { pool: string[] } } }[]);
  expect(list(saved).find((x) => x.name === name)!.template.ruleset.pool).toHaveLength(16);
  expect(list(saved).find((x) => x.name === 'Saved cup')).toEqual(list(before).find((x) => x.name === 'Saved cup'));

  for (const [url, text] of [['/template/new?from=builtin-team', 'Unsaved copy'], ['/template/new', 'Unsaved blank']] as const) {
    await page.goto(url);
    await expect(title).toHaveValue(text);
  }
});

test('every rule example opens in the editor without errors', async ({ page }) => {
  test.setTimeout(120_000);
  for (const [id, x] of Object.entries(en.recipes.examples)) {
    await page.goto(`${GUIDE}#recipes`);
    const recipe = page.getByTestId(`recipe-${id}`);
    await recipe.locator('summary').click();
    await recipe.getByRole('button', { name: en.recipes.open }).click();
    await expect(page).toHaveURL(/\/template\/new\?guide=/);
    await expect(page.getByRole('button', { name: L('en', 'home.tpl.save'), exact: true }), id).toBeEnabled();
    await openAdvanced(page);
    await expectNoRawKeys(page);
    await page.getByRole('button', { name: L('en', 'home.tpl.save'), exact: true }).click();
    await expect(page.getByRole('dialog').getByLabel(L('en', 'editor.template.name')), id).toHaveValue(x.want);
  }
  // The address alone holds no example.
  await page.goto('/template/new?guide=elsewhere');
  await expect(page.getByText(L('en', 'home.tpl.guideMissing'))).toBeVisible();
});

test('links to the guide keep unsaved edits and the room', async ({ browser, request }) => {
  const people: Person[] = [];
  try {
    const p = await newPerson(browser, 'organizer');
    people.push(p);
    const { page } = p;
    const follow = async (from: Page, anchor: string) => {
      const [guide] = await Promise.all([from.context().waitForEvent('page'), from.getByTestId(`guide-link-${anchor}`).filter({ visible: true }).first().click()]);
      await expectAt(guide, anchor);
      await guide.close();
    };

    await page.goto('/');
    await page.getByRole('link', { name: L('en', 'home.organizer.run') }).click();
    await expectAt(page, 'run');

    await page.goto('/new');
    const title = page.getByLabel(L('en', 'editor.room.roomTitle'));
    await title.fill('Half-made room');
    await openAdvanced(page);
    for (const anchor of ['run-setup', 'design-pool', 'recipes', 'design-timer', 'sides', 'check-preview']) await follow(page, anchor);
    await expect(title).toHaveValue('Half-made room');
    await expectNoRawKeys(page);

    await page.goto('/template/new?from=builtin-team');
    await follow(page, 'example');

    const room = await createRoom(request, { title: 'E2E guide links', mode: 'staffed', startMode: 'staff' });
    const staff = await joinAs(browser, room.links.manage, 'Stella Staff');
    people.push(staff);
    await follow(staff.page, 'run-start');
    await staff.page.getByRole('button', { name: new RegExp(esc(L('en', 'room.lobby.forceStart'))) }).click();
    await staff.page.getByRole('dialog').getByRole('button', { name: new RegExp(esc(L('en', 'room.lobby.forceStart'))) }).click();
    await expect(staff.page.getByTestId('room-screen')).toHaveAttribute('data-status', 'drafting');
    await follow(staff.page, 'run-live');
    await expect(staff.page.getByTestId('room-screen')).toHaveAttribute('data-status', 'drafting');
  } finally {
    await closeAll(people);
  }
});
