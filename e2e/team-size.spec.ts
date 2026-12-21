// The optional per-team member limit: the editor control, and a room limited to one member per team.
import { expect, test } from '@playwright/test';
import { L, createRoom, expectNoRawKeys, joinAs, newPerson, linkPath, openAdvanced, screen } from './helpers';

const GRACE_SEC = 15;

test('the editor limits team size, with a note for one member per team', async ({ page }) => {
  await page.goto('/new');
  await openAdvanced(page);
  const group = page.getByRole('radiogroup', { name: L('en', 'editor.room.teamSize') });
  const off = group.getByRole('radio', { name: L('en', 'editor.room.teamSizeOff'), exact: true });
  const on = group.getByRole('radio', { name: L('en', 'editor.room.teamSizeOn'), exact: true });
  // The native radios sit under their labels: select through the label text.
  const pick = (key: 'editor.room.teamSizeOff' | 'editor.room.teamSizeOn') => group.getByText(L('en', key), { exact: true }).click();
  const max = page.getByLabel(L('en', 'editor.room.teamSizeMax'));
  await expect(off).toBeChecked();
  await expect(max).toHaveCount(0);

  await pick('editor.room.teamSizeOn');
  await expect(on).toBeChecked();
  await expect(max).toHaveValue('1');
  await expect(page.getByText(L('en', 'editor.room.teamSizeSolo'))).toBeVisible();
  await max.fill('3');
  await max.blur();
  await expect(page.getByText(L('en', 'editor.room.teamSizeHint', { max: 16 }))).toBeVisible();
  await expect(page.getByText(L('en', 'editor.review.teamSizeValue', { n: 3 }))).toBeVisible();
  await expectNoRawKeys(page);

  await pick('editor.room.teamSizeOff');
  await expect(off).toBeChecked();
  await expect(max).toHaveCount(0);
});

test('shared link: a member switches teams in the lobby', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E switch', joinMode: 'open' });
  const a = await joinAs(browser, room.links.open!, 'Switcher');
  await a.page.getByRole('button', { name: L('en', 'room.lobby.join', { team: 'Alpha' }), exact: true }).click();
  const to = (team: string) => a.page.getByRole('button', { name: L('en', 'room.lobby.switch', { team }), exact: true });
  await to('Bravo').click();
  await expect(a.page.getByRole('region', { name: 'Bravo' }).getByText('Switcher')).toBeVisible();
  await expect(a.page.getByRole('region', { name: 'Alpha' }).getByText('Switcher')).toHaveCount(0);
  await expect(to('Bravo')).toHaveCount(0);
  await expect(to('Alpha')).toBeVisible();
  await a.ctx.close();
});

test('one member per team: captain at once, full while present, taken over after the reconnect time', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E solo teams', maxTeamMembers: 1, captainGraceSec: GRACE_SEC });
  const a = await joinAs(browser, room.links.team1!, 'Solo A');
  await expect(screen(a).getByText(L('en', 'room.lobby.youAreCaptain'))).toBeVisible();
  await expect(screen(a).getByRole('button', { name: L('en', 'room.lobby.readyOff') })).toBeVisible();
  await expect(screen(a).getByText(L('en', 'room.lobby.memberCountMax', { n: 1, max: 1 }))).toBeVisible();

  const late = await newPerson(browser, 'Late A');
  await late.page.goto(linkPath(room.links.team1!));
  await late.page.getByLabel(L('en', 'room.join.name')).fill(late.name);
  await late.page.getByRole('button', { name: L('en', 'room.join.submit'), exact: true }).click();
  await expect(late.page.getByText(L('en', 'err.team_full'))).toBeVisible();
  await expectNoRawKeys(late.page);

  // The member leaves: the seat is held for the reconnect time, then the newcomer takes it.
  await a.ctx.close();
  const submit = late.page.getByRole('button', { name: L('en', 'room.join.submit'), exact: true });
  await expect(async () => {
    await submit.click();
    await expect(late.page.getByText(L('en', 'room.join.seatHeld'))).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await expect(async () => {
    if (await submit.isVisible()) await submit.click();
    await late.page.waitForURL(/\/r\/[^/]+$/, { timeout: 2000 });
  }).toPass({ timeout: (GRACE_SEC + 15) * 1000, intervals: [2000] });
  await expect(screen(late).getByText(L('en', 'room.lobby.youAreCaptain'))).toBeVisible();
  await expect(screen(late).getByText('Solo A')).toHaveCount(0);
  await late.ctx.close();
});
