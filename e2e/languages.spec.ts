// English and Japanese side by side: one captain in each language sees the same room state, and no
// page shows an untranslated key.
import { expect, test, type Page } from '@playwright/test';
import {
  claimCaptain,
  closeAll,
  confirmFinalize,
  createRoom,
  expectNoRawKeys,
  expectStatus,
  joinAs,
  L,
  linkPath,
  newPerson,
  remaining,
  resultHref,
  revision,
  runDraft,
  setReady,
  step,
  sync,
  type Lang,
  type Person,
} from './helpers';

/** Opens the Members (when present), History and Rules drawers, checking each for raw keys. */
async function checkDrawers(page: Page, lang: Lang) {
  for (const key of ['room.members', 'room.history', 'room.rules'] as const) {
    const btn = page.getByRole('button', { name: L(lang, key), exact: true });
    if (key === 'room.members' && (await btn.count()) === 0) continue;
    await btn.click();
    const drawer = page.getByRole('dialog', { name: L(lang, key) });
    await expect(drawer).toBeVisible();
    await expectNoRawKeys(page);
    await drawer.getByRole('button', { name: L(lang, 'btn.close') }).click();
    await expect(drawer).toHaveCount(0);
  }
}

test('Japanese and English captains share one room; no raw i18n keys anywhere', async ({ browser, request }) => {
  test.setTimeout(120_000);
  const room = await createRoom(request, { title: 'E2E languages', teamNames: ['Alpha', 'ブラボー'] });
  const people: Person[] = [];
  try {
    // ---- static pages in both languages
    for (const lang of ['ja', 'en'] as const) {
      const v = await newPerson(browser, `visitor-${lang}`, { lang });
      people.push(v);
      await v.page.goto('/');
      await expect(v.page.locator('html')).toHaveAttribute('lang', lang);
      await expect(v.page.getByRole('link', { name: L(lang, 'home.newRoom') }).first()).toBeVisible();
      await expectNoRawKeys(v.page);
      await v.page.goto('/new');
      await expect(v.page.getByLabel(L(lang, 'editor.room.roomTitle'))).toBeVisible();
      await expectNoRawKeys(v.page);
      // Join page (before entering a name) and an invalid link.
      await v.page.goto(linkPath(room.links.team1!));
      await expect(v.page.getByLabel(L(lang, 'room.join.name'))).toBeVisible();
      await expectNoRawKeys(v.page);
      await v.page.goto(`/r/${room.roomId}/join#t=${'0'.repeat(64)}`);
      await expect(v.page.getByRole('heading', { name: L(lang, 'room.join.invalid') })).toBeVisible();
      await expectNoRawKeys(v.page);
      await v.page.goto('/result/AAAAAAAAAAAAAAAAAAAAAA');
      await expect(v.page.getByRole('heading', { name: L(lang, 'result.notFound.title') })).toBeVisible();
      await expectNoRawKeys(v.page);
      await v.page.goto('/no-such-page');
      await expectNoRawKeys(v.page);
    }

    // ---- the room: Japanese captain for Alpha, English captain for ブラボー
    const ja = await joinAs(browser, room.links.team1!, 'あきら', { lang: 'ja' });
    const en = await joinAs(browser, room.links.team2!, 'Ben', { lang: 'en' });
    people.push(ja, en);
    for (const p of [ja, en]) await expectNoRawKeys(p.page);
    await claimCaptain(ja);
    await claimCaptain(en);
    // Each sees the other's captaincy in their own language.
    await expect(en.page.getByRole('region', { name: 'Alpha' }).getByRole('listitem').filter({ hasText: 'あきら' })).toContainText(L('en', 'room.captain'));
    await expect(ja.page.getByRole('region', { name: 'ブラボー' }).getByRole('listitem').filter({ hasText: 'Ben' })).toContainText(L('ja', 'room.captain'));
    await setReady(ja);
    await expect(en.page.getByRole('region', { name: 'Alpha' }).getByText(`✓ ${L('en', 'room.ready')}`)).toBeVisible();
    await checkDrawers(ja.page, 'ja');
    await setReady(en);
    await expectStatus([ja, en], 'drafting');
    for (const p of [ja, en]) await expectNoRawKeys(p.page);

    // ---- rights (no clash), the first-team choice and three bans
    const both = [ja, en];
    const rightFor = (p: Person) => (p === ja ? 0 : 1) as 0 | 1;
    for (let i = 0; i < 6; i++) await step(both, { rightFor });
    await sync(both);
    expect(await revision(ja)).toBe(await revision(en));
    for (const p of both) {
      await expect(remaining(p, 12)).toBeVisible();
      await expectNoRawKeys(p.page);
      await checkDrawers(p.page, p.lang);
    }
    // Same acting team and the same bans per team on both screens.
    const banCounts = async (p: Person) =>
      Promise.all(
        (['Alpha', 'ブラボー'] as const).map((team) =>
          p.page
            .getByRole('list', { name: L(p.lang, 'room.pool.label') })
            .getByRole('button', { name: new RegExp(L(p.lang, 'room.pool.bannedBy', { team })) })
            .count(),
        ),
      );
    const [jaBans, enBans] = await Promise.all([banCounts(ja), banCounts(en)]);
    expect(jaBans).toEqual(enBans);
    expect(jaBans[0]! + jaBans[1]!).toBe(3);
    // The Japanese UI shows Japanese killer names: no English "The …" names in the pool.
    const jaTiles = await ja.page.getByRole('list', { name: L('ja', 'room.pool.label') }).getByRole('button').allTextContents();
    const enTiles = await en.page.getByRole('list', { name: L('en', 'room.pool.label') }).getByRole('button').allTextContents();
    expect(jaTiles).toHaveLength(15);
    expect(enTiles).toHaveLength(15);
    expect(enTiles.filter((t) => /The /.test(t)).length).toBeGreaterThan(10);
    expect(jaTiles.filter((t) => /The /.test(t))).toEqual([]);

    // ---- finish, finalize and read the result in both languages
    await runDraft(both, { rightFor });
    for (const p of both) await expectNoRawKeys(p.page);
    await confirmFinalize(ja);
    await confirmFinalize(en);
    await expectStatus(both, 'finalized');
    for (const p of both) await expectNoRawKeys(p.page);
    const href = await resultHref(en);
    for (const p of both) {
      const r = await p.ctx.newPage();
      await r.goto(href);
      await expect(r.getByRole('heading', { name: L(p.lang, 'result.history') })).toBeVisible();
      await expectNoRawKeys(r);
      await r.close();
    }
  } finally {
    await closeAll(people);
  }
});
