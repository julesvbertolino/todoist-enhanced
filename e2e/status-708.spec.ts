import { test, expect, go } from './demo';

test('status can be set, edited and cleared in the demo without an account', async ({ demo }) => {
  const profile = demo.locator('.sidebar:not(.sidebar-sheet) .profile');
  await profile.click();
  await demo.getByRole('button', { name: 'Set a status', exact: true }).click();
  const dialog = demo.getByRole('dialog', { name: 'Status', exact: true });
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Vacation' }).click();
  await dialog.getByRole('switch', { name: 'Pause notifications' }).click();
  await dialog.getByRole('switch', { name: 'End', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(profile.locator('.profile-status-emoji')).toHaveText('🏝️');
  await profile.click();
  await expect(demo.locator('.account-status')).toContainText('Vacation');
  await demo.getByRole('button', { name: 'Edit status' }).click();
  await expect(dialog.getByRole('textbox', { name: 'What’s your status?' })).toHaveValue('Vacation');
  await expect(dialog.getByRole('switch', { name: 'Pause notifications' })).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('textbox', { name: 'What’s your status?' }).fill('Away');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await profile.click();
  await expect(demo.locator('.account-status')).toContainText('Away');
  await demo.getByRole('button', { name: 'Clear status' }).click();
  await expect(profile.locator('.profile-status-emoji')).toHaveCount(0);
});

test('emoji search exposes skin variants and Escape returns focus', async ({ demo }) => {
  let paletteRequests = 0;
  demo.on('request', (request) => { if (/EmojiPalette(?:-|\.tsx)/.test(request.url())) paletteRequests += 1; });
  const profile = demo.locator('.sidebar:not(.sidebar-sheet) .profile');
  await profile.click();
  await demo.getByRole('button', { name: 'Set a status', exact: true }).click();
  const dialog = demo.getByRole('dialog', { name: 'Status', exact: true });
  expect(paletteRequests).toBe(0);
  await dialog.getByRole('button', { name: 'Choose an emoji' }).click();
  const palette = demo.getByRole('dialog', { name: 'Choose an emoji' });
  await expect(palette).toBeVisible();
  expect(paletteRequests).toBe(1);
  await palette.getByRole('textbox').fill('waving hand');
  await expect(palette.getByRole('option', { name: /waving hand: medium skin tone/ })).toBeVisible();
  await palette.getByRole('option', { name: /waving hand: medium skin tone/ }).click();
  await expect(dialog.getByRole('button', { name: 'Choose an emoji' })).toHaveText('👋🏽');
  await dialog.getByRole('button', { name: 'Choose an emoji' }).click();
  await expect(palette).toBeVisible();
  expect(paletteRequests).toBe(1);
  await demo.keyboard.press('Escape');
  await demo.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(profile).toBeFocused();
});

test('status expires on screen without a sync', async ({ demo }) => {
  await demo.clock.install({ time: new Date('2030-01-01T10:00:00') });
  const profile = demo.locator('.sidebar:not(.sidebar-sheet) .profile');
  await profile.click();
  await demo.getByRole('button', { name: 'Set a status', exact: true }).click();
  const dialog = demo.getByRole('dialog', { name: 'Status', exact: true });
  await dialog.getByRole('button', { name: 'Focus', exact: true }).click();
  await dialog.getByRole('switch', { name: 'End', exact: true }).click();
  await dialog.getByLabel('Date', { exact: true }).fill('2030-01-01');
  await dialog.getByLabel('Time', { exact: true }).fill('10:02');
  await dialog.getByRole('button', { name: 'Save' }).click();
  const emoji = demo.locator('.sidebar:not(.sidebar-sheet) .profile-status-emoji');
  await expect(emoji).toHaveText('🎯');
  await demo.clock.fastForward(121_000);
  await expect(emoji).toHaveCount(0, { timeout: 5000 });
});

test('a long name leaves the status on the avatar and an end tomorrow includes its time', async ({ demo }) => {
  const profile = demo.locator('.sidebar:not(.sidebar-sheet) .profile');
  await profile.click();
  await demo.getByRole('button', { name: 'Set a status', exact: true }).click();
  const dialog = demo.getByRole('dialog', { name: 'Status', exact: true });
  await dialog.getByRole('button', { name: 'Vacation' }).click();
  await dialog.getByRole('switch', { name: 'End', exact: true }).click();
  await dialog.getByLabel('Time', { exact: true }).fill('17:00');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await profile.locator('.idname strong').evaluate((name) => { name.textContent = 'Alexandrine-Christine-Éléonore'; });
  await expect(profile.locator('.profile-picture .profile-status-emoji')).toHaveText('🏝️');
  await expect(profile.locator('.idname .profile-status-emoji')).toHaveCount(0);
  const bounds = await profile.evaluate((button) => {
    const name = button.querySelector('.idname strong')!.getBoundingClientRect();
    const caret = button.querySelector('.idname .ic')!.getBoundingClientRect();
    return { nameEnd: name.right, caretStart: caret.left };
  });
  expect(bounds.nameEnd).toBeLessThanOrEqual(bounds.caretStart);
  await profile.click();
  await expect(demo.locator('.account-status')).toContainText('Until tomorrow · 17:00');
});

test('mobile settings opens a status sheet', async ({ demo }) => {
  await demo.setViewportSize({ width: 390, height: 844 });
  await go(demo, '#/settings');
  await demo.locator('.settings-status-row').click();
  const dialog = demo.getByRole('dialog', { name: 'Status', exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Focus', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(demo.locator('.settings-status-row')).toContainText('Focus');
});

test('requires a message and a future end, and limits the message to 80 characters', async ({ demo }) => {
  await demo.locator('.sidebar:not(.sidebar-sheet) .profile').click();
  await demo.getByRole('button', { name: 'Set a status', exact: true }).click();
  const dialog = demo.getByRole('dialog', { name: 'Status', exact: true });
  const message = dialog.getByRole('textbox', { name: 'What’s your status?' });
  await message.fill('x'.repeat(100));
  await expect(message).toHaveValue('x'.repeat(80));
  await dialog.getByRole('switch', { name: 'End', exact: true }).click();
  await dialog.getByLabel('Date', { exact: true }).fill('2000-01-01');
  await expect(dialog.getByRole('alert')).toContainText('future');
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dialog.getByRole('switch', { name: 'End', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeEnabled();
});
