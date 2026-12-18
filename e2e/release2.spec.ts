// Release 2 in the live room: the coin toss reveal and its confirmation, notification sounds, and the service
// administrator closing a room (through the console's local-development mount, which needs
// ADMIN_DEV_NO_ACCESS=1 in apps/worker/.dev.vars as in .dev.vars.example).
import { expect, test, type Page } from '@playwright/test';
import { claimCaptain, closeAll, createRoom, expectNoRawKeys, join, joinAs, L, newPerson, screen, setReady, type Person } from './helpers';

/** The draft opens with a coin toss for who goes first. */
const tossFirst = {
  schemaVersion: 1,
  name: 'Toss first',
  pool: ['the-blight', 'the-nurse', 'the-oni', 'the-spirit', 'the-wraith', 'the-doctor'],
  killerMaps: {},
  setCount: 2,
  sides: [{ type: 'picker' }, { type: 'picker' }],
  timer: { defaultSec: null },
  blocks: [
    {
      type: 'phase',
      id: 'p',
      first: { type: 'toss' },
      steps: [
        { type: 'ban', actor: 'first' },
        { type: 'ban', actor: 'second' },
        { type: 'pick', actor: 'first' },
        { type: 'pick', actor: 'second' },
      ],
    },
  ],
};

/** Replace Web Audio with a counter of notes played (window.__notes). */
async function fakeAudio(p: Person) {
  await p.ctx.addInitScript(() => {
    const w = window as unknown as { __notes: number; AudioContext: unknown };
    w.__notes = 0;
    const node = () => ({ connect: (n: unknown) => n });
    w.AudioContext = class {
      state = 'running';
      currentTime = 0;
      destination = {};
      resume() {
        return Promise.resolve();
      }
      createOscillator() {
        w.__notes++;
        return { ...node(), type: 'sine', frequency: { value: 0 }, start() {}, stop() {} };
      }
      createGain() {
        return { ...node(), gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } };
      }
    };
  });
}
const notes = (page: Page) => page.evaluate(() => (window as unknown as { __notes: number }).__notes);

test('opening coin toss: everyone sees who gets what, both captains confirm; sounds play only where switched on', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E toss room' }, tossFirst);
  const people: Person[] = [];
  try {
    const a = await newPerson(browser, 'Aki');
    const b = await newPerson(browser, 'Bo', { lang: 'ja' });
    people.push(a, b);
    await fakeAudio(a);
    await fakeAudio(b);
    await join(a, room.links.team1!);
    await join(b, room.links.team2!);

    // Sounds start off; switching them on plays a short preview.
    const toggleA = a.page.getByTestId('sound-toggle');
    await expect(toggleA).toHaveAttribute('aria-pressed', 'false');
    await toggleA.click();
    await expect(toggleA).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => notes(a.page)).toBeGreaterThan(0);
    const before = await notes(a.page);

    await claimCaptain(a);
    await claimCaptain(b);
    await setReady(a);
    await setReady(b);

    // Both see the same toss result, as soon as the draft starts.
    const revealA = a.page.getByTestId('toss-reveal');
    const revealB = b.page.getByTestId('toss-reveal');
    await expect(revealA).toBeVisible();
    await expect(revealB).toBeVisible();
    const winner = (await revealA.getAttribute('data-winner')) as 'team1' | 'team2';
    const loser = winner === 'team1' ? 'team2' : 'team1';
    await expect(revealB).toHaveAttribute('data-winner', winner);
    await expect(revealA.getByText(winner === 'team1' ? 'Alpha' : 'Bravo').first()).toBeVisible();
    await expect(revealB.getByText(L('ja', 'room.toss.wins'))).toBeVisible();
    // What each team gets: the winner bans first, the other team second.
    const phase = { phase: L('en', 'room.phaseN', { n: 1 }) };
    await expect(revealA.getByTestId(`toss-outcome-${winner}`)).toContainText(L('en', 'room.right.goFirst.ban', phase));
    await expect(revealA.getByTestId(`toss-outcome-${loser}`)).toContainText(L('en', 'room.right.goSecond.ban', phase));
    await expectNoRawKeys(b.page);

    // A's browser played the toss (and turn) sounds; B never switched sounds on.
    await expect.poll(() => notes(a.page)).toBeGreaterThan(before);
    expect(await notes(b.page)).toBe(0);

    // Each captain confirms only for their own team; the draft waits for both.
    await expect(revealA.getByRole('button')).toHaveCount(1);
    await expect(revealA.getByTestId('confirm-toss-team1')).toBeVisible();
    await expect(revealB.getByTestId('confirm-toss-team2')).toBeVisible();
    await expect(a.page.getByTestId('confirm-select')).toHaveCount(0);
    await expect(b.page.getByTestId('confirm-select')).toHaveCount(0);
    await revealA.getByTestId('confirm-toss-team1').click();
    await expect(revealB.getByTestId('toss-outcome-team1')).toHaveAttribute('data-confirmed', 'true');
    await expect(revealB).toBeVisible();

    // The preference survives a reload; the waiting toss is shown again, landed, still confirmed by A.
    await a.page.reload();
    await expect(screen(a)).toBeVisible();
    await expect(a.page.getByTestId('sound-toggle')).toHaveAttribute('aria-pressed', 'true');
    await expect(revealA).toBeVisible();
    await expect(revealA.getByTestId('toss-outcome-team1')).toHaveAttribute('data-confirmed', 'true');
    await expect(revealA.getByRole('button')).toHaveCount(0);

    await revealB.getByTestId('confirm-toss-team2').click();
    await expect(revealA).toHaveCount(0);
    await expect(revealB).toHaveCount(0);
    const first = winner === 'team1' ? a : b;
    await expect(first.page.getByTestId('confirm-select')).toBeVisible();
  } finally {
    await closeAll(people);
  }
});

test('the service administrator closes a room: participants are told, the room is gone', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'E2E admin close' });
  const people: Person[] = [];
  try {
    const a = await joinAs(browser, room.links.team1!, 'Aki');
    people.push(a);
    const admin = await newPerson(browser, 'admin');
    people.push(admin);
    await admin.page.goto('/api/dev-admin');
    await expect(admin.page.getByRole('heading', { name: 'Usage overview' })).toBeVisible();

    // Find the room from one of its links.
    await admin.page.getByRole('link', { name: 'Rooms', exact: true }).click();
    await admin.page.getByLabel('Find a room').fill(room.links.team1!);
    await admin.page.getByRole('button', { name: 'Open' }).click();
    await expect(admin.page.getByRole('heading', { name: 'Room: E2E admin close' })).toBeVisible();
    await expect(admin.page.getByText('1 team member, 1 connected now')).toBeVisible();

    await admin.page.getByRole('button', { name: 'Close room' }).click();
    await expect(admin.page.getByRole('status')).toContainText('was closed');

    await expect(a.page.getByRole('heading', { name: L('en', 'room.closed.title') })).toBeVisible();
    await a.page.reload();
    await expect(a.page.getByText(L('en', 'room.noSession.title')).or(a.page.getByText(L('en', 'room.unauthorized.title')))).toBeVisible();
  } finally {
    await closeAll(people);
  }
});
