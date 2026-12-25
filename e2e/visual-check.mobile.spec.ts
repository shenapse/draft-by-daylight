// Phone viewport (the `mobile` project): long map names stay whole in the map draft's confirm button,
// in the sets list, the killer pool and the timeline, on the result page and in the shared image. The sets of the last two
// show the killer alone, without the map's picture. MAP_SHOTS=<dir> also keeps screenshots and the PNGs there.
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import {
  applied,
  claimCaptain,
  closeAll,
  confirmFinalize,
  createRoom,
  expectNoHorizontalOverflow,
  expectNoRawKeys,
  expectStatus,
  joinAs,
  L,
  resultHref,
  revision,
  selectAndConfirm,
  setReady,
  sync,
  type Lang,
  type Person,
} from './helpers';
import type { Roster } from '../packages/core/src/roster';

const roster = JSON.parse(readFileSync(new URL('../packages/core/src/roster.json', import.meta.url), 'utf8')) as Roster;
const nameIn = (lang: Lang, x: { name: string; ja?: string | null }) => (lang === 'ja' ? (x.ja ?? x.name) : x.name);

const SHOTS = process.env.MAP_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), animations: 'disabled' });
};

/** The whole label is drawn inside the button, and the button is on screen and big enough to tap. */
async function expectLabelFits(button: Locator, label: string) {
  await expect(button).toHaveText(label);
  await expect(button).toBeInViewport({ ratio: 1 });
  const { box, text } = await button.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const edges = (r: DOMRect) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    return { box: edges(el.getBoundingClientRect()), text: edges(range.getBoundingClientRect()) };
  });
  expect(text.left, 'label left').toBeGreaterThanOrEqual(box.left);
  expect(text.right, 'label right').toBeLessThanOrEqual(box.right);
  expect(text.top, 'label top').toBeGreaterThanOrEqual(box.top);
  expect(text.bottom, 'label bottom').toBeLessThanOrEqual(box.bottom);
  expect(box.bottom - box.top, 'tap height').toBeGreaterThanOrEqual(44);
}

/** The whole map name is drawn inside its card, with nothing cut by the element or the card. */
async function expectMapWhole(card: Locator, map: string, what: string) {
  const text = card.getByText(map, { exact: true });
  await expect(text, what).toBeVisible();
  const cut = await text.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const drawn = range.getBoundingClientRect();
    const box = el.closest('li, [role=radio]')!.getBoundingClientRect();
    const style = getComputedStyle(el);
    return {
      ellipsis: style.textOverflow === 'ellipsis' || style.webkitLineClamp !== 'none',
      x: el.scrollWidth > el.clientWidth || drawn.left < box.left || drawn.right > box.right,
      y: el.scrollHeight > el.clientHeight || drawn.top < box.top || drawn.bottom > box.bottom,
    };
  });
  expect(cut, `${what}: ${map}`).toEqual({ ellipsis: false, x: false, y: false });
}

/** Keeps what is drawn on a canvas, texts in `window.canvasTexts` and picture URLs in `window.canvasImages`: the only way to read the PNG. */
const recordCanvas = () => {
  const texts: string[] = [];
  const images: string[] = [];
  Object.assign(window, { canvasTexts: texts, canvasImages: images });
  const { fillText, drawImage } = CanvasRenderingContext2D.prototype;
  CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
    if (args[0] instanceof HTMLImageElement) images.push(new URL(args[0].src).pathname);
    (drawImage as (...a: unknown[]) => void).apply(this, args);
  } as typeof drawImage;
  CanvasRenderingContext2D.prototype.fillText = function (...args) {
    texts.push(args[0]);
    fillText.apply(this, args);
  };
};
const squash = (s: string) => s.replace(/\s/g, '');

for (const lang of ['ja', 'en'] as const) {
  test(`phone: long map names stay whole from the draft to the shared image (${lang})`, async ({ browser, request }) => {
    test.setTimeout(120_000);
    const maps = [...roster.maps].sort((x, y) => nameIn(lang, y).length - nameIn(lang, x).length).slice(0, 9);
    const mapName = (i: number) => nameIn(lang, maps[i]!);
    const killer = (id: string) => nameIn(lang, roster.killers.find((k) => k.id === id)!);
    const room = await createRoom(
      request,
      { title: lang === 'ja' ? 'マップドラフト' : 'Map draft', mode: 'staffed' },
      {
        schemaVersion: 1,
        name: 'Maps',
        pool: ['the-nurse', 'the-blight', 'the-spirit', 'the-oni'],
        killerMaps: { 'the-nurse': maps.map((m) => m.id), 'the-blight': maps.slice(0, 3).map((m) => m.id) },
        mapDraft: { timing: 'afterKillers', byCount: { 3: { type: 'picker' }, 9: { type: 'veto', first: 'opponent', bans: 1, pick: 'picker' } } },
        setCount: 2,
        sides: [{ type: 'picker' }, { type: 'opponent' }],
        timer: { defaultSec: null },
        blocks: [{ type: 'phase', id: 'p1', first: { type: 'team', team: 'team1' }, steps: [{ type: 'pick', actor: 'first' }, { type: 'pick', actor: 'second' }] }],
      },
    );
    const people: Person[] = [];
    try {
      const opts = { lang, context: { ...devices['Pixel 7'], deviceScaleFactor: 1, reducedMotion: 'reduce' as const } };
      const staff = await joinAs(browser, room.links.manage, 'Stella', opts);
      people.push(staff);
      const a = await joinAs(browser, room.links.team1!, 'Aki', opts);
      people.push(a);
      const b = await joinAs(browser, room.links.team2!, 'Bo', opts);
      people.push(b);
      // Bravo's phone is a small one.
      await b.page.setViewportSize({ width: 375, height: 667 });
      await claimCaptain(a);
      await claimCaptain(b);
      await setReady(a);
      await setReady(b);
      await expectStatus(people, 'drafting');
      await selectAndConfirm(a, killer('the-nurse'));
      await sync(people);
      await selectAndConfirm(b, killer('the-blight'));
      await sync(people);

      // ---- the confirm button names the whole map
      const turns = [
        { who: b, map: 0, label: L(lang, 'room.map.confirmBan', { map: mapName(0) }), name: 'ban' },
        { who: a, map: 1, label: L(lang, 'room.map.confirmPick', { map: mapName(1), set: 1 }), name: 'pick' },
        { who: b, map: 0, label: L(lang, 'room.map.confirmPick', { map: mapName(0), set: 2 }), name: 'pick2' },
      ];
      for (const { who, map, label, name } of turns) {
        const option = who.page.getByTestId('action-map').getByRole('radio').nth(map);
        await option.tap();
        const confirm = who.page.getByTestId('confirm-map');
        await expectLabelFits(confirm, label);
        await expectMapWhole(option, mapName(map), name);
        await expectNoHorizontalOverflow(who.page, name);
        await shot(who.page, `${lang}-${name}`);
        const rev = await revision(who);
        await confirm.tap();
        await applied(who, rev);
        await sync(people);

        // ---- the sets list under the draft, once set 1 has its map and set 2 is still open
        if (name !== 'pick') continue;
        await staff.page.setViewportSize({ width: 1366, height: 768 });
        await b.page.getByTestId('action-prompt-peek').tap(); // the turn's dialog covers the list
        for (const [device, { page }] of [['412', a], ['375', b], ['desktop', staff]] as const) {
          const sets = page.getByRole('region', { name: L(lang, 'room.sets'), exact: true });
          await sets.scrollIntoViewIfNeeded();
          await expectMapWhole(sets.getByRole('listitem').first(), mapName(1), `sets list ${device}`);
          await expectMapWhole(sets.getByRole('listitem').nth(1), L(lang, 'room.set.mapTbd'), `sets list ${device}`);
          await expectNoHorizontalOverflow(page, `sets list ${device}`);
          await shot(page, `${lang}-sets-${device}`);
          // The pool lists all maps, the timeline the ones banned and picked.
          const tiles = page.getByRole('list', { name: L(lang, 'room.pool.label') }).getByRole('listitem');
          const tile = tiles.filter({ hasText: killer('the-nurse') });
          for (const i of maps.keys()) await expectMapWhole(tile, mapName(i), `pool ${device}`);
          const steps = page.getByTestId('sequence').getByRole('listitem').filter({ has: page.getByTestId('timeline-map') });
          for (const i of [0, 1]) await expectMapWhole(steps.nth(i), mapName(i), `timeline ${device}`);
          await tile.scrollIntoViewIfNeeded();
          await shot(page, `${lang}-pool-${device}`);
        }
        // The narrowest phones scroll the list sideways; the name still wraps.
        await b.page.setViewportSize({ width: 320, height: 568 });
        const narrow = b.page.getByRole('region', { name: L(lang, 'room.sets'), exact: true });
        await narrow.scrollIntoViewIfNeeded();
        await expectMapWhole(narrow.getByRole('listitem').first(), mapName(1), 'sets list 320');
        await expectNoHorizontalOverflow(b.page, 'sets list 320');
        await shot(b.page, `${lang}-sets-320`);
        await b.page.setViewportSize({ width: 375, height: 667 });
        await b.page.getByTestId('action-prompt-open').tap();
      }
      await expectStatus(people, 'complete');
      await confirmFinalize(staff);
      await expectStatus(people, 'finalized');

      // ---- the result page's set cards
      const { page } = b;
      await page.addInitScript(recordCanvas);
      await page.goto(await resultHref(staff));
      const cards = page.getByRole('region', { name: L(lang, 'room.sets'), exact: true }).getByRole('listitem');
      const picked = [mapName(1), mapName(0)];
      for (const [i, map] of picked.entries()) {
        await expectMapWhole(cards.nth(i), map, 'result card');
      }
      const killers = ['the-nurse', 'the-blight'].map((id) => roster.killers.find((k) => k.id === id)!);
      for (const [i, k] of killers.entries()) {
        const art = cards.nth(i).locator('img');
        await expect(art, 'the killer is the only picture').toHaveCount(1);
        await expect(art).toHaveAttribute('src', k.portrait!);
      }
      const resultTile = page.getByTestId('result-pool').getByRole('listitem').filter({ hasText: killer('the-nurse') });
      for (const i of maps.keys()) await expectMapWhole(resultTile, mapName(i), 'result pool');
      const resultSteps = page.getByTestId('result-timeline-mobile').getByTestId('timeline-map');
      await expect(resultSteps).toHaveText([0, 1, 0].map((i) => new RegExp(`${mapName(i)}$`)));
      await expectNoHorizontalOverflow(page, 'result');
      await expectNoRawKeys(page);
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `${lang}-result-full.png`), fullPage: true });
      await cards.first().scrollIntoViewIfNeeded();
      await shot(page, `${lang}-result`);

      // ---- the shared image, as it comes and with the log
      await page.getByTestId('share-image').first().tap();
      const dialog = page.getByRole('dialog');
      const save = dialog.getByTestId('share-image-download');
      const saveImage = async (name: string) => {
        await expect(save).toBeEnabled();
        await expect(dialog.getByTestId('share-image-preview')).toHaveAttribute('aria-busy', 'false');
        await shot(page, `${lang}-share-${name}`);
        const download = page.waitForEvent('download');
        await save.tap();
        const file = await download;
        expect(await file.failure()).toBeNull();
        if (SHOTS) await file.saveAs(join(SHOTS, `${lang}-${name}.png`));
      };
      await saveImage('default');
      const drawn = squash((await page.evaluate(() => (window as unknown as { canvasTexts: string[] }).canvasTexts)).join(''));
      for (const i of maps.keys()) expect(drawn, 'map name in the image').toContain(squash(mapName(i)));
      const images = await page.evaluate(() => (window as unknown as { canvasImages: string[] }).canvasImages);
      for (const k of killers) expect(images, 'killer portrait in the image').toContain(k.portrait);
      expect(images.filter((src) => roster.maps.some((m) => m.image === src)), 'map pictures in the image').toEqual([]);
      await dialog.getByRole('checkbox', { name: L(lang, 'result.image.log') }).check();
      await saveImage('log');
    } finally {
      await closeAll(people);
    }
  });
}
