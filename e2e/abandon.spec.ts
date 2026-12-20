// Abandoning a draft: in a self-service room one captain asks and the other agrees; in a staffed
// room staff abandon directly. An abandoned room has no result and offers a new room with its rules.
import { expect, test } from '@playwright/test';
import {
  claimCaptain,
  closeAll,
  createRoom,
  expectNoRawKeys,
  expectStatus,
  L,
  joinAs,
  linkPath,
  newPerson,
  setReady,
  step,
  type Person,
} from './helpers';

const TEAMS: [string, string] = ['Alpha', 'Bravo'];

test('self-service: a captain asks to abandon, the other declines, then agrees', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E abandon', teamNames: TEAMS });
  const people: Person[] = [];
  try {
    const a = await joinAs(browser, room.links.team1!, 'Aki');
    const b = await joinAs(browser, room.links.team2!, 'Bo');
    people.push(a, b);
    await claimCaptain(a);
    await claimCaptain(b);
    await setReady(a);
    await setReady(b);
    await expectStatus([a, b], 'drafting');
    await step([a, b]);

    const ask = async (p: Person) => {
      await p.page.getByRole('button', { name: `✕ ${L('en', 'room.abandon.request')}` }).click();
      const dlg = p.page.getByRole('dialog', { name: L('en', 'room.abandon.requestTitle') });
      await expect(dlg.getByText(L('en', 'room.abandon.requestBody'))).toBeVisible();
      await dlg.getByRole('button', { name: L('en', 'room.abandon.request'), exact: true }).click();
      await expect(p.page.getByRole('dialog')).toHaveCount(0);
    };
    const banner = (p: Person) => p.page.getByRole('alert').filter({ hasText: L('en', 'room.abandon.requested', { team: TEAMS[0] }) });

    // ---- ask, the other captain keeps drafting
    await ask(a);
    await expect(banner(a).getByText(L('en', 'room.abandon.waitingOpponent'))).toBeVisible();
    await expect(a.page.getByRole('button', { name: `✕ ${L('en', 'room.abandon.request')}` })).toHaveCount(0);
    await expect(banner(b)).toBeVisible();
    await expectNoRawKeys(b.page);
    await b.page.getByRole('button', { name: L('en', 'room.abandon.decline'), exact: true }).click();
    await expect(banner(a)).toHaveCount(0);
    await expectStatus([a, b], 'drafting');

    // ---- ask again; the other captain agrees and confirms
    await ask(a);
    await b.page.getByRole('button', { name: L('en', 'room.abandon.agree'), exact: true }).click();
    const agree = b.page.getByRole('dialog', { name: L('en', 'room.abandon.agreeTitle') });
    await agree.getByRole('button', { name: L('en', 'room.abandon.agree'), exact: true }).click();
    await expectStatus([a, b], 'abandoned');
    for (const p of [a, b]) {
      await expect(p.page.getByText(`✕ ${L('en', 'room.top.abandoned')}`)).toBeVisible();
      await expect(p.page.getByText(`✕ ${L('en', 'room.abandon.done')}`)).toBeVisible();
      await expect(p.page.locator('a[href*="/result/"]')).toHaveCount(0);
      await expect(p.page.getByRole('alert')).toHaveCount(0);
      await expect(p.page.getByTestId('select-prompt')).toHaveCount(0);
      await expect(p.page.getByTestId('confirm-select')).toHaveCount(0);
      await expectNoRawKeys(p.page);
    }
    await a.page.getByRole('button', { name: L('en', 'room.history'), exact: true }).click();
    const history = a.page.getByRole('dialog', { name: L('en', 'room.history') });
    await expect(history.getByText(L('en', 'history.abandonDeclined', { team: TEAMS[1] }))).toBeVisible();
    await expect(history.getByText(L('en', 'history.abandoned.agreed', { requester: TEAMS[0], approver: TEAMS[1] }))).toBeVisible();
    await history.getByRole('button', { name: L('en', 'btn.close') }).click();

    // ---- a reload still shows the abandoned room
    await b.page.reload();
    await expectStatus([b], 'abandoned');

    // ---- the invitation no longer admits anyone; those who joined can still look in
    const late = await newPerson(browser, 'Late');
    people.push(late);
    await late.page.goto(linkPath(room.links.team1!));
    await expect(late.page.getByText(L('en', 'room.join.status.abandoned'))).toBeVisible();
    await expect(late.page.getByTestId('join-closed')).toHaveText(L('en', 'room.join.closed'));
    await expect(late.page.getByLabel(L('en', 'room.join.name'))).toHaveCount(0);
    await expect(late.page.getByRole('button', { name: L('en', 'room.join.submit'), exact: true })).toHaveCount(0);
    await b.page.goto(linkPath(room.links.team2!));
    await expect(b.page.getByRole('button', { name: L('en', 'room.join.asNew'), exact: true })).toHaveCount(0);
    await b.page.getByRole('button', { name: L('en', 'room.join.continue'), exact: true }).click();
    await expectStatus([b], 'abandoned');

    // ---- a new room with the same settings and rules
    await a.page.getByRole('button', { name: L('en', 'room.abandon.newRoom'), exact: true }).click();
    await a.page.waitForURL(/\/new$/);
    await expect(a.page.getByLabel(L('en', 'editor.room.roomTitle'))).toHaveValue('E2E abandon');
    await expect(a.page.getByLabel(L('en', 'editor.room.team2'))).toHaveValue(TEAMS[1]);
    // The state is consumed: a reload keeps the draft without loading it again.
    await a.page.getByLabel(L('en', 'editor.room.roomTitle')).fill('E2E abandon, take 2');
    // The editor saves its draft shortly after an edit.
    await expect.poll(() => a.page.evaluate(() => Object.values(sessionStorage).some((v) => v.includes('take 2')))).toBe(true);
    await a.page.reload();
    await expect(a.page.getByLabel(L('en', 'editor.room.roomTitle'))).toHaveValue('E2E abandon, take 2');
  } finally {
    await closeAll(people);
  }
});

test('staffed: staff abandon after typing the confirmation word; captains cannot ask', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E staffed abandon', teamNames: TEAMS, mode: 'staffed', startMode: 'auto' });
  const people: Person[] = [];
  try {
    const staff = await joinAs(browser, room.links.manage, 'Stella Staff');
    const a = await joinAs(browser, room.links.team1!, 'Aki');
    const b = await joinAs(browser, room.links.team2!, 'Bo');
    people.push(staff, a, b);
    await claimCaptain(a);
    await claimCaptain(b);
    await setReady(a);
    await setReady(b);
    await expectStatus([staff, a, b], 'drafting');
    await step([a, b]);
    await expect(a.page.getByRole('button', { name: `✕ ${L('en', 'room.abandon.request')}` })).toHaveCount(0);

    await staff.page.getByRole('button', { name: `✕ ${L('en', 'room.staff.abandon')}` }).click();
    const dlg = staff.page.getByRole('dialog', { name: L('en', 'room.staff.abandonTitle') });
    const go = dlg.getByRole('button', { name: L('en', 'room.staff.abandon'), exact: true });
    await expect(go).toBeDisabled();
    await dlg.getByRole('textbox').fill(L('en', 'room.staff.abandonWord'));
    await go.click();
    await expectStatus([staff, a, b], 'abandoned');
    await expect(staff.page.getByRole('button', { name: `✕ ${L('en', 'room.staff.abandon')}` })).toHaveCount(0);
    await expect(staff.page.getByRole('button', { name: `⟲ ${L('en', 'room.staff.restart')}` })).toHaveCount(0);
    await a.page.getByRole('button', { name: L('en', 'room.history'), exact: true }).click();
    await expect(a.page.getByRole('dialog', { name: L('en', 'room.history') }).getByText(L('en', 'history.abandoned.staff'))).toBeVisible();
  } finally {
    await closeAll(people);
  }
});
