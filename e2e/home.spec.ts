import { expect, test } from '@playwright/test';

test('shows the doubled number', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('42')).toBeVisible();
});
