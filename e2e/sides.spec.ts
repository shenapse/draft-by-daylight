// The editor's "Sets and sides" section: starting sides are left out of the draft by default.
import { expect, test } from '@playwright/test';
import { L, expectNoRawKeys, openAdvanced } from './helpers';

test('starting sides start off and can be turned on and back off', async ({ page }) => {
  await page.goto('/new');
  await openAdvanced(page);
  const toggle = page.getByRole('checkbox', { name: L('en', 'editor.sets.draftSides') });
  const sideSelects = page.locator('select[id^="side-"]');
  const note = page.getByText(L('en', 'editor.sets.sidesOff'));

  await expect(toggle).not.toBeChecked();
  await expect(sideSelects).toHaveCount(0);
  await expect(note).toBeVisible();
  // More sets keep sides off.
  await page.getByLabel(L('en', 'editor.simple.sets')).fill('3');
  await expect(page.locator('#ed-set-2')).toBeVisible();
  await expect(toggle).not.toBeChecked();
  await expect(sideSelects).toHaveCount(0);
  await expectNoRawKeys(page);

  await toggle.check();
  await expect(sideSelects).toHaveCount(3);
  await expect(note).toBeHidden();
  for (const s of await sideSelects.all()) await expect(s).toHaveValue('picker');

  await toggle.uncheck();
  await expect(sideSelects).toHaveCount(0);
  await expect(note).toBeVisible();
});
