// The two long guides, creating a room (/guide/room) and running an event (/guide/organizer): their
// contents and cross links, taking an example to the template editor without touching anything else,
// and the links into them from the other pages.
import { expect, test, type Page } from '@playwright/test';
import { BUILT_IN_TEMPLATES, EVENT_EXAMPLES, type RoomTemplate } from '../packages/core/src';
import { ORGANIZER_CHAPTERS, ROOM_CHAPTERS, guidePath, type GuideAnchor } from '../apps/web/src/guide/anchors';
import { GUIDE_COMMON } from '../apps/web/src/guide/common';
import { ORGANIZER_CONTENT } from '../apps/web/src/guide/organizerContent';
import { ROOM_CONTENT } from '../apps/web/src/guide/roomContent';
import { closeAll, createRoom, esc, expectNoHorizontalOverflow, expectNoRawKeys, joinAs, L, newPerson, openAdvanced, type Lang, type Person } from './helpers';

const common = GUIDE_COMMON.en;
const titles = common.titles;
const event = ORGANIZER_CONTENT.en;
const text = ROOM_CONTENT.en.builder;
const builder = (page: Page) => page.getByTestId('team-builder');
const killers = (page: Page) => builder(page).getByLabel(text.pool, { exact: true });
const bans = (page: Page) => builder(page).getByLabel(text.bans, { exact: true });
const sets = (page: Page) => builder(page).getByLabel(text.sets, { exact: true });
const figure = (page: Page, id: 'actions' | 'time' | 'extra') => page.getByTestId(`builder-${id}`);
const saveTemplate = (page: Page) => page.getByRole('button', { name: L('en', 'home.tpl.save'), exact: true });

/** The heading of the place a link leads to is on screen, near the top. */
async function expectAt(page: Page, id: GuideAnchor): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`${esc(guidePath(id))}$`));
  await expect.poll(() => page.evaluate((i) => Math.abs(document.getElementById(i)?.getBoundingClientRect().top ?? 9999), id)).toBeLessThan(120);
  await expect(page.locator(`[id="${id}-h"]`)).toBeInViewport();
}

/** Templates saved in this browser. */
const saved = (page: Page): Promise<{ name: string; template: RoomTemplate }[]> =>
  page.evaluate(() => Object.entries(localStorage).flatMap(([k, v]) => (/templ/i.test(k) ? JSON.parse(v) : [])));

/** Saves what is in the template editor, in this browser. */
async function keep(page: Page, name?: string): Promise<void> {
  await saveTemplate(page).click();
  const dlg = page.getByRole('dialog');
  if (name) await dlg.getByLabel(L('en', 'editor.template.name')).fill(name);
  await dlg.getByRole('button', { name: L('en', 'editor.save'), exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
}

for (const lang of ['en', 'ja'] as Lang[])
  test(`every part of both guides reads well (${lang})`, async ({ browser }) => {
    const people: Person[] = [];
    try {
      const p = await newPerson(browser, 'organizer', { lang });
      people.push(p);
      const { page } = p;
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));

      await page.goto('/guide');
      const ids: Record<'room' | 'organizer', string[]> = {
        room: ROOM_CHAPTERS.flatMap((c) => [c.id, ...c.parts]),
        organizer: ORGANIZER_CHAPTERS.flatMap((c) => [c.id, ...c.parts]),
      };
      for (const guide of ['room', 'organizer'] as const) {
        await page.getByTestId(`guide-switch-${guide}`).click();
        await expect(page).toHaveURL(new RegExp(`/guide/${guide}$`));
        await expect(page.getByTestId(`guide-switch-${guide}`)).toHaveAttribute('aria-current', 'page');

        // Everything folded counts too: no key, mark or placeholder is left in the text.
        await page.evaluate(() => document.querySelectorAll('article details').forEach((d) => ((d as HTMLDetailsElement).open = true)));
        await expectNoRawKeys(page);
        expect(await page.locator('article').innerText()).not.toMatch(/\*\*|\{\{|\}\}|\[\[|\]\]|\{\w+\}|undefined/);
        await expectNoHorizontalOverflow(page);
        // Each place other pages link to exists once.
        expect(await page.evaluate((xs) => xs.filter((id) => document.querySelectorAll(`[id="${id}"]`).length !== 1), ids[guide])).toEqual([]);
        // Every link between places has a name and leads to one that exists.
        const links = await page.locator('article a[href*="#"]').evaluateAll((xs) => xs.map((a) => [a.getAttribute('href')!, a.textContent!.trim()] as const));
        expect(links.length).toBeGreaterThan(30);
        const known = new Set([...ids.room.map((i) => `/guide/room#${i}`), ...ids.organizer.map((i) => `/guide/organizer#${i}`)]);
        expect(links.filter(([href, name]) => !name || !known.has(href))).toEqual([]);
      }
      expect(errors).toEqual([]);

      // The end of a guide leads on to the others.
      await page.getByTestId('guide-next').getByRole('link').first().click();
      await expect(page).toHaveURL(/\/guide$/);
      await expect(page.getByTestId('guide-next').getByRole('link')).toHaveCount(2);
      await expectNoRawKeys(page);
    } finally {
      await closeAll(people);
    }
  });

test('contents and links lead to their place, also into the other guide', async ({ page }) => {
  await page.goto('/guide/room#join-start');
  await expectAt(page, 'join-start');
  const toc = page.getByTestId('toc-desktop');
  await expect(toc.getByRole('link', { name: titles.join })).toHaveAttribute('aria-current', 'true');
  await toc.getByRole('link', { name: titles.custom }).click();
  await expectAt(page, 'custom');
  // It stays in view, and follows the reader.
  await expect(toc.getByRole('link', { name: titles['custom-rights'] })).toBeInViewport();

  await page.locator('#custom-first').getByRole('link', { name: titles['design-first'] }).click();
  await expectAt(page, 'design-first');
  await page.goBack();
  await expect(page).toHaveURL(/\/guide\/room#custom$/);

  // From what is wrong to the explanation.
  await page.goto('/guide/organizer#trouble');
  const item = page.getByTestId('trouble-item').filter({ hasText: event.trouble.list[0]!.q });
  await item.locator('summary').click();
  await expect(item.getByText(event.trouble.tool, { exact: true })).toBeVisible();
  await expect(item.getByText(event.trouble.event, { exact: true })).toBeVisible();
  await item.getByRole('link').click();
  await expectAt(page, 'live-fix');
});

test('old addresses of the organizer guide still lead to their subject', async ({ page }) => {
  for (const [old, now] of [
    ['example-team', 'simple-try'],
    ['recipes-parts', 'custom'],
    ['check', 'check'],
    ['check-errors', 'check-errors'],
    ['check-save', 'save'],
    ['sides', 'sides'],
    ['run-fix', 'trouble'],
    ['faq', 'trouble'],
    ['example-1v1', 'example-1v1'],
    ['design-pool', 'design-pool'],
    ['run-staff', 'run-staff'],
  ] as const) {
    // A new page each time: only the part after # would not load it again.
    await page.goto('about:blank');
    await page.goto(`/guide/organizer#${old}`);
    await expectAt(page, now);
  }
});

test('adjusting the numbers: steps, time and problems follow', async ({ page }) => {
  await page.goto(guidePath('simple-try'));
  await expect(killers(page)).toHaveValue('25');
  await expect(bans(page)).toHaveValue('5');
  await expect(sets(page)).toHaveValue('3');
  await expect(figure(page, 'actions')).toHaveText(common.actions(24));
  await expect(figure(page, 'time')).toHaveText(common.minutes(8, 0));
  await expect(figure(page, 'extra')).toHaveText(text.extraValue(12));
  await expect(builder(page).getByTestId('flow-bans').getByRole('listitem')).toHaveCount(10);
  await expect(page.getByTestId('builder-pool-diff')).toHaveText(text.same);

  await killers(page).fill('15');
  await expect(figure(page, 'actions')).toHaveText(common.actions(14));
  await expect(figure(page, 'time')).toHaveText(common.minutes(4, 40));
  await expect(figure(page, 'extra')).toHaveText(text.extraValue(2));
  await expect(page.getByTestId('builder-pool').getByRole('listitem')).toHaveCount(15);
  await expect(page.getByTestId('builder-pool-diff')).toContainText(text.removed);

  // Too few killers for the bans: an error, and nothing to save.
  await bans(page).fill('7');
  await expect(page.getByTestId('builder-errors')).toBeVisible();
  await expect(figure(page, 'extra')).toHaveText(text.extraValue(-2));
  await expect(page.getByTestId('builder-save')).toBeDisabled();
  await builder(page).getByRole('button', { name: text.less(text.bans) }).click();
  await expect(bans(page)).toHaveValue('6');
  await expect(page.getByTestId('builder-errors')).toHaveCount(0);

  await sets(page).selectOption('5');
  await expect(page.getByTestId('builder-save')).toBeDisabled();
  await page.getByTestId('builder-reset').click();
  await expect(killers(page)).toHaveValue('25');
  await expect(bans(page)).toHaveValue('5');
  await expect(sets(page)).toHaveValue('3');

  // Recommended numbers of the event guide come here, the 1v1 with the room settings of a 1v1.
  for (const n of [4, 1]) {
    const preset = event.design.presets[n]!;
    await page.goto(guidePath('design-presets'));
    await page.getByRole('button', { name: `${event.design.tryIt}: ${preset.use}` }).click();
    await expectAt(page, 'simple-try');
    await expect(sets(page)).toHaveValue(String(preset.sets));
    await expect(killers(page)).toHaveValue(String(preset.pool));
    await expect(builder(page).getByRole('radio', { name: preset.kind === 'duel' ? text.duel : text.team })).toBeChecked();
  }
  await page.getByTestId('builder-save').click();
  await keep(page);
  const [duel] = await saved(page);
  expect(duel!.name).toBe(text.templateName('duel', 3, 11, 3));
  expect(duel!.template.config).toMatchObject({ sideNames: 'player', maxTeamMembers: 1, joinMode: 'open' });
});

test('an example becomes a new template; other work stays as it was', async ({ page }) => {
  test.setTimeout(90_000);
  const title = page.getByLabel(L('en', 'editor.template.titleText'));

  // A saved copy of Team vs Team, and unsaved work on another copy and on a blank template.
  await page.goto('/template/new?from=builtin-team');
  await title.fill('Saved cup');
  await keep(page, 'Saved cup');
  const before = await saved(page);
  expect(before.map((x) => x.name)).toEqual(['Saved cup']);
  const unsaved = [
    ['/template/new?from=builtin-team', 'Unsaved copy'],
    ['/template/new', 'Unsaved blank'],
  ] as const;
  for (const [url, value] of unsaved) {
    await page.goto(url);
    await title.fill(value);
    await expect.poll(() => page.evaluate((x) => Object.values(sessionStorage).some((v) => v.includes(x)), value)).toBe(true);
  }

  // Adjust the example, choosing one killer by hand, and open it in the editor.
  await page.goto(guidePath('simple-try'));
  await killers(page).fill('15');
  await builder(page).getByText(text.swap, { exact: true }).click();
  const off = builder(page).locator('button[aria-pressed="false"]').first();
  const added = (await off.locator('span').last().innerText()).trim();
  await off.click();
  await expect(killers(page)).toHaveValue('16');
  await builder(page).getByRole('button', { name: text.less(text.bans) }).click();
  await page.getByTestId('builder-save').click();

  await expect(page).toHaveURL(/\/template\/new\?guide=/);
  await expect(page.getByText(L('en', 'home.tpl.guideIntro'))).toBeVisible();
  await expect(saveTemplate(page)).toBeVisible();
  expect(await saved(page)).toEqual(before);
  await openAdvanced(page);
  await expect(page.getByText(L('en', 'editor.pool.count', { n: 16, total: 45 }), { exact: true })).toBeVisible();

  // Going back finds the example as it was left.
  await page.goBack();
  await expect(killers(page)).toHaveValue('16');
  await expect(bans(page)).toHaveValue('4');
  await expect(page.getByTestId('builder-pool')).toContainText(added);
  await page.goForward();
  await keep(page);
  const name = text.templateName('team', 3, 16, 4);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await expect(page.getByText('Saved cup', { exact: true })).toBeVisible();

  const after = await saved(page);
  expect(after.find((x) => x.name === name)!.template.ruleset.pool).toHaveLength(16);
  expect(after.find((x) => x.name === 'Saved cup')).toEqual(before[0]);

  for (const [url, value] of unsaved) {
    await page.goto(url);
    await expect(title).toHaveValue(value);
  }
});

test('every finished setup reaches the editor whole: room settings, rules and timer', async ({ page }) => {
  test.setTimeout(120_000);
  for (const x of event.examples.list) {
    const e = EVENT_EXAMPLES.find((y) => y.id === x.id)!;
    await page.goto(guidePath('example'));
    await page.getByTestId('example-chooser').getByRole('link', { name: titles[x.part] }).click();
    await expectAt(page, x.part);
    const room = page.getByTestId(`event-room-${x.id}`);
    await expect(room).toContainText(L('en', e.config.mode === 'staffed' ? 'editor.room.staffed' : 'editor.room.selfService'));
    await expect(room).toContainText(L('en', e.config.startMode === 'staff' ? 'editor.room.startStaff' : 'editor.room.startAuto'));

    await page.getByTestId(`event-open-${x.id}`).click();
    await expect(page).toHaveURL(/\/template\/new\?guide=/);
    await expect(saveTemplate(page), x.id).toBeEnabled();
    await openAdvanced(page);
    await expectNoRawKeys(page);
    await keep(page);
    const t = (await saved(page)).find((y) => y.name === x.template)!.template;
    expect(t.config, x.id).toEqual(e.config);
    expect(t.ruleset, x.id).toEqual({ ...e.ruleset, name: x.template });
    expect(t.title).toEqual({ text: x.template, appendDate: true });
  }
});

test('a best of 1 from the guides keeps its initial bans in the editor, also when it becomes a best of 3', async ({ page }) => {
  const initialBans = page.getByLabel(L('en', 'editor.simple.bans'), { exact: true });
  const setCount = page.getByLabel(L('en', 'editor.simple.sets'), { exact: true });
  const quick = event.design.presets.find((p) => p.sets === 1)!;
  const ways: [string, () => Promise<void>][] = [
    ['finished setup', async () => {
      await page.goto(guidePath('example-quick'));
      await page.getByTestId('event-open-quickDuel').click();
    }],
    ['simulator', async () => {
      await page.goto(guidePath('design-presets'));
      await page.getByRole('button', { name: `${event.design.tryIt}: ${quick.use}` }).click();
      await expect(bans(page)).toHaveValue('3');
      await page.getByTestId('builder-save').click();
    }],
  ];
  for (const [way, open] of ways) {
    await open();
    await expect(page).toHaveURL(/\/template\/new\?guide=/);
    await openAdvanced(page);
    await expect(initialBans, way).toHaveValue('3');
    await expect(setCount, way).toHaveValue('1');
    // 9 killers: 6 initial bans, 2 extra ones and the last killer.
    await expect(page.getByText(L('en', 'editor.simple.lastSet', { set: 1, extra: 2 }), { exact: true }), way).toBeVisible();

    await setCount.fill('3');
    await expect(initialBans, way).toHaveValue('3');
    await expect(page.getByText(L('en', 'editor.simple.lastSet', { set: 3, extra: 0 }), { exact: true }), way).toBeVisible();
    await expect(saveTemplate(page), way).toBeEnabled();
  }
});

test('the recommended 1v1 numbers come with the killers of the 1v1 template, which can still be swapped', async ({ page }) => {
  const duel = BUILT_IN_TEMPLATES.find((x) => x.id === 'builtin-1v1')!.template;
  const preset = event.design.presets.find((p) => p.kind === 'duel')!;
  await page.goto(guidePath('design-presets'));
  await page.getByRole('button', { name: `${event.design.tryIt}: ${preset.use}` }).click();
  await expect(page.getByTestId('builder-pool').getByRole('listitem')).toHaveCount(duel.ruleset.pool.length);
  await page.getByTestId('builder-save').click();
  await keep(page);
  expect([...(await saved(page))[0]!.template.ruleset.pool].sort()).toEqual([...duel.ruleset.pool].sort());

  await page.goto(guidePath('simple-try'));
  await builder(page).getByText(text.swap, { exact: true }).click();
  const list = page.getByTestId('builder-pool');
  await expect(list).toContainText('Trapper');
  await builder(page).getByRole('button', { name: /Trapper/, pressed: true }).click();
  await builder(page).getByRole('button', { name: /Nurse/, pressed: false }).click();
  await expect(list).not.toContainText('Trapper');
  await expect(list).toContainText('Nurse');
  await expect(killers(page)).toHaveValue('11');
});

test('every rule example opens in the editor without errors', async ({ page }) => {
  test.setTimeout(120_000);
  for (const [id, x] of Object.entries(event.recipes.examples)) {
    await page.goto(guidePath('recipes'));
    const recipe = page.getByTestId(`recipe-${id}`);
    await recipe.locator('summary').click();
    await recipe.getByRole('button', { name: event.recipes.open }).click();
    await expect(page).toHaveURL(/\/template\/new\?guide=/);
    await expect(saveTemplate(page), id).toBeEnabled();
    await openAdvanced(page);
    await expectNoRawKeys(page);
    await saveTemplate(page).click();
    await expect(page.getByRole('dialog').getByLabel(L('en', 'editor.template.name')), id).toHaveValue(x.want);
  }
  // The address alone holds no example.
  await page.goto('/template/new?guide=elsewhere');
  await expect(page.getByText(L('en', 'home.tpl.guideMissing'))).toBeVisible();
});

test('the checklist keeps its ticks until they are cleared', async ({ page }) => {
  const all = event.run.steps.flatMap((s) => s.checks).length;
  const progress = page.getByTestId('checklist-progress');
  await page.goto(guidePath('run'));
  await expect(progress).toHaveText(event.run.progress(0, all));
  const first = page.getByLabel(event.run.steps[0]!.checks[0]!);
  await first.check();
  await page.getByLabel(event.run.steps[2]!.checks[1]!).check();
  await expect(progress).toHaveText(event.run.progress(2, all));
  await page.reload();
  await expect(first).toBeChecked();
  await expect(progress).toHaveText(event.run.progress(2, all));
  await page.getByTestId('checklist-clear').click();
  await expect(first).not.toBeChecked();
  await expect(progress).toHaveText(event.run.progress(0, all));
});

test('links to the guides keep unsaved edits and the room', async ({ browser, request }) => {
  test.setTimeout(90_000);
  const people: Person[] = [];
  try {
    const p = await newPerson(browser, 'organizer');
    people.push(p);
    const { page } = p;
    const follow = async (from: Page, anchor: GuideAnchor) => {
      const [guide] = await Promise.all([from.context().waitForEvent('page'), from.getByTestId(`guide-link-${anchor}`).filter({ visible: true }).first().click()]);
      await expectAt(guide, anchor);
      await guide.close();
    };

    await page.goto('/');
    await page.getByRole('link', { name: L('en', 'home.organizer.room') }).click();
    await expect(page).toHaveURL(/\/guide\/room$/);
    for (const [key, anchor] of [['home.organizer.rules', 'example'], ['home.organizer.run', 'run']] as const) {
      await page.goto('/');
      await page.getByRole('link', { name: L('en', key) }).click();
      await expectAt(page, anchor);
    }

    await page.goto('/new');
    const title = page.getByLabel(L('en', 'editor.room.roomTitle'));
    await title.fill('Half-made room');
    await openAdvanced(page);
    for (const anchor of ['create-direct', 'room', 'join', 'pool', 'simple', 'recipes', 'sides', 'timer', 'check-preview', 'save'] as const) await follow(page, anchor);
    // The help follows the sequence type. An empty pool brings up the issues.
    await page.getByRole('radio', { name: L('en', 'editor.seq.custom'), exact: true }).check({ force: true });
    await follow(page, 'custom');
    await page.getByRole('button', { name: L('en', 'editor.pool.deselectAll'), exact: true }).click();
    await follow(page, 'check-errors');
    await expect(title).toHaveValue('Half-made room');
    await expectNoRawKeys(page);

    await page.goto('/template/new?from=builtin-team');
    await follow(page, 'create-custom');

    const room = await createRoom(request, { title: 'E2E guide links', mode: 'staffed', startMode: 'staff' });
    const staff = await joinAs(browser, room.links.manage, 'Stella Staff');
    people.push(staff);
    await follow(staff.page, 'live-lobby');
    await staff.page.getByRole('button', { name: new RegExp(esc(L('en', 'room.lobby.forceStart'))) }).click();
    await staff.page.getByRole('dialog').getByRole('button', { name: new RegExp(esc(L('en', 'room.lobby.forceStart'))) }).click();
    await expect(staff.page.getByTestId('room-screen')).toHaveAttribute('data-status', 'drafting');
    await follow(staff.page, 'live-staff');
    await expect(staff.page.getByTestId('room-screen')).toHaveAttribute('data-status', 'drafting');
  } finally {
    await closeAll(people);
  }
});
