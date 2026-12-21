// The Custom editor's "Repeat" setting on a phase: from the form to the rules shown in the room.
import { expect, test } from '@playwright/test';
import { createRoom, expectNoHorizontalOverflow, expectNoRawKeys, joinAs, L, openAdvanced } from './helpers';

test('a phase repeats its steps, swapping the turn order', async ({ page }) => {
  await page.goto('/new');
  await openAdvanced(page);
  await page.getByText(L('en', 'editor.seq.custom'), { exact: true }).first().click();
  const phase = page.getByRole('article', { name: L('en', 'editor.block.phaseN', { n: 1 }), exact: true });
  await phase.getByRole('button', { name: L('en', 'editor.steps.addBan', { role: L('en', 'editor.role.first') }) }).click();
  await phase.getByRole('button', { name: L('en', 'editor.steps.addPick', { role: L('en', 'editor.role.second') }) }).click();

  const times = phase.getByLabel(L('en', 'editor.repeat.label'), { exact: true });
  const order = phase.getByLabel(L('en', 'editor.repeat.order'));
  await expect(times).toHaveValue('1');
  await expect(order).toHaveCount(0);
  await times.fill('3');
  await order.selectOption('swap');
  await expect(phase.getByText(L('en', 'editor.repeat.hint', { steps: 2, times: 3, total: 6 }))).toBeVisible();
  await expect(phase.getByText('Set 1, 2, 3')).toBeVisible();
  await expect(page.getByText(L('en', 'editor.pv.round', { n: 3, of: 3 }))).toBeVisible();

  // Typing a two-digit count passes through 1 and keeps the order.
  await times.fill('1');
  await times.fill('12');
  await expect(order).toHaveValue('swap');
  // The step limit (120 per phase) counts repeats: a third step fits 40 rounds, not 41.
  const addStep = phase.getByRole('button', { name: L('en', 'editor.steps.addRandomBan') });
  await times.fill('41');
  await expect(addStep).toBeDisabled();
  await times.fill('40');
  await expect(addStep).toBeEnabled();
  await times.fill('1');
  await order.waitFor({ state: 'detached' });
  await expectNoRawKeys(page);
  await expectNoHorizontalOverflow(page);
  if (process.env.REPEAT_SHOT) {
    await times.fill('3');
    await times.blur();
    await phase.screenshot({ path: process.env.REPEAT_SHOT });
  }
});

test('the room shows how often a phase repeats', async ({ browser, request }) => {
  const room = await createRoom(request, { title: 'Repeat' }, {
    schemaVersion: 1,
    name: 'Repeat',
    pool: ['the-nurse', 'the-blight', 'the-spirit', 'the-oni', 'the-hillbilly'],
    killerMaps: {},
    setCount: 2,
    sides: [{ type: 'none' }, { type: 'none' }],
    timer: { defaultSec: null },
    blocks: [
      {
        type: 'phase',
        id: 'p1',
        first: { type: 'team', team: 'team1' },
        steps: [{ type: 'ban', actor: 'first' }, { type: 'pick', actor: 'second' }],
        repeat: { times: 2, swap: true },
      },
    ],
  });
  const staff = await joinAs(browser, room.links.manage, 'Staff');
  try {
    await staff.page.getByRole('button', { name: L('en', 'room.rules'), exact: true }).click();
    await expect(staff.page.getByRole('dialog').getByText(L('en', 'room.rules.repeatSwap', { n: 2 }))).toBeVisible();
  } finally {
    await staff.ctx.close();
  }
});
