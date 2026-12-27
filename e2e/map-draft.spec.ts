// Map drafts: several maps per killer in the editor, the draft in the room, and staff changing a
// killer after the draft.
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  applied, chooseMap, claimCaptain, closeAll, confirmFinalize, createRoom, editorToolbar, expectNoHorizontalOverflow, expectNoRawKeys, expectStatus,
  joinAs, L, newPerson, openAdvanced, pool, resultHref, revision, selectAndConfirm, setReady, sync, type Person,
} from './helpers';
import type { Roster } from '../packages/core/src/roster';

const roster = JSON.parse(readFileSync(new URL('../packages/core/src/roster.json', import.meta.url), 'utf8')) as Roster;
const TEAMS: [string, string] = ['Alpha', 'Bravo'];
const [A, B, C] = roster.maps as [Roster['maps'][0], Roster['maps'][0], Roster['maps'][0]];
const kName = (id: string) => roster.killers.find((k) => k.id === id)!.name;

async function addMap(page: Page, killer: string, map: Roster['maps'][number]) {
  await page.locator(`#map-${killer}`).click();
  await page.getByRole('dialog').getByRole('button', { name: map.name, exact: true }).click();
}

const SHOTS = process.env.MAP_SHOTS;
const shot = async (p: Person, name: string) => {
  if (SHOTS) await p.page.screenshot({ path: `${SHOTS}/${name}.png` });
};

/** Kind and whole name of each settled map step in a draft timeline. */
async function expectMapSteps(timeline: Locator, steps: readonly (readonly ['ban' | 'pick' | 'auto', string])[]) {
  const cards = timeline.getByTestId('timeline-map');
  await expect(cards).toHaveCount(steps.length);
  for (const [i, [kind, name]] of steps.entries()) {
    await expect(cards.nth(i)).toHaveAttribute('data-map-step', kind);
    await expect(cards.nth(i)).toContainText(name);
  }
}

/** Only these killers in the pool, no bans, one pick each for two sets. */
const rules = {
  schemaVersion: 1,
  name: 'Maps',
  pool: ['the-nurse', 'the-blight', 'the-spirit', 'the-oni'],
  killerMaps: {} as Record<string, string | string[]>,
  setCount: 2,
  sides: [{ type: 'none' }, { type: 'none' }],
  timer: { defaultSec: null },
  blocks: [{ type: 'phase', id: 'p1', first: { type: 'team', team: 'team1' }, steps: [{ type: 'pick', actor: 'first' }, { type: 'pick', actor: 'second' }] }],
};

test('editor to room: maps per killer, map rules, preview, then the map draft', async ({ browser }) => {
  test.setTimeout(120_000);
  const people: Person[] = [];
  try {
    const org = await newPerson(browser, 'organizer');
    people.push(org);
    const ed = org.page;
    await ed.goto('/new');
    const chooser = ed.waitForEvent('filechooser');
    await editorToolbar(ed).getByRole('button', { name: L('en', 'editor.import') }).click();
    await (await chooser).setFiles({ name: 'r.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ kind: 'ruleset', ruleset: rules })) });
    await openAdvanced(ed);
    const section = ed.locator('#ed-sec-maps');
    await expect(section.getByText(L('en', 'editor.mapDraft.unused'))).toBeVisible();

    // ---- maps: three for the Nurse, two for the Blight, one for the Spirit
    await ed.getByText(L('en', 'editor.maps.title')).click();
    for (const [killer, maps] of [['the-nurse', [A, B, C]], ['the-blight', [A, B]], ['the-spirit', [C]]] as const)
      for (const m of maps) await addMap(ed, killer, m);
    const nurse = ed.getByTestId('maps-the-nurse');
    await expect(nurse.getByRole('listitem')).toHaveText([A, B, C].map((m) => new RegExp(m.name)));
    // Each map only once; removing one makes it available again.
    await ed.locator('#map-the-nurse').click();
    const dialog = ed.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: A.name })).toBeDisabled();
    await dialog.getByRole('button', { name: L('en', 'btn.close') }).click();
    await nurse.getByRole('button', { name: L('en', 'editor.maps.remove', { map: A.name, killer: kName('the-nurse') }) }).click();
    await expect(nurse.getByRole('listitem')).toHaveCount(2);
    await addMap(ed, 'the-nurse', A);

    // ---- one row per number of maps, with its killers
    await expect(section.locator('[data-testid^="map-count-"]')).toHaveCount(4);
    await expect(section.getByTestId('map-count-0')).toContainText(L('en', 'editor.mapDraft.none'));
    await expect(section.getByTestId('map-count-1')).toContainText(L('en', 'editor.mapDraft.auto'));
    await section.getByRole('button', { name: L('en', 'editor.mapDraft.showKillers', { n: 1, maps: 3 }) }).click();
    await expect(ed.getByRole('dialog').getByRole('listitem')).toHaveText([kName('the-nurse')]);
    await ed.getByRole('dialog').getByRole('button', { name: L('en', 'btn.close') }).click();

    // ---- rules: with 3 maps the opponent bans first and the picker picks; with 2 the opponent picks
    await section.locator('#map-rule-3').selectOption('veto');
    // Two bans leave one map: no final pick to set. One ban does need it.
    await expect(section.locator('#map-bans-3')).toHaveValue('2');
    await expect(section.locator('#map-bans-3')).toHaveAttribute('max', '2');
    await expect(section.locator('#map-pick-3')).toHaveCount(0);
    await section.locator('#map-bans-3').fill('1');
    await expect(section.locator('#map-first-3')).toHaveValue('opponent');
    await expect(section.locator('#map-pick-3')).toHaveValue('picker');
    await section.locator('#map-rule-2').selectOption('opponent');
    const preview = ed.locator('#ed-sec-preview');
    await expect(preview.getByText(L('en', 'editor.pv.mapBan', { set: 1 }))).toHaveCount(1);
    await expect(preview.getByText(L('en', 'editor.pv.mapPick', { set: 2 }))).toHaveCount(2);
    await expect(preview.getByText(L('en', 'editor.pv.mapCounts', { counts: 2 }))).toHaveCount(2);
    await section.getByRole('radio', { name: L('en', 'editor.mapDraft.afterKillers') }).check({ force: true });
    await expect(preview.getByText(L('en', 'editor.sec.maps'), { exact: true })).toBeVisible();
    await expectNoRawKeys(ed);
    await expectNoHorizontalOverflow(ed);
    if (SHOTS) await section.screenshot({ path: `${SHOTS}/editor-maps.png` });
    if (SHOTS) await nurse.locator('xpath=../..').screenshot({ path: `${SHOTS}/editor-pool-maps.png` });

    await ed.getByLabel(L('en', 'editor.room.roomTitle')).fill('E2E maps');
    await ed.getByLabel(L('en', 'editor.room.team1')).fill(TEAMS[0]);
    await ed.getByLabel(L('en', 'editor.room.team2')).fill(TEAMS[1]);
    await ed.getByRole('radio', { name: new RegExp(`^${L('en', 'editor.room.selfService')}`) }).check();
    await ed.getByRole('button', { name: L('en', 'home.new.create'), exact: true }).click();
    await expect(ed.getByText(L('en', 'home.new.created'))).toBeVisible({ timeout: 30_000 });
    const links = await Promise.all(TEAMS.map((team) => ed.getByLabel(L('en', 'home.new.teamInvite', { team })).inputValue()));

    // ---- both picks first, then the maps in set order
    const a = await joinAs(browser, links[0]!, 'Aki');
    const b = await joinAs(browser, links[1]!, 'Ben', { lang: 'ja' });
    const mate = await joinAs(browser, links[1]!, 'Bea');
    people.push(a, b, mate);
    await claimCaptain(a);
    await claimCaptain(b);
    await setReady(a);
    await setReady(b);
    await expectStatus([a, b, mate], 'drafting');
    await selectAndConfirm(a, kName('the-nurse'));
    await sync([a, b, mate]);
    const blight = roster.killers.find((k) => k.id === 'the-blight')!;
    await selectAndConfirm(b, blight.ja ?? blight.name);
    await sync([a, b, mate]);

    // The pool lists every map there is, also of a killer already picked.
    const nurseMaps = pool(a).getByRole('listitem').filter({ hasText: kName('the-nurse') }).getByTestId('pool-maps');
    for (const m of [A, B, C]) await expect(nurseMaps.getByText(m.name, { exact: true })).toBeVisible();

    // Set 1: Bravo bans. The tentative map shows to Bravo only.
    await expect(a.page.getByTestId('action-map')).toHaveCount(0);
    // Whose turn it is stands in the turn bar; the action bar lists the maps.
    await expect(a.page.getByTestId('top-bar')).toContainText(L('en', 'room.pending.mapBan', { set: 1 }));
    await expect(a.page.getByTestId('map-waiting')).toContainText(A.name);
    const ban = b.page.getByTestId('action-map');
    // Removed and added again, A is now the last of the Nurse's maps.
    const mapA = ban.getByRole('radio', { name: A.ja ?? A.name });
    await expect(ban.getByRole('radio')).toHaveCount(3);
    await ban.getByRole('searchbox').fill(A.name);
    await expect(ban.getByRole('radio')).toHaveCount(1);
    await mapA.click();
    await ban.getByRole('searchbox').fill(B.name);
    await expect(ban.getByTestId('confirm-map')).toBeDisabled();
    await ban.getByRole('searchbox').clear();
    const considering = L('en', 'room.captainConsidering', { killer: A.name });
    await expect(mate.page.getByTestId('map-waiting')).toContainText(considering);
    await expect(a.page.getByText(considering)).toHaveCount(0);
    await expectNoRawKeys(b.page);
    await shot(b, 'room-ban-ja');
    await shot(mate, 'room-waiting');
    // A reload keeps the captain's tentative choice.
    await b.page.reload();
    await expect(mapA).toBeChecked();
    let rev = await revision(b);
    await b.page.getByTestId('confirm-map').click();
    await applied(b, rev);
    await sync([a, b, mate]);

    // Alpha picks from the two left; the banned one stays visible but cannot be chosen.
    const pick = a.page.getByTestId('action-map');
    await expect(pick.getByRole('radio', { name: A.name })).toBeDisabled();
    await expect(pick.getByText(L('en', 'room.map.bannedBy', { team: TEAMS[1] }))).toBeVisible();
    await shot(a, 'room-pick');
    await chooseMap(a, C.name);
    await sync([a, b, mate]);
    await expectMapSteps(a.page.getByTestId('sequence'), [['ban', A.name], ['pick', C.name]]);
    await expect(nurseMaps.getByText(A.name, { exact: true })).toBeVisible();
    await shot(a, 'room-timeline');
    // Set 2: Alpha is the opponent. A banned map of set 1 is back.
    await chooseMap(a, A.name);
    await expectStatus([a, b, mate], 'complete');
    await expectNoRawKeys(a.page);
    const sets = a.page.getByTestId('final-sets').getByRole('listitem');
    await expect(sets.nth(0)).toContainText(C.name);
    // The summary shows the outcome only; the timeline above has the bans.
    await expect(sets.nth(0)).not.toContainText(A.name);
    await shot(a, 'room-complete');
    await expect(sets.nth(1)).toContainText(A.name);
  } finally {
    await closeAll(people);
  }
});

test('editor: map rules follow the pool and its maps, and an uncredited last killer is refused', async ({ page }) => {
  await page.goto('/new');
  await openAdvanced(page);
  await page.getByText(L('en', 'editor.maps.title')).click();
  await page.locator('#map-the-nurse').click();
  const dialog = page.getByRole('dialog');
  const search = dialog.getByRole('searchbox');
  const realm = roster.realms.find((r) => r.id === A.realm)!;
  await search.fill(realm.ja ?? realm.name);
  await expect(dialog.getByRole('button', { name: A.name })).toBeVisible();
  await expect(dialog.getByRole('button', { name: B.name })).toHaveCount(0);
  await dialog.getByRole('combobox').selectOption(A.realm);
  await search.fill(B.name);
  await expect(dialog.getByRole('status')).toHaveText(L('en', 'maps.noMatch'));
  await search.fill(A.ja ?? A.name);
  await dialog.getByRole('button', { name: A.name }).click();
  await expect(page.locator('select[id^="map-rule-"]')).toHaveCount(0);
  await addMap(page, 'the-nurse', B);
  await page.locator('#map-rule-2').selectOption('opponent');
  // A third map moves the Nurse to another rule; without it, hers is back as it was.
  await addMap(page, 'the-nurse', C);
  await expect(page.locator('#map-rule-2')).toHaveCount(0);
  await expect(page.locator('#map-rule-3')).toHaveValue('picker');
  await page.getByTestId('maps-the-nurse').getByRole('button', { name: L('en', 'editor.maps.remove', { map: C.name, killer: kName('the-nurse') }) }).click();
  await expect(page.locator('#map-rule-2')).toHaveValue('opponent');
  // So does the pool.
  const nurse = page.locator('#ed-sec-pool button[aria-pressed]').filter({ hasText: kName('the-nurse') });
  await nurse.click();
  await expect(page.locator('select[id^="map-rule-"]')).toHaveCount(0);
  await nurse.click();
  await expect(page.locator('#map-rule-2')).toHaveValue('opponent');
  const download = page.waitForEvent('download');
  await editorToolbar(page).getByRole('button', { name: L('en', 'editor.export') }).click();
  const { ruleset } = JSON.parse(readFileSync(await (await download).path(), 'utf8'));
  expect(ruleset.killerMaps).toEqual({ 'the-nurse': [A.id, B.id] });
  expect(ruleset.mapDraft).toEqual({ timing: 'afterPick', byCount: { 2: { type: 'opponent' } } });

  const chooser = page.waitForEvent('filechooser');
  await editorToolbar(page).getByRole('button', { name: L('en', 'editor.import') }).click();
  const last = {
    ...rules, pool: ['the-nurse', 'the-oni'], killerMaps: { 'the-nurse': [A.id, B.id] }, setCount: 1, sides: [{ type: 'none' }],
    blocks: [{ ...rules.blocks[0], steps: [{ type: 'ban', actor: 'first' }, { type: 'lastKiller', credit: 'none' }] }],
  };
  await (await chooser).setFiles({ name: 'r.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ kind: 'ruleset', ruleset: last })) });
  const issue = page.getByText(L('en', 'editor.issue.last_killer_maps_uncredited'));
  await expect(issue.first()).toBeVisible();
  await page.getByLabel(L('en', 'editor.step.credit')).selectOption('other');
  await expect(issue).toHaveCount(0);
});

test('editor: different map rules per set from an older file become set 1’s, with a warning', async ({ page }) => {
  await page.goto('/new');
  const old = { ...rules, killerMaps: { 'the-nurse': [A.id, B.id, C.id], 'the-blight': [A.id, B.id] }, mapDraft: { timing: 'afterKillers', sets: [{ type: 'veto', first: 'picker', bans: 5, pick: 'opponent' }, { type: 'picker' }] } };
  const chooser = page.waitForEvent('filechooser');
  await editorToolbar(page).getByRole('button', { name: L('en', 'editor.import') }).click();
  await (await chooser).setFiles({ name: 'r.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ kind: 'ruleset', ruleset: old })) });
  await openAdvanced(page);
  const section = page.locator('#ed-sec-maps');
  await expect(section.getByText(L('en', 'editor.issue.map_rules_per_set'))).toBeVisible();
  await expect(section.locator('#map-bans-3')).toHaveValue('2');
  await expect(section.locator('#map-bans-2')).toHaveValue('1');
  await section.getByRole('button', { name: L('en', 'editor.mapDraft.keepConverted') }).click();
  await expect(page.getByText(L('en', 'editor.issue.map_rules_per_set'))).toHaveCount(0);
  await expect(section.getByRole('radio', { name: L('en', 'editor.mapDraft.afterKillers') })).toBeChecked();
  await expect(section.locator('#map-first-3')).toHaveValue('picker');
});

test('staff change a killer after the draft: only that set drafts its map again', async ({ browser, request }) => {
  test.setTimeout(120_000);
  const people: Person[] = [];
  const room = await createRoom(request, { title: 'E2E map redraft', teamNames: TEAMS, mode: 'staffed' }, {
    ...rules,
    killerMaps: { 'the-nurse': [A.id, B.id, C.id], 'the-blight': A.id, 'the-spirit': C.id },
    mapDraft: { timing: 'afterPick', byCount: { 3: { type: 'veto', first: 'opponent', bans: 2, pick: 'picker' } } },
  });
  try {
    const staff = await joinAs(browser, room.links.manage, 'Stella');
    const a = await joinAs(browser, room.links.team1!, 'Aki');
    const b = await joinAs(browser, room.links.team2!, 'Bo');
    people.push(staff, a, b);
    await claimCaptain(a);
    await claimCaptain(b);
    await setReady(a);
    await setReady(b);
    // One map each: nothing to draft.
    await selectAndConfirm(a, kName('the-blight'));
    await sync(people);
    await selectAndConfirm(b, kName('the-spirit'));
    await expectStatus(people, 'complete');

    const sp = staff.page;
    await sp.getByTestId('finalize-confirm-dialog').getByRole('button', { name: L('en', 'room.actionModal.peek'), exact: true }).click();
    await sp.getByRole('button', { name: `✎ ${L('en', 'room.staff.override')}` }).click();
    const ov = sp.getByRole('dialog', { name: L('en', 'room.staff.override') });
    await ov.getByRole('combobox').nth(1).selectOption('the-nurse');
    await expect(ov.getByText(L('en', 'room.staff.overrideMaps', { killer: kName('the-nurse'), set: 1 }))).toBeVisible();
    await shot(staff, 'staff-override');
    await ov.getByRole('button', { name: L('en', 'room.staff.overrideApply') }).click();

    // The draft is open again for set 1's map only, and cannot be finalized.
    await expectStatus(people, 'drafting');
    await expect(pool(staff)).toBeVisible();
    await expect(sp.getByTestId('finalize-open')).toHaveCount(0);
    await expect(sp.getByTestId('finalize-confirm-dialog')).toHaveCount(0);
    await expect(b.page.getByTestId('action-map').getByText(L('en', 'room.map.redraft'))).toBeVisible();
    const setsB = b.page.getByRole('region', { name: L('en', 'room.sets') }).getByRole('listitem');
    await expect(setsB.nth(0)).toContainText(L('en', 'room.set.mapTbd'));
    await expect(setsB.nth(1)).toContainText(C.name);
    await chooseMap(b, B.name);

    // Staff act for Alpha, whose ban leaves one map: no pick is needed.
    await sp.getByRole('radiogroup', { name: L('en', 'room.staff.actFor') }).getByRole('radio', { name: TEAMS[0] }).click();
    await chooseMap(staff, A.name);
    await expectStatus(people, 'complete');
    await confirmFinalize(staff);
    await expectStatus(people, 'finalized');

    const r = await staff.ctx.newPage();
    await r.goto(await resultHref(staff));
    const cards = r.getByRole('region', { name: L('en', 'room.sets') }).getByRole('listitem');
    await expect(cards.nth(0)).toContainText(C.name);
    for (const m of [A, B]) await expect(cards.nth(0)).not.toContainText(m.name);
    await expectMapSteps(r.getByTestId('result-timeline-desktop'), [['ban', B.name], ['ban', A.name], ['auto', C.name]]);
    await expect(r.getByText(L('en', 'history.mapAuto', { map: C.name, set: 1, killer: kName('the-nurse') })).first()).toBeAttached();
    // The pool shows all of the Nurse's maps, not just the one she is played on.
    const inPool = r.getByTestId('result-pool').getByRole('listitem').filter({ hasText: kName('the-nurse') });
    for (const m of [A, B, C]) await expect(inPool.getByText(m.name, { exact: true })).toBeVisible();
    await expectNoRawKeys(r);
    if (SHOTS) await r.screenshot({ path: `${SHOTS}/result.png`, fullPage: true });
  } finally {
    await closeAll(people);
  }
});
