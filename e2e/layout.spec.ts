// The live draft fits one desktop screen: no page scrolling at 1366×768 or 1920×1080, for staff
// and captains (English and Japanese), from the first step to the finalized result, with the action
// sequence hidden (the default), as team lanes and as a portrait strip.
import { expect, test } from '@playwright/test';
import {
  claimCaptain,
  closeAll,
  confirmFinalize,
  createRoom,
  expectNoPageScroll,
  expectStatus,
  joinAs,
  runDraft,
  setReady,
  step,
  type Person,
} from './helpers';

const SIZES = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];

async function checkAll(people: Person[], label: string) {
  for (const size of SIZES) {
    for (const p of people) {
      await p.page.setViewportSize(size);
      await expectNoPageScroll(p.page, `${label} · ${p.name} (${p.lang}) · ${size.width}×${size.height}`);
    }
  }
  for (const p of people) await p.page.setViewportSize(SIZES[0]!);
}

async function pickSeqView(p: Person, view: 'lanes' | 'icons') {
  await p.page.getByTestId('seq-view').selectOption(view);
  await expect(p.page.getByTestId('sequence')).toHaveAttribute('data-view', view);
}

test('live draft has no page scroll at 1366×768 and 1920×1080', async ({ browser, request }) => {
  test.setTimeout(120_000);
  // Long names stress the header and team panels.
  const room = await createRoom(request, {
    title: 'E2E layout — a fairly long room title for the header to truncate',
    teamNames: ['Alpha Wolves Esports Academy', 'ブラボー・オウルズ・ゲーミング'],
    mode: 'staffed',
    startMode: 'auto',
  });
  const people: Person[] = [];
  try {
    const staff = await joinAs(browser, room.links.manage, 'Stella Staff');
    const a = await joinAs(browser, room.links.team1!, 'Aki the Captain');
    const mate = await joinAs(browser, room.links.team1!, 'Mika');
    const b = await joinAs(browser, room.links.team2!, 'ベン', { lang: 'ja' });
    people.push(staff, a, mate, b);
    await claimCaptain(a);
    await claimCaptain(b);
    await setReady(a);
    await setReady(b);
    const live = [staff, a, mate, b];
    await expectStatus(live, 'drafting');
    // The action sequence is hidden by default. Each viewer can pick team lanes or portraits;
    // cover both opt-in views and the default in the same room.
    for (const p of live) {
      await expect(p.page.getByTestId('seq-view')).toHaveValue('off');
      await expect(p.page.getByTestId('sequence')).toHaveCount(0);
    }
    await pickSeqView(staff, 'lanes');
    await pickSeqView(a, 'icons');
    await pickSeqView(b, 'lanes');
    await checkAll(live, 'rights');

    const rightFor = (p: Person) => (p === a ? 0 : 1) as 0 | 1;
    for (let i = 0; i < 8; i++) await step(live, { rightFor });
    await checkAll(live, 'bans');

    await runDraft(live, { rightFor });
    await expectStatus(live, 'complete');
    await checkAll(live, 'complete');

    await confirmFinalize(staff);
    await expectStatus(live, 'finalized');
    await checkAll(live, 'finalized');
  } finally {
    await closeAll(people);
  }
});
