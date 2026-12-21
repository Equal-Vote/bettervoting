import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

test('Race Details uses the Sandbox count without fetching an election', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/API/') && path !== '/API/Sandbox') requests.push(path);
  });
  await page.goto('/sandbox');
  await page.getByText('Race Details', { exact: true }).click();
  const tables = page.getByRole('table');
  await expect(tables.first().getByRole('row').nth(1).getByRole('cell')).toHaveText(['A', '73']);
  await expect(tables.last().getByRole('row').nth(2).getByRole('cell')).toHaveText(['E', '10', '48%', '48%']);
  await page.getByText('Stats for Nerds', { exact: true }).click();
  await expect(page.locator('.detailedSteps')).toContainText('11 to 10');
  expect(requests).toEqual([]);
});

test('ballot statistics follow the actual finalists after a tie for second', async ({ page }) => {
  await page.goto('/sandbox');
  await page.locator('#candidates').fill('A,B,C,D');
  await page.locator('#cvr').fill('5,3,5,0\n3,1,3,0\n5,4,2,1\n1,4,0,5\n1,2,4,5');
  await page.getByText('Race Details', { exact: true }).click();
  const rows = page.getByRole('table').last().getByRole('row');
  await expect(rows.nth(2).getByRole('cell')).toHaveText(['C', '1', '20%', '33%']);
  await expect(rows.nth(3).getByRole('cell').nth(1)).toHaveText('2');
  await page.getByText('Stats for Nerds', { exact: true }).click();
  await page.getByRole('combobox').last().click();
  await page.getByRole('option', { name: 'Distribution of Equal Support' }).click();
  // One ballot gives both finalists five stars and another gives both three.
  await expect(page.locator('.recharts-wrapper').last().getByText('50%', { exact: true })).toHaveCount(2);
});
