// Captain loss: the acting captain's browser goes away; after the grace period a teammate claims
// captaincy, and the former captain comes back as an ordinary member.
import { expect, test } from '@playwright/test';
import { claimCaptain, closeAll, createRoom, expectStatus, joinAs, L, newPerson, screen, setReady, submitRight, sync, turnOf, type Person } from './helpers';

const GRACE_SEC = 15; // the minimum

test('captain loss: countdown, no early claim, claim after grace, former captain returns as member', async ({ browser, request }) => {
  test.setTimeout(90_000);
  const room = await createRoom(request, { title: 'E2E captain loss', captainGraceSec: GRACE_SEC });
  const people: Person[] = [];
  try {
    const a = await joinAs(browser, room.links.team1!, 'Aki');
    const mate = await joinAs(browser, room.links.team1!, 'Mika');
    const b = await joinAs(browser, room.links.team2!, 'Bo');
    people.push(a, mate, b);
    await claimCaptain(a);
    await claimCaptain(b);
    // A teammate cannot claim while the captain is connected.
    await expect(mate.page.getByRole('button', { name: L('en', 'room.claim') })).toHaveCount(0);
    await setReady(a);
    await setReady(b);
    await expectStatus([a, mate, b], 'drafting');
    await submitRight(b, 1);

    // Keep Aki's session to come back later, then close the browser.
    const state = await a.ctx.storageState();
    await a.ctx.close();
    people.splice(people.indexOf(a), 1);

    await expect(mate.page.getByText(L('en', 'room.captainAway'))).toBeVisible();
    const claim = mate.page.getByRole('button', { name: new RegExp(`^(${L('en', 'room.claimIn', { time: '\\d:\\d\\d' })}|${L('en', 'room.claim')})$`) });
    // Countdown, disabled until the grace period has elapsed.
    await expect(claim).toHaveText(new RegExp(L('en', 'room.claimIn', { time: '0:\\d\\d' })));
    await expect(claim).toBeDisabled();
    // Bravo sees the absent captain too (offline marker on Aki in the Members drawer).
    await b.page.getByRole('button', { name: L('en', 'room.members'), exact: true }).click();
    const bDrawer = b.page.getByRole('dialog', { name: L('en', 'room.members') });
    await expect(bDrawer.getByRole('region', { name: 'Alpha' }).getByText(L('en', 'room.offline'))).toBeVisible();

    // The only wait on the clock: the grace period itself.
    await expect(claim).toBeEnabled({ timeout: (GRACE_SEC + 10) * 1000 });
    await expect(claim).toHaveText(`♛ ${L('en', 'room.claim')}`);
    await claim.click();
    await expect(mate.page.getByText(L('en', 'room.me', { name: 'Mika', role: L('en', 'room.role.captain') }))).toBeVisible();
    await sync([mate, b]);
    // The new captain can act for the team (the rights request is still open for Alpha).
    await expect.poll(() => turnOf(mate)).toBe('rights');
    await expect(bDrawer.getByRole('region', { name: 'Alpha' }).getByRole('listitem').filter({ hasText: 'Mika' })).toContainText(L('en', 'room.captain'));

    // ---- the former captain returns with the stored session
    const back = await newPerson(browser, 'Aki', { context: { storageState: state } });
    people.push(back);
    await back.page.goto(`/r/${room.roomId}`);
    await expect(screen(back)).toHaveAttribute('data-status', 'drafting');
    await expect(back.page.getByText(L('en', 'room.me', { name: 'Aki', role: L('en', 'room.role.member') }))).toBeVisible();
    await sync([back, mate, b]);
    await expect.poll(() => turnOf(back)).toBeNull();
    await back.page.getByRole('button', { name: L('en', 'room.members'), exact: true }).click();
    const backDrawer = back.page.getByRole('dialog', { name: L('en', 'room.members') });
    await expect(backDrawer.getByRole('region', { name: 'Alpha' }).getByRole('listitem').filter({ hasText: 'Mika' })).toContainText(L('en', 'room.captain'));
    await expect(backDrawer.getByRole('region', { name: 'Alpha' }).getByRole('listitem').filter({ hasText: 'Aki' })).not.toContainText(L('en', 'room.captain'));
    await expect(back.page.getByRole('button', { name: L('en', 'room.claim') })).toHaveCount(0);
    // And the new captain finishes the request.
    await submitRight(mate, 0);
  } finally {
    await closeAll(people);
  }
});
