// Server-saved rulesets: save from the editor with a link (Turnstile test widget), find it on the
// home page, open the read-only copy link in another browser, update it through the management
// link, replace the copy link and delete it.
import { expect, test, type Page } from '@playwright/test';
import { closeAll, communityCupGroup, editorToolbar, expectNoRawKeys, L, Lre, linkPath, newPerson, type Person } from './helpers';

const NAME = 'E2E server ruleset';
const RENAMED = 'E2E server ruleset v2';

async function importRuleset(page: Page) {
  const chooser = page.waitForEvent('filechooser');
  await editorToolbar(page).getByRole('button', { name: L('en', 'editor.import') }).click();
  await (await chooser).setFiles({ name: 'cc.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(communityCupGroup)) });
  await expect(page.getByText(L('en', 'editor.import.rulesetOk', { name: communityCupGroup.name }))).toBeVisible();
}

test('home shows only populated categories and keeps setup actions accessible', async ({ page }) => {
  await page.goto('/');
  const saved = page.getByRole('region', { name: L('en', 'home.savedTitle') });
  const categories = saved.getByRole('heading', { level: 3 });
  // Nothing saved yet: the setup actions are behind "More options".
  await expect(saved.getByRole('heading')).toHaveCount(0);
  await saved.getByRole('button', { name: L('en', 'home.more') }).click();
  await expect(saved.getByRole('link', { name: L('en', 'home.tpl.new') })).toBeVisible();
  await expect(categories).toHaveCount(0);

  const chooser = page.waitForEvent('filechooser');
  await saved.getByRole('button', { name: L('en', 'home.import') }).click();
  await (await chooser).setFiles({ name: 'cc.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(communityCupGroup)) });
  await expect(categories).toHaveText([L('en', 'home.rulesets')]);
  await saved.getByRole('link', { name: L('en', 'home.openInEditor') }).click();
  await expect(page).toHaveURL(/\/new$/);
  await page.getByRole('link', { name: L('en', 'app.name') }).click();
  await expect(page.getByRole('link', { name: L('en', 'home.continue') })).toBeVisible();
  await page.getByRole('button', { name: L('en', 'home.discardDraft'), exact: true }).click();
  await expect(page.getByRole('link', { name: L('en', 'home.customRoom') })).toBeVisible();

  await saved.getByRole('button', { name: L('en', 'editor.delete') }).click();
  await page.getByRole('dialog').getByRole('button', { name: L('en', 'editor.delete') }).click();
  await expect(categories).toHaveCount(0);
});

test('save a ruleset on the server, share a read-only copy, update, relink and delete', async ({ browser }) => {
  test.setTimeout(120_000);
  const people: Person[] = [];
  try {
    const owner = await newPerson(browser, 'owner');
    people.push(owner);
    const ed = owner.page;
    await ed.goto('/new');
    await importRuleset(ed);

    // ---- save on the server
    await ed.getByRole('button', { name: L('en', 'editor.toolbar.save'), exact: true }).click();
    const dlg = ed.getByRole('dialog');
    await dlg.getByLabel(L('en', 'editor.saveName')).fill(NAME);
    await dlg.getByRole('radio', { name: new RegExp(`^${L('en', 'saved.where.server')}`) }).check();
    const save = dlg.getByRole('button', { name: L('en', 'editor.save'), exact: true });
    await expect(save).toBeEnabled({ timeout: 30_000 }); // Turnstile test widget token
    await save.click();
    await expect(dlg.getByRole('heading', { name: L('en', 'saved.createdTitle', { name: NAME }) })).toBeVisible();
    const manage = await dlg.getByLabel(L('en', 'saved.manageLink')).inputValue();
    const copy = await dlg.getByLabel(L('en', 'saved.copyLink')).inputValue();
    expect(manage).toMatch(/\/saved\/[A-Za-z0-9_-]{22}#t=[0-9a-f]{64}$/);
    expect(copy).not.toBe(manage);
    await expectNoRawKeys(ed);
    await dlg.getByRole('button', { name: L('en', 'saved.done') }).click();
    await expect(ed.getByText(L('en', 'saved.badge.manage')).first()).toBeVisible();

    // ---- listed on the home page
    await ed.goto('/');
    const row = ed.getByRole('listitem').filter({ hasText: NAME });
    await expect(row.getByText(L('en', 'saved.badge.manage'))).toBeVisible();
    await expectNoRawKeys(ed);

    // ---- someone else opens the copy link (Japanese UI)
    const other = await newPerson(browser, 'other', { lang: 'ja' });
    people.push(other);
    await other.page.goto(linkPath(copy));
    await expect(other.page.getByRole('heading', { name: NAME })).toBeVisible();
    await expect(other.page.getByText(L('ja', 'saved.copyAccessNote', { things: L('ja', 'saved.thing.ruleset') }))).toBeVisible();
    await expect(other.page.getByRole('button', { name: L('ja', 'saved.deleteServer') })).toHaveCount(0);
    await expectNoRawKeys(other.page);
    // It can create a room from it, but cannot change the original.
    await other.page.getByRole('link', { name: L('ja', 'home.openInEditor') }).click();
    await expect(other.page).toHaveURL(/\/new$/);
    await expect(other.page.getByText(L('ja', 'saved.badge.copy')).first()).toBeVisible();
    await other.page.getByRole('button', { name: L('ja', 'editor.toolbar.save'), exact: true }).click();
    await expect(other.page.getByRole('dialog').getByText(L('ja', 'saved.copyOnlyNote'))).toBeVisible();
    await expect(other.page.getByRole('dialog').getByRole('radio', { name: new RegExp(L('ja', 'saved.where.update', { name: '.*' })) })).toHaveCount(0);
    await other.page.getByRole('dialog').getByRole('button', { name: L('ja', 'btn.cancel') }).click();

    // ---- the owner updates it from the editor (update is the default for a managed item)
    await row.getByRole('link', { name: L('en', 'home.openInEditor') }).click();
    await expect(ed).toHaveURL(/\/new$/);
    await ed.getByRole('button', { name: L('en', 'editor.toolbar.save'), exact: true }).click();
    await expect(dlg.getByRole('radio', { name: new RegExp(`^${L('en', 'saved.where.update', { name: NAME })}`) })).toBeChecked();
    await dlg.getByLabel(L('en', 'editor.saveName')).fill(RENAMED);
    await dlg.getByRole('button', { name: L('en', 'saved.update'), exact: true }).click();
    await expect(ed.getByText(L('en', 'saved.updated', { name: RENAMED }))).toBeVisible();

    await other.page.goto(linkPath(copy));
    await expect(other.page.getByRole('heading', { name: RENAMED })).toBeVisible();

    // ---- replace the copy link: the old one stops working
    await ed.goto(linkPath(manage));
    await expect(ed.getByRole('heading', { name: RENAMED })).toBeVisible();
    await ed.getByRole('button', { name: L('en', 'saved.relink') }).click();
    await ed.getByRole('dialog').getByRole('button', { name: L('en', 'saved.relink') }).click();
    await expect(ed.getByText(L('en', 'saved.relinked'))).toBeVisible();
    const newCopy = await ed.getByLabel(L('en', 'saved.copyLink')).inputValue();
    expect(newCopy).not.toBe(copy);
    // Same URL as the open page: only a reload fetches it again.
    await other.page.reload();
    await expect(other.page.getByRole('heading', { name: L('ja', 'saved.errorTitle') })).toBeVisible();

    // ---- delete from the server
    await ed.getByRole('button', { name: L('en', 'saved.deleteServer') }).click();
    await ed.getByRole('dialog').getByRole('button', { name: L('en', 'saved.deleteServer') }).click();
    await expect(ed.getByRole('heading', { name: L('en', 'saved.deletedTitle', { name: RENAMED }) })).toBeVisible();
    await other.page.goto(linkPath(newCopy));
    await expect(other.page.getByRole('heading', { name: L('ja', 'saved.goneTitle') })).toBeVisible();
    await ed.goto('/');
    await expect(ed.getByRole('listitem').filter({ hasText: RENAMED })).toHaveCount(0);
  } finally {
    await closeAll(people);
  }
});

test('open a saved link from the home page', async ({ browser, request }) => {
  const res = await request.post('/api/saved', {
    data: { content: { kind: 'pool', pool: { kind: 'killerPool', schemaVersion: 1, name: 'E2E shared pool', killers: ['the-nurse', 'the-blight'] } }, turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' },
  });
  expect(res.ok(), await res.text()).toBe(true);
  const { links } = (await res.json()) as { links: { manage: string; copy: string } };
  const p = await newPerson(browser, 'visitor');
  try {
    await p.page.goto('/');
    await p.page.getByRole('button', { name: L('en', 'home.more') }).click();
    await p.page.getByRole('button', { name: L('en', 'saved.openLink') }).click();
    const field = p.page.getByRole('dialog').getByLabel(L('en', 'saved.linkLabel'));
    await field.fill('https://example.com/nope');
    await expect(p.page.getByRole('dialog').getByText(L('en', 'saved.linkInvalid'))).toBeVisible();
    await field.fill(links.copy);
    await p.page.getByRole('dialog').getByRole('button', { name: L('en', 'saved.open') }).click();
    await expect(p.page.getByRole('heading', { name: 'E2E shared pool' })).toBeVisible();
    await expect(p.page.getByText(L('en', 'saved.killers', { n: 2 }))).toBeVisible();
    // Now in this browser's list; using it fills the new room's pool.
    await p.page.getByRole('link', { name: L('en', 'saved.usePool') }).click();
    await expect(p.page).toHaveURL(/\/new$/);
    await expect(p.page.getByText(Lre('en', 'editor.pool.count', { n: '2', total: '\\d+' })).first()).toBeVisible();
  } finally {
    await p.ctx.close();
  }
});
