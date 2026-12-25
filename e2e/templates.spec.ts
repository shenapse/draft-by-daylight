// Room templates: the built-in 1v1 and Team vs Team from the home page to the room (1v1 up to the shared
// result), and a user's own template: made, shared, used, forked and edited.
import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  claimCaptain,
  closeAll,
  confirmFinalize,
  expectNoHorizontalOverflow,
  expectNoPageScroll,
  expectNoRawKeys,
  expectStatus,
  joinAs,
  L,
  linkPath,
  newPerson,
  resultHref,
  runDraft,
  screen,
  setReady,
  sync,
  type Person,
} from './helpers';

/** A template's entry on the home page, by its exact name. */
const entry = (page: Page, name: string) => page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });
const createButton = (page: Page) => page.getByRole('button', { name: L('en', 'home.new.create'), exact: true });
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Counts room requests, so "one click, one room" can be checked. */
function countRooms(page: Page): () => number {
  let n = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/rooms') n++;
  });
  return () => n;
}

/** One click on "Create room"; the links follow without another one. */
async function oneClick(page: Page, name: string): Promise<void> {
  await entry(page, name).getByRole('button', { name: L('en', 'home.new.create'), exact: true }).click();
  await expect(page.getByText(L('en', 'home.new.created'))).toBeVisible({ timeout: 30_000 });
}

async function person(browser: Browser, people: Person[], name: string): Promise<Person> {
  const p = await newPerson(browser, name);
  people.push(p);
  return p;
}

test('built-in 1v1: one click, one link, two players, a result with their names', async ({ browser }) => {
  test.setTimeout(150_000);
  const people: Person[] = [];
  try {
    // ---- the creator plays too: one click, then their own player link
    const a = await person(browser, people, 'Alice Grey');
    const rooms = countRooms(a.page);
    await a.page.goto('/');
    await expectNoRawKeys(a.page);
    await oneClick(a.page, '1v1');
    await expect(a.page.getByRole('heading', { name: `1v1 Draft · ${today()}` })).toBeVisible();
    await expectNoRawKeys(a.page);
    const link = await a.page.getByLabel(L('en', 'home.new.openLink'), { exact: true }).inputValue();
    expect(rooms()).toBe(1);
    await a.page.getByRole('link', { name: L('en', 'home.new.joinAsPlayer') }).click();
    await expect(a.page.getByTestId('public-name-notice')).toBeVisible();
    await a.page.getByLabel(L('en', 'room.join.name')).fill(a.name);
    await a.page.getByRole('button', { name: L('en', 'room.join.submit'), exact: true }).click();
    await expect(screen(a)).toBeVisible();

    // ---- seated at once, without teams or captains
    await expect(a.page.getByRole('region', { name: a.name })).toBeVisible();
    await expect(a.page.getByTestId('side-empty-team2')).toBeVisible();
    await expect(a.page.getByText(L('en', 'room.lobby.youAreCaptain'))).toHaveCount(0);
    await expect(a.page.getByRole('button', { name: L('en', 'room.claim'), exact: true })).toHaveCount(0);

    const b = await joinAs(browser, link, 'Bob Stone');
    people.push(b);
    await expect(a.page.getByRole('region', { name: b.name })).toBeVisible();
    await expectNoRawKeys(b.page);

    // ---- a third person finds no seat, in the lobby and after the start
    const c = await person(browser, people, 'Carol');
    await c.page.goto(linkPath(link));
    await c.page.getByLabel(L('en', 'room.join.name')).fill(c.name);
    await c.page.getByRole('button', { name: L('en', 'room.join.submit'), exact: true }).click();
    await expect(c.page.getByText(L('en', 'room.join.noSeat'))).toBeVisible();

    await setReady(a);
    await setReady(b);
    await expectStatus([a, b], 'drafting');
    await c.page.reload();
    await expect(c.page.getByTestId('join-closed')).toHaveText(L('en', 'room.join.started'));
    await expect(c.page.getByLabel(L('en', 'room.join.name'))).toHaveCount(0);

    // ---- the draft: best of 3, down to the last killer
    await expectNoPageScroll(a.page, '1v1 draft');
    await expectNoRawKeys(a.page);
    await runDraft([a, b]);
    await confirmFinalize(a);
    await sync([a, b]);
    await confirmFinalize(b);
    await expectStatus([a, b], 'finalized');

    // ---- the shared result names the players
    const href = await resultHref(a);
    await c.page.goto(href);
    await expect(c.page.getByRole('heading', { name: `1v1 Draft · ${today()}` })).toBeVisible();
    await expect(c.page.getByText(a.name).first()).toBeVisible();
    await expect(c.page.getByText(b.name).first()).toBeVisible();
    await expectNoRawKeys(c.page);
  } finally {
    await closeAll(people);
  }
});

test('built-in Team vs Team: captains name their teams in the lobby', async ({ browser }) => {
  test.setTimeout(240_000);
  const people: Person[] = [];
  try {
    const org = await person(browser, people, 'organizer');
    await org.page.goto('/');
    await oneClick(org.page, 'Team vs Team');
    const invite = (i: 1 | 2) => org.page.getByLabel(L('en', 'home.new.teamInvite', { team: L('en', `side.team${i}`) }), { exact: true }).inputValue();
    const a = await joinAs(browser, await invite(1), 'Ann');
    const b = await joinAs(browser, await invite(2), 'Ben');
    const mate = await joinAs(browser, await invite(1), 'Mia');
    people.push(a, b, mate);

    // Unnamed teams read as placeholders in each viewer's language.
    await expect(b.page.getByRole('region', { name: L('en', 'side.team1'), exact: true })).toBeVisible();
    await b.page.evaluate(() => localStorage.setItem('pb.lang', 'ja'));
    await b.page.reload();
    await expect(b.page.getByRole('region', { name: L('ja', 'side.team1'), exact: true })).toBeVisible();
    await b.page.evaluate(() => localStorage.setItem('pb.lang', 'en'));
    await b.page.reload();

    await claimCaptain(a);
    await claimCaptain(b);
    await expect(mate.page.getByTestId('team-name-edit')).toHaveCount(0);
    await setReady(b);
    // Only the captain who still has to press the button is pointed to it.
    await expect(a.page.getByText(L('en', 'room.lobby.otherReady'))).toBeVisible();
    await expect(a.page.locator('.pb-ready-glow')).toHaveText(L('en', 'room.lobby.readyOff'));
    await expect(b.page.locator('.pb-ready-glow')).toHaveCount(0);
    await expect(mate.page.locator('.pb-ready-glow')).toHaveCount(0);
    await a.page.getByTestId('team-name-edit').click();
    await a.page.getByTestId('team-name-input').fill('Alpha Wolves');
    await a.page.getByTestId('team-name-save').click();
    for (const p of [a, b, mate]) await expect(p.page.getByRole('region', { name: 'Alpha Wolves' })).toBeVisible();
    await expectNoRawKeys(a.page);

    // Naming a team kept the other captain ready, so the last one starts the draft.
    await setReady(a);
    await expectStatus([a, b, mate], 'drafting');
    await expect(b.page.getByText('Alpha Wolves').first()).toBeVisible();
    await expect(b.page.getByText(L('en', 'side.team2')).first()).toBeVisible();
    await expectNoPageScroll(a.page, 'team draft');

    // ---- down to the last of 25 killers
    await runDraft([a, b]);
    await confirmFinalize(a);
    await sync([a, b]);
    await confirmFinalize(b);
    await expectStatus([a, b, mate], 'finalized');
  } finally {
    await closeAll(people);
  }
});

test('own template: fork a built-in, share it, create rooms, fork it again, edit it', async ({ browser }) => {
  test.setTimeout(150_000);
  const people: Person[] = [];
  const NAME = 'E2E weekly duel';
  try {
    // ---- fork the built-in 1v1 and save it on the server
    const owner = await person(browser, people, 'owner');
    const o = owner.page;
    await o.goto('/');
    await entry(o, '1v1').getByRole('link', { name: L('en', 'home.tpl.fork') }).click();
    await o.getByLabel(L('en', 'editor.template.titleText')).fill('Duel night');
    await expectNoRawKeys(o);
    await o.getByRole('button', { name: L('en', 'home.tpl.save'), exact: true }).click();
    const dlg = o.getByRole('dialog');
    await dlg.getByLabel(L('en', 'editor.template.name')).fill(NAME);
    await dlg.getByRole('radio', { name: new RegExp(`^${L('en', 'saved.where.server')}`) }).check();
    const save = dlg.getByRole('button', { name: L('en', 'editor.save'), exact: true });
    await expect(save).toBeEnabled({ timeout: 30_000 });
    await save.click();
    const copy = await dlg.getByLabel(L('en', 'saved.copyLink')).inputValue();
    await expectNoRawKeys(o);
    await dlg.getByRole('button', { name: L('en', 'saved.done') }).click();
    await expect(entry(o, NAME)).toBeVisible();

    // ---- someone else creates a room from the link, then forks it
    const guest = await person(browser, people, 'guest');
    const g = guest.page;
    await g.goto(linkPath(copy));
    await expect(g.getByRole('heading', { name: NAME })).toBeVisible();
    await expect(g.getByRole('link', { name: L('en', 'home.tpl.edit'), exact: true })).toHaveCount(0);
    await expectNoRawKeys(g);
    await createButton(g).click();
    await expect(g.getByRole('heading', { name: `Duel night · ${today()}` })).toBeVisible({ timeout: 30_000 });

    // Back from the new room's links to the template.
    await g.getByRole('button', { name: L('en', 'home.new.another') }).click();
    await g.getByRole('link', { name: L('en', 'home.tpl.fork') }).click();
    await g.getByRole('button', { name: L('en', 'home.tpl.save'), exact: true }).click();
    const gd = g.getByRole('dialog');
    await gd.getByLabel(L('en', 'editor.template.name')).fill('Guest duel');
    await gd.getByRole('button', { name: L('en', 'editor.save'), exact: true }).click();
    await expect(entry(g, 'Guest duel')).toBeVisible();

    // ---- the owner edits: the link gives the new version, the fork stays as it was
    await entry(o, NAME).getByRole('link', { name: L('en', 'home.tpl.edit'), exact: true }).click();
    await o.getByLabel(L('en', 'editor.template.titleText')).fill('Duel finals');
    await o.getByRole('button', { name: L('en', 'home.tpl.save'), exact: true }).click();
    await o.getByRole('dialog').getByRole('button', { name: L('en', 'saved.update'), exact: true }).click();
    await expect(o.getByText(L('en', 'saved.updated', { name: NAME }))).toBeVisible();

    await oneClick(g, NAME);
    await expect(g.getByRole('heading', { name: `Duel finals · ${today()}` })).toBeVisible();
    await g.goto('/');
    await oneClick(g, 'Guest duel');
    await expect(g.getByRole('heading', { name: `Duel night · ${today()}` })).toBeVisible();
  } finally {
    await closeAll(people);
  }
});

test('closing the dialog early creates no room, and the pages fit a phone in Japanese', async ({ browser }) => {
  const people: Person[] = [];
  try {
    const p = await newPerson(browser, 'phone', { lang: 'ja', context: { viewport: { width: 390, height: 844 } } });
    people.push(p);
    const rooms = countRooms(p.page);
    // Hold the human check back, so the dialog is still waiting when it is closed.
    await p.page.route('**/api/config', () => {});
    await p.page.goto('/');
    await expectNoHorizontalOverflow(p.page, 'home');
    await entry(p.page, '1v1').getByRole('button', { name: L('ja', 'home.new.create'), exact: true }).click();
    await expect(p.page.getByRole('dialog')).toBeVisible();
    await p.page.keyboard.press('Escape');
    await expect(p.page.getByRole('dialog')).toHaveCount(0);
    await p.page.unroute('**/api/config');
    await p.page.waitForTimeout(1500);
    expect(rooms()).toBe(0);
    await p.page.goto('/template/new?from=builtin-team');
    await expect(p.page.getByRole('button', { name: L('ja', 'home.tpl.save'), exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(p.page, 'template editor');
    await expectNoRawKeys(p.page);
  } finally {
    await closeAll(people);
  }
});
