// Staffed room: staff link, regenerate an invitation, force start, acting for a team, pause and
// resume, removing a participant, restart, a set override and staff finalization.
import { expect, test } from '@playwright/test';
import {
  claimCaptain,
  closeAll,
  confirmFinalize,
  createRoom,
  expectNoRawKeys,
  expectStatus,
  L,
  joinAs,
  linkPath,
  newPerson,
  remaining,
  resultHref,
  runDraft,
  selectAndConfirm,
  setReady,
  step,
  submitRight,
  sync,
  turnOf,
  chooseTeam,
  type Person,
} from './helpers';

const TEAMS: [string, string] = ['Alpha', 'Bravo'];

test('staffed room: force start, act for a team, pause, remove, regenerate, restart, override, finalize', async ({ browser, request }) => {
  test.setTimeout(120_000);
  const room = await createRoom(request, { title: 'E2E staffed', teamNames: TEAMS, mode: 'staffed', startMode: 'staff' });
  const people: Person[] = [];
  try {
    const staff = await joinAs(browser, room.links.manage, 'Stella Staff');
    people.push(staff);
    const sp = staff.page;
    await expect(sp.getByText(L('en', 'room.me', { name: 'Stella Staff', role: L('en', 'room.role.staff') }))).toBeVisible();
    await expect(sp.getByRole('heading', { name: L('en', 'room.staff.title') })).toBeVisible();

    const a = await joinAs(browser, room.links.team1!, 'Aki');
    const rex = await joinAs(browser, room.links.team1!, 'Rex');
    const b = await joinAs(browser, room.links.team2!, 'Bo');
    people.push(a, rex, b);
    await claimCaptain(a);
    await claimCaptain(b);
    await setReady(a); // Bravo stays not ready.

    // ---- regenerate the Bravo invitation: the old link stops working
    const inviteLabel = L('en', 'room.links.team', { team: TEAMS[1] });
    const field = sp.getByRole('textbox', { name: inviteLabel });
    const oldLink = await field.inputValue();
    expect(oldLink).toBe(room.links.team2);
    await sp.getByRole('button', { name: L('en', 'room.links.regenerateFor', { which: inviteLabel }) }).click();
    await sp.getByRole('dialog', { name: L('en', 'room.links.regenerate') }).getByRole('button', { name: L('en', 'room.links.regenerate') }).click();
    await expect(field).not.toHaveValue(oldLink);
    const newLink = await field.inputValue();
    const late = await newPerson(browser, 'Late');
    people.push(late);
    await late.page.goto(linkPath(oldLink));
    await expect(late.page.getByRole('heading', { name: L('en', 'room.join.invalid') })).toBeVisible();
    await late.page.goto(linkPath(newLink));
    await expect(late.page.getByLabel(L('en', 'room.join.name'))).toBeVisible();
    await expectNoRawKeys(sp);

    // ---- force start with Bravo not ready
    await sp.getByRole('button', { name: `▶ ${L('en', 'room.lobby.forceStart')}` }).click();
    const force = sp.getByRole('dialog', { name: L('en', 'room.lobby.forceStart') });
    await expect(force.getByText(L('en', 'room.lobby.forceBody'))).toBeVisible();
    await force.getByRole('button', { name: L('en', 'room.lobby.forceStart') }).click();
    const all = [staff, a, rex, b];
    await expectStatus(all, 'drafting');
    await expectNoRawKeys(sp);

    // ---- staff acts for Alpha: rights request and the first-team choice
    const actFor = sp.getByRole('radiogroup', { name: L('en', 'room.staff.actFor') });
    await actFor.getByRole('radio', { name: TEAMS[0] }).click();
    await expect(sp.getByRole('status').filter({ hasText: L('en', 'room.actingFor', { team: TEAMS[0] }) })).toBeVisible();
    await submitRight(staff, 0);
    // Alpha's captain sees the request was made for the team.
    await expect(a.page.getByTestId('action-rights').getByRole('radio')).toHaveCount(0);
    await submitRight(b, 1);
    await sync(all);
    // Alpha holds "choose who bans first": staff (acting for Alpha) chooses.
    await expect.poll(() => turnOf(staff)).toBe('choice');
    await chooseTeam(staff, 0); // Alpha bans first
    await sync(all);
    await expect.poll(() => turnOf(staff)).toBe('select');
    await selectAndConfirm(staff);
    for (const p of all) await expect(remaining(p, 14)).toBeVisible();
    await actFor.getByRole('radio', { name: L('en', 'room.staff.actForNone') }).click();
    await expect.poll(() => turnOf(staff)).toBeNull();

    // ---- pause / resume
    await sync(all);
    const actor = (await turnOf(a)) ? a : b;
    await expect.poll(() => turnOf(actor)).toBe('select');
    await sp.getByRole('button', { name: `⏸ ${L('en', 'room.staff.pause')}` }).click();
    for (const p of [a, b]) await expect(p.page.getByText(L('en', 'room.pausedByStaff'))).toBeVisible();
    await expect(actor.page.getByTestId('select-prompt')).toHaveCount(0);
    await sp.getByRole('button', { name: `▶ ${L('en', 'room.staff.resume')}` }).click();
    for (const p of [a, b]) await expect(p.page.getByText(L('en', 'room.pausedByStaff'))).toHaveCount(0);
    await expect(actor.page.getByTestId('select-prompt')).toBeVisible();

    // ---- remove Rex
    await sp.getByRole('button', { name: L('en', 'room.staff.participants'), exact: true }).click();
    const peopleDlg = sp.getByRole('dialog', { name: L('en', 'room.staff.participants') });
    await peopleDlg.getByRole('button', { name: L('en', 'room.members.actionsFor', { name: 'Rex' }) }).click();
    await sp.getByRole('dialog', { name: 'Rex' }).getByRole('button', { name: L('en', 'room.members.remove') }).click();
    await sp.getByRole('dialog', { name: L('en', 'room.members.removeTitle', { name: 'Rex' }) }).getByRole('button', { name: L('en', 'room.members.remove') }).click();
    await expect(rex.page.getByRole('heading', { name: L('en', 'room.removed.title') })).toBeVisible();
    await expect(peopleDlg.getByText('Rex', { exact: true })).toHaveCount(0);
    await peopleDlg.getByRole('button', { name: L('en', 'btn.close') }).click();
    await expect(sp.getByRole('dialog')).toHaveCount(0);
    const live = [staff, a, b];

    // ---- a few more steps, then restart from the beginning
    await step(live);
    await step(live);
    for (const p of live) await expect(remaining(p, 12)).toBeVisible();
    await sp.getByRole('button', { name: `⟲ ${L('en', 'room.staff.restart')}` }).click();
    const restart = sp.getByRole('dialog', { name: L('en', 'room.staff.restartTitle') });
    const restartBtn = restart.getByRole('button', { name: L('en', 'room.staff.restart') });
    await expect(restartBtn).toBeDisabled();
    await restart.getByRole('textbox').fill(L('en', 'room.staff.restartWord'));
    await restartBtn.click();
    for (const p of live) await expect(remaining(p, 15)).toBeVisible();
    await expectStatus(live, 'drafting');
    await sync(live);
    await expect.poll(() => turnOf(a)).toBe('rights');
    await expect.poll(() => turnOf(b)).toBe('rights');

    // ---- the whole draft, then a staff override of set 1
    await runDraft(live, { rightFor: (p) => (p === a ? 0 : 1) });
    await expectStatus(live, 'complete');
    // The final-result window opens by itself for staff; close it to use the staff tools first.
    const finalizeWin = sp.getByTestId('finalize-confirm-dialog');
    await expect(finalizeWin).toBeVisible();
    await finalizeWin.getByRole('button', { name: L('en', 'room.actionModal.peek'), exact: true }).click();
    await sp.getByRole('button', { name: `✎ ${L('en', 'room.staff.override')}` }).click();
    const ov = sp.getByRole('dialog', { name: L('en', 'room.staff.override') });
    await ov.getByRole('combobox').nth(1).selectOption({ index: 1 });
    const newKiller = (await ov.getByRole('combobox').nth(1).locator('option:checked').textContent())!.trim();
    await ov.getByRole('radio', { name: TEAMS[1] }).check();
    await ov.getByRole('button', { name: L('en', 'room.staff.overrideApply') }).click();
    await expect(ov).toHaveCount(0);
    const setsA = a.page.getByRole('region', { name: L('en', 'room.sets') });
    await expect(setsA.getByText(L('en', 'room.set.overridden'))).toBeVisible();
    await expect(setsA.getByRole('listitem').first()).toContainText(newKiller);

    // ---- staff finalizes (captains cannot)
    await expect(a.page.getByRole('button', { name: L('en', 'room.finalize.button') })).toHaveCount(0);
    await expect(a.page.getByText(L('en', 'room.finalize.staffMust'), { exact: true })).toBeVisible();
    await confirmFinalize(staff);
    await expectStatus(live, 'finalized');
    for (const p of live) await expect(p.page.getByText(`✓ ${L('en', 'room.finalize.done')}`).first()).toBeVisible();
    const href = await resultHref(staff);
    const r = await staff.ctx.newPage();
    await r.goto(href);
    await expect(r.getByRole('heading', { level: 1, name: 'E2E staffed' })).toBeVisible();
    await expect(r.getByRole('region', { name: L('en', 'room.sets') }).getByText(L('en', 'room.set.overridden'))).toBeVisible();
    await expectNoRawKeys(r);
  } finally {
    await closeAll(people);
  }
});
