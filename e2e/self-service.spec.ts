// Self-service room from the editor to the shared result: creation through the real editor
// (Community Cup ruleset imported as JSON, Turnstile test widget), team invitations, captaincy,
// auto start, a rights clash, bans and picks, an approved undo, reload, finalization by both
// captains and the result page.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { RulesetFileSchema } from '../packages/core/src/ruleset';
import {
  chooseTeam,
  communityCupGroup,
  claimCaptain,
  closeAll,
  confirmFinalize,
  confirmToss,
  editorToolbar,
  expectNoHorizontalOverflow,
  expectNoRawKeys,
  expectStatus,
  L,
  Lre,
  joinAs,
  linkPath,
  newPerson,
  remaining,
  resultHref,
  runDraft,
  screen,
  selectAndConfirm,
  setReady,
  submitRight,
  sync,
  type Person,
} from './helpers';

const TITLE = 'E2E self-service cup';
const TEAMS = ['Alpha Wolves', 'Bravo Owls'] as const;
// Distinctive names, so their absence from the shared text means something.
const NAME_A = 'Quillon Marsh';
const NAME_B = 'Yevgenia Thorne';

test('self-service room: editor → captains → draft → undo → finalize → result', async ({ browser }) => {
  test.setTimeout(120_000);
  const people: Person[] = [];
  try {
    // ---- create through the editor
    const org = await newPerson(browser, 'organizer');
    people.push(org);
    await org.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    const ed = org.page;
    await ed.goto('/new');
    const chooser = ed.waitForEvent('filechooser');
    // The ruleset toolbar's import (the pool section has its own).
    await editorToolbar(ed).getByRole('button', { name: L('en', 'editor.import') }).click();
    await (await chooser).setFiles({ name: 'cc.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(communityCupGroup)) });
    await expect(ed.getByText(L('en', 'editor.import.rulesetOk', { name: communityCupGroup.name }))).toBeVisible();
    await ed.getByLabel(L('en', 'editor.room.roomTitle')).fill(TITLE);
    await ed.getByLabel(L('en', 'editor.room.team1')).fill(TEAMS[0]);
    await ed.getByLabel(L('en', 'editor.room.team2')).fill(TEAMS[1]);
    await ed.getByRole('radio', { name: new RegExp(`^${L('en', 'editor.room.selfService')}`) }).check();
    await expectNoRawKeys(ed);
    const create = ed.getByRole('button', { name: L('en', 'home.new.create'), exact: true });
    await create.scrollIntoViewIfNeeded();
    // Never blocked: pressed before the Turnstile test widget has a token, the room follows once it has.
    await expect(create).toBeEnabled();
    await create.click();
    await expect(ed.getByText(L('en', 'home.new.created'))).toBeVisible({ timeout: 30_000 });
    await expectNoRawKeys(ed);

    // ---- copy the invitations from the created view
    const copied: string[] = [];
    for (const team of TEAMS) {
      const input = ed.getByLabel(L('en', 'home.new.teamInvite', { team }));
      await input.locator('xpath=..').getByRole('button', { name: L('en', 'btn.copy') }).click();
      const text = await ed.evaluate(() => navigator.clipboard.readText());
      expect(text).toBe(await input.inputValue());
      expect(text).toMatch(/\/r\/[A-Za-z0-9_-]{22}\/join#/);
      copied.push(text);
    }

    // ---- captains join through their team invitations
    const a = await joinAs(browser, copied[0]!, NAME_A);
    const b = await joinAs(browser, copied[1]!, NAME_B);
    people.push(a, b);
    await a.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await expectNoRawKeys(a.page);
    await claimCaptain(a);
    await claimCaptain(b);
    await setReady(a);
    await expectStatus([a, b], 'lobby');
    await setReady(b);
    // Auto start once both captains are ready.
    await expectStatus([a, b], 'drafting');
    await expectNoRawKeys(a.page);

    // ---- a team member downloads the room's ruleset as an importable file
    await a.page.getByRole('button', { name: L('en', 'room.rules'), exact: true }).click();
    const rules = a.page.getByRole('dialog', { name: L('en', 'room.rules') });
    const download = a.page.waitForEvent('download');
    await rules.getByRole('button', { name: L('en', 'room.rules.download') }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.ruleset\.json$/);
    const saved = RulesetFileSchema.parse(JSON.parse(readFileSync(await file.path(), 'utf8')));
    expect(saved.ruleset.name).toBe(communityCupGroup.name);
    expect(saved.ruleset.pool).toEqual(communityCupGroup.pool);
    expect(saved.ruleset.setCount).toBe(communityCupGroup.setCount);
    await rules.getByRole('button', { name: L('en', 'btn.close') }).click();

    // ---- rights: both request the same right → coin toss
    await submitRight(a, 0);
    await expect(b.page.getByText(`✓ ${L('en', 'room.rights.submitted')}`)).toBeVisible();
    await submitRight(b, 0);
    await sync([a, b]);
    await a.page.getByRole('button', { name: L('en', 'room.history'), exact: true }).click();
    const drawer = a.page.getByRole('dialog', { name: L('en', 'room.history') });
    await expect(drawer.getByText(Lre('en', 'history.toss.rightsClash', { team: TEAMS.map((t) => t).join('|') }))).toBeVisible();
    await expectNoRawKeys(a.page);
    await drawer.getByRole('button', { name: L('en', 'btn.close') }).click();
    // The rights are given once both captains have confirmed the toss.
    for (const p of [a, b]) await expect(p.page.getByTestId('toss-reveal')).toBeVisible();
    await expect(a.page.getByText(L('en', 'room.rightsHeld'))).toHaveCount(0);
    await confirmToss(a);
    await confirmToss(b);
    for (const p of [a, b]) await expect(p.page.getByTestId('toss-reveal')).toHaveCount(0);
    // Each team now holds one of the two rights.
    for (const p of [a, b]) await expect(p.page.getByText(L('en', 'room.rightsHeld'))).toHaveCount(2);

    // ---- the chooseFirst holder picks the first banner; then the first ban
    const choosing = (await a.page.getByTestId('action-choice').getByRole('radio').count()) ? a : b;
    await chooseTeam(choosing, 0);
    await sync([a, b]);
    const banner = (await a.page.getByTestId('select-prompt').count()) ? a : b;
    const other = banner === a ? b : a;
    // Tapping a killer when it is the opponent's turn shows a status notice explaining whose turn it is.
    await other.page.getByRole('list', { name: L('en', 'room.pool.label') }).getByRole('button').first().click({ force: true });
    const notice = other.page.getByTestId('pool-status-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(L('en', 'room.poolNotice.opponentTurnTitle', { team: banner === a ? TEAMS[0] : TEAMS[1] }));
    await notice.getByRole('button', { name: L('en', 'btn.close') }).click();
    await expect(notice).toHaveCount(0);
    // Confirmation window only appears after selecting a killer, and can be cancelled.
    await expect(banner.page.getByTestId('confirm-select')).toHaveCount(0);
    await banner.page.getByRole('list', { name: L('en', 'room.pool.label') }).getByRole('button', { disabled: false }).first().click();
    const confirmDlg = banner.page.getByTestId('select-confirm-dialog');
    await expect(confirmDlg).toBeVisible();
    await confirmDlg.getByRole('button', { name: L('en', 'btn.cancel'), exact: true }).click();
    await expect(banner.page.getByTestId('confirm-select')).toHaveCount(0);
    for (const p of [a, b]) await expect(remaining(p, 15)).toBeVisible();
    const banned = await selectAndConfirm(banner);
    for (const p of [a, b]) await expect(remaining(p, 14)).toBeVisible();
    await expect(other.page.getByRole('button', { name: `${banned} — ${L('en', 'room.pool.bannedBy', { team: banner === a ? TEAMS[0] : TEAMS[1] })}` })).toBeVisible();

    // ---- undo: the banner asks, the opponent approves
    await banner.page.getByRole('button', { name: `↶ ${L('en', 'room.undo.request')}` }).click();
    await banner.page.getByRole('dialog').getByRole('button', { name: L('en', 'room.undo.request'), exact: true }).click();
    await expect(other.page.getByRole('alert').filter({ hasText: L('en', 'room.undo.requested', { team: banner === a ? TEAMS[0] : TEAMS[1] }) })).toBeVisible();
    await other.page.getByRole('button', { name: L('en', 'room.undo.approve'), exact: true }).click();
    for (const p of [a, b]) await expect(remaining(p, 15)).toBeVisible();
    await expect(banner.page.getByTestId('select-prompt')).toBeVisible();
    await expect(other.page.getByRole('alert')).toHaveCount(0);

    // ---- reload restores identity (captain of the same team)
    await b.page.reload();
    await expect(screen(b)).toHaveAttribute('data-status', 'drafting');
    await expect(b.page.getByText(L('en', 'room.me', { name: NAME_B, role: L('en', 'room.role.captain') }))).toBeVisible();
    await b.page.getByRole('button', { name: L('en', 'room.members'), exact: true }).click();
    const membersDrawer = b.page.getByRole('dialog', { name: L('en', 'room.members') });
    await expect(membersDrawer.getByRole('region', { name: TEAMS[1] }).getByText(L('en', 'room.yourTeam'))).toBeVisible();
    await membersDrawer.getByRole('button', { name: L('en', 'btn.close') }).click();

    // ---- the rest of the draft
    await runDraft([a, b]);
    await expectStatus([a, b], 'complete');
    await expectNoRawKeys(a.page);

    // ---- both captains confirm
    await confirmFinalize(a);
    await expect(b.page.getByText(`✓ ${L('en', 'room.finalize.confirmed')}`).first()).toBeVisible();
    await expectStatus([a, b], 'complete');
    await confirmFinalize(b);
    await expectStatus([a, b], 'finalized');
    const href = await resultHref(a);

    // ---- a finalized room no longer admits anyone through its invitations
    const late = await newPerson(browser, 'Late');
    people.push(late);
    await late.page.goto(linkPath(copied[0]!));
    await expect(late.page.getByTestId('join-closed')).toHaveText(L('en', 'room.join.closed'));
    await expect(late.page.getByLabel(L('en', 'room.join.name'))).toHaveCount(0);

    // ---- result page
    const r = await a.ctx.newPage();
    await r.goto(href);
    await expect(r.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    await expect(r.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    const sets = r.getByRole('region', { name: L('en', 'room.sets') });
    await expect(sets.getByRole('listitem')).toHaveCount(2);
    for (const n of [1, 2]) await expect(sets.getByText(L('en', 'room.setN', { n }))).toBeVisible();
    await expect(sets.getByText('—', { exact: true })).toHaveCount(0);

    // Draft timeline (desktop 2-lane rows + resolved rights) and killer pool: the undone ban is not listed again.
    const banSteps = communityCupGroup.blocks
      .flatMap((b) => (b.type === 'phase' ? b.steps : []))
      .filter((s) => s.type === 'ban' || s.type === 'randomBan').length;
    const pickSteps = communityCupGroup.blocks
      .flatMap((b) => (b.type === 'phase' ? b.steps : []))
      .filter((s) => s.type === 'pick' || s.type === 'lastKiller').length;

    const desktopTl = r.getByTestId('result-timeline-desktop');
    const mobileTl = r.getByTestId('result-timeline-mobile');
    await expect(desktopTl).toBeVisible();
    await expect(mobileTl).toBeHidden();
    await expect(r.getByTestId('result-rights-bar')).toBeVisible();
    await expect(desktopTl.getByText(String(banSteps + pickSteps), { exact: true })).toBeVisible();
    await expect(desktopTl.getByText(String(banSteps + pickSteps + 1), { exact: true })).toHaveCount(0);

    const poolBox = r.getByTestId('result-pool');
    await expect(poolBox.getByRole('listitem')).toHaveCount(communityCupGroup.pool.length);
    await expect(poolBox.getByText(`${L('en', 'room.pool.picked')} (${pickSteps})`)).toBeVisible();
    await expect(poolBox.getByText(`${L('en', 'room.pool.banned')} (${banSteps})`)).toBeVisible();
    await expect(
      poolBox.getByText(`${L('en', 'result.pool.unused')} (${communityCupGroup.pool.length - pickSteps - banSteps})`),
    ).toBeVisible();

    // Mobile viewport: switches to the vertical 2-lane timeline flowing top-to-bottom with no horizontal overflow.
    await r.setViewportSize({ width: 390, height: 844 });
    await expect(mobileTl).toBeVisible();
    await expect(desktopTl).toBeHidden();
    await expectNoHorizontalOverflow(r, 'mobile result page');
    const mobileItems = mobileTl.locator('ol > li');
    const mobileCount = await mobileItems.count();
    expect(mobileCount).toBeGreaterThanOrEqual(banSteps + pickSteps);
    const firstBox = await mobileItems.first().boundingBox();
    const lastBox = await mobileItems.last().boundingBox();
    expect(firstBox).not.toBeNull();
    expect(lastBox).not.toBeNull();
    expect(lastBox!.y).toBeGreaterThan(firstBox!.y);
    await r.setViewportSize({ width: 1366, height: 768 });

    // Action history defaults to final draft steps and switches to full room log (including undo/confirmations).
    // The section is closed until its heading is pressed.
    const history = r.locator('section', { has: r.getByRole('heading', { name: L('en', 'result.history') }) });
    await expect(history.getByRole('list')).toHaveCount(0);
    await history.getByRole('button', { name: L('en', 'result.history') }).click();
    const finalRows = await history.getByRole('list').first().locator(':scope > li').count();
    expect(finalRows).toBeGreaterThanOrEqual(13);
    await history.getByText(L('en', 'result.history.all'), { exact: true }).click();
    const rows = await history.getByRole('list').first().locator(':scope > li').count();
    expect(rows).toBeGreaterThan(finalRows);
    await expectNoRawKeys(r);

    await r.getByRole('button', { name: L('en', 'result.copyText') }).click();
    await expect(r.getByRole('button', { name: L('en', 'btn.copied') })).toBeVisible();
    const text = await r.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain(TITLE);
    expect(text).toContain(TEAMS[0]);
    expect(text).toContain(href.split('/').pop()!);
    for (const name of [NAME_A, NAME_B, ...NAME_A.split(' '), ...NAME_B.split(' ')]) expect(text).not.toContain(name);
    // Names are not on the page either.
    for (const name of [NAME_A, NAME_B]) await expect(r.getByText(name)).toHaveCount(0);

    // ---- the action history downloads as JSON and CSV, one entry per full-log action, without names
    const jsonDownload = r.waitForEvent('download');
    await history.getByRole('button', { name: L('en', 'room.history.downloadJson') }).click();
    const jsonFile = await jsonDownload;
    expect(jsonFile.suggestedFilename()).toMatch(/\.history\.json$/);
    const jsonText = readFileSync(await jsonFile.path(), 'utf8');
    const exported = JSON.parse(jsonText) as {
      kind: string;
      version: number;
      room: string;
      teams: { team1: string; team2: string };
      result: string;
      entries: { n: number; at: string; category: string; type: string; text: string; killer?: string; killerName?: string }[];
    };
    expect(exported).toMatchObject({ kind: 'history', version: 1, room: TITLE, teams: { team1: TEAMS[0], team2: TEAMS[1] }, result: expect.stringContaining(href.split('/').pop()!) });
    expect(exported.entries).toHaveLength(rows);
    expect(exported.entries.map((e) => e.n)).toEqual(exported.entries.map((_, i) => i + 1));
    for (const e of exported.entries) {
      expect(Number.isNaN(Date.parse(e.at))).toBe(false);
      expect(e.text.length).toBeGreaterThan(0);
    }
    const picks = exported.entries.filter((e) => e.type === 'pick');
    expect(picks.length).toBeGreaterThan(0);
    for (const p of picks) expect(p).toMatchObject({ category: 'draft', killer: expect.any(String), killerName: expect.any(String) });
    const csvDownload = r.waitForEvent('download');
    await history.getByRole('button', { name: L('en', 'room.history.downloadCsv') }).click();
    const csvFile = await csvDownload;
    expect(csvFile.suggestedFilename()).toMatch(/\.history\.csv$/);
    const csvText = readFileSync(await csvFile.path(), 'utf8').replace(/^\uFEFF/, '');
    const lines = csvText.trimEnd().split('\r\n');
    expect(lines[0]).toBe('n,time,category,type,team,killer,set,phase,by_staff,description,map');
    expect(lines).toHaveLength(rows + 1);
    for (const name of [NAME_A, NAME_B]) {
      expect(jsonText).not.toContain(name);
      expect(csvText).not.toContain(name);
    }

    // ---- the result draws as a PNG with the chosen items: previewed at once and after each change, 16:9 or taller, taller still with the log
    await r.getByRole('button', { name: L('en', 'result.image.button') }).click();
    const dialog = r.getByRole('dialog', { name: L('en', 'result.image.title') });
    const heights: number[] = [];
    const log = dialog.getByRole('checkbox', { name: L('en', 'result.image.log') });
    const preview = dialog.getByRole('img', { name: L('en', 'result.image.alt') });
    const pngButton = dialog.getByRole('button', { name: L('en', 'result.image.download') });
    await expect(preview).toBeVisible();
    await expect(log).not.toBeChecked();
    await expect(dialog.getByRole('checkbox', { name: L('en', 'result.image.item.link') })).not.toBeChecked();
    let shown: string | null = null;
    for (const withLog of [false, true]) {
      await log.setChecked(withLog);
      if (shown) await expect(preview).not.toHaveAttribute('src', shown);
      await expect(pngButton).toBeEnabled();
      shown = await preview.getAttribute('src');
      const pngDownload = r.waitForEvent('download');
      await pngButton.click();
      const png = await pngDownload;
      expect(png.suggestedFilename()).toMatch(withLog ? /\.result-log\.png$/ : /\.result\.png$/);
      const bytes = readFileSync(await png.path());
      expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
      const [width, height] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
      expect(width).toBe(2400);
      expect(height).toBeGreaterThanOrEqual(1350);
      heights.push(height);
    }
    expect(heights[1]).toBeGreaterThan(heights[0]!);
    await dialog.getByRole('button', { name: L('en', 'result.image.close') }).click();
    await expect(dialog).toBeHidden();
    // The choice is kept for the next time.
    await r.reload();
    await r.getByRole('button', { name: L('en', 'result.image.button') }).click();
    await expect(log).toBeChecked();
    await dialog.getByRole('button', { name: L('en', 'result.image.close') }).click();

    // ---- start a new room preloaded with the result's ruleset
    await r.getByRole('button', { name: L('en', 'result.newRoom') }).click();
    await expect(r).toHaveURL(/\/new$/);

    // ---- the finalized room offers the same image
    await expect(a.page.getByRole('button', { name: L('en', 'result.image.button') })).toBeVisible();
  } finally {
    await closeAll(people);
  }
});
