import { test, expect } from './demo';

test.describe('empty subtask state (#599)', () => {
  test('a task without subtasks shows a link; adding one opens the block and removing the last brings the link back', async ({ demo }) => {
    await demo.evaluate(() => window.dispatchEvent(new CustomEvent('pomodoro:open-task', { detail: 'demo-3' })));
    const section = demo.locator('.detail-section.boxed');
    await expect(section.getByRole('button', { name: 'Add subtask' })).toBeVisible();
    await expect(demo.getByRole('heading', { name: 'Subtasks' })).toHaveCount(0);

    await section.getByRole('button', { name: 'Add subtask' }).click();
    const field = demo.getByRole('textbox', { name: 'Add subtask' });
    await expect(field).toBeFocused();
    await expect(demo.getByRole('heading', { name: 'Subtasks' })).toBeVisible();

    // Leaving the field empty goes back to the link.
    await demo.locator('.detail-top, .detail-main').first().click({ position: { x: 5, y: 5 } });
    await expect(demo.getByRole('heading', { name: 'Subtasks' })).toHaveCount(0);

    await demo.getByRole('button', { name: 'Add subtask' }).click();
    await demo.getByRole('textbox', { name: 'Add subtask' }).fill('Find the ticket number');
    await demo.keyboard.press('Enter');
    await expect(demo.locator('.subtaskrow')).toHaveCount(1);
    await expect(demo.getByRole('heading', { name: 'Subtasks' })).toBeVisible();
  });

});
