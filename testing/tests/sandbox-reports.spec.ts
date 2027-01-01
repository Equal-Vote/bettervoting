import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

test('Race Details uses the Sandbox count without fetching an election', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/API/') && path !== '/API/Sandbox') requests.push(path);
  });
  await page.goto('/sandbox');
  await expect(page.getByRole('button', { name: 'Charts' })).toHaveAttribute('aria-pressed', 'true');
  const tables = page.getByRole('table');
  await expect(tables.first().getByRole('row').nth(1).getByRole('cell')).toHaveText(['A', '73']);
  await expect(tables.last().getByRole('row').nth(2).getByRole('cell')).toHaveText(['E', '10', '48%', '48%']);
  await expect(page.locator('.detailedSteps')).toHaveCount(0);
  await page.getByText('Stats for Nerds', { exact: true }).click();
  await expect(page.locator('.detailedSteps')).toContainText('11 to 10');
  expect(requests).toEqual([]);
});

test('Race Details starts open in Sandbox and respects a manual collapse across edits', async ({ page }) => {
  await page.goto('/sandbox?example=same');
  const details = page.getByText('Race Details', { exact: true });
  const tables = page.getByRole('table');
  await expect(tables).toHaveCount(2);
  await details.click();
  await expect(tables).toHaveCount(0);
  await page.locator('#cvr').fill('2:5,3,2,1');
  await expect(page.getByText('2 voters', { exact: true })).toBeVisible();
  await expect(tables).toHaveCount(0);
  await details.click();
  await expect(tables.first().getByRole('row').nth(1).getByRole('cell')).toHaveText(['A', '10']);
});

test('ballot statistics follow the actual finalists after a tie for second', async ({ page }) => {
  await page.goto('/sandbox');
  await page.locator('#candidates').fill('A,B,C,D');
  await page.locator('#cvr').fill('5,3,5,0\n3,1,3,0\n5,4,2,1\n1,4,0,5\n1,2,4,5');
  const rows = page.getByRole('table').last().getByRole('row');
  await expect(rows.nth(2).getByRole('cell')).toHaveText(['C', '1', '20%', '33%']);
  await expect(rows.nth(3).getByRole('cell').nth(1)).toHaveText('2');
  await page.getByText('Stats for Nerds', { exact: true }).click();
  await page.getByRole('combobox').last().click();
  await page.getByRole('option', { name: /Equal Support/ }).click();
  // One ballot gives both finalists five stars and another gives both three.
  await expect(page.locator('.recharts-wrapper').last().getByText('50%', { exact: true })).toHaveCount(2);
});

test('charts and the downloaded text share the same calculation', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().endsWith('/API/Sandbox')) requests.push(request.url());
  });
  await page.goto('/sandbox');
  await expect(page.getByText('Race Details', { exact: true })).toBeVisible();
  const before = requests.length;
  await page.getByRole('button', { name: 'Text report' }).click();
  const report = page.getByLabel('BetterVoting STAR text report');
  await expect(report).toContainText('21 practice ballots');
  await expect(report).toContainText('A  73 stars');
  await expect(report).toContainText('11 of 21 (52.38%)');
  await expect(report).toContainText('A wins.');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download .txt' }).click(),
  ]);
  const stream = await download.createReadStream();
  let contents = '';
  stream.setEncoding('utf8');
  for await (const chunk of stream) contents += chunk;
  expect(contents).toBe(await report.textContent());
  await page.getByRole('button', { name: 'Charts' }).click();
  await expect(page.getByText('Race Details', { exact: true })).toBeVisible();
  expect(requests).toHaveLength(before);
});

test('the three-way tie comparison changes with the ballots, separately from the result', async ({ page }) => {
  await page.goto('/sandbox?example=ladder');
  await expect(page.getByRole('button', { name: 'Charts' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Text report' }).click();
  const report = page.getByLabel('BetterVoting STAR text report');
  await expect(report).toContainText('B advanced with the most five-star ratings');
  await expect(report).toContainText('A wins.');
  await expect(page.getByText(/C would beat A 2–1/)).toBeVisible();
  await expect(report).not.toContainText('C would beat A');
  await page.getByRole('button', { name: 'Full report' }).click();
  await expect(report).toContainText('A 0 · B 1 · C 2 · D 0');
  await expect(report).toContainText(/\* A >\s+\|\s+---\s+\|\s+2 - 0 - 1\s+\|\s+1 - 0 - 2/);
  await expect(report).toContainText('Condorcet winner — C beats every other choice head to head.');
  await expect(report).toContainText('A wins.');
  await page.locator('#cvr').fill('3,5,0,2\n4,1,3,2\n2,0,3,2');
  await expect(report).toContainText('A  9 stars');
  await expect(report).toContainText('A wins.');
  await expect(report).toContainText('Plurality — A, B, and C tie for first.');
  await expect(report).not.toContainText(/Same winner|Score Voting —|Condorcet winner/);
  await expect(page.getByText(/The winner stays the same/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Text report' }).click();
  await expect(page.getByText(/The winner stays the same/)).toBeVisible();
  await page.locator('#num-winners').fill('2');
  await expect(page.getByText('Race Details', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Text report' })).toHaveCount(0);
});

test('an earlier response cannot overwrite newer input, even if the latest edit is invalid', async ({ page }) => {
  await page.goto('/sandbox');
  await expect(page.getByRole('button', { name: 'Charts' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Text report' }).click();
  const report = page.getByLabel('BetterVoting STAR text report');
  await expect(report).toContainText('21 practice ballots');
  let release: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/API/Sandbox', async route => {
    if (route.request().postDataJSON().cvr.length === 2) {
      await wait;
    }
    await route.continue();
  });
  const first = page.waitForRequest('**/API/Sandbox');
  await page.locator('#cvr').fill('2:5,4,3,2,1');
  await first;
  await expect(page.getByText('Previous results · Updating…')).toBeVisible();
  await expect(report).toContainText('21 practice ballots');
  await expect(page.getByRole('button', { name: 'Download .txt' })).toBeDisabled();
  await page.locator('#cvr').fill('3:0,1,2,3,5');
  await expect(report).toContainText('E wins.');
  const older = page.waitForResponse('**/API/Sandbox');
  release();
  await older;
  await page.getByRole('button', { name: 'Charts' }).click();
  await page.getByRole('button', { name: 'Text report' }).click();
  await expect(report).toContainText('3 practice ballots');
  await page.locator('#cvr').fill('3:0,1,2');
  await expect(page.getByText(/one value per candidate/)).toBeVisible();
  await expect(report).toContainText('E wins.');
  await expect(page.getByRole('button', { name: 'Download .txt' })).toBeDisabled();
});

test('deleting the last score leaves both views in place until the ballot is complete', async ({ page }) => {
  await page.goto('/sandbox?example=ladder');
  await expect(page.getByRole('button', { name: 'Charts' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Text report' }).click();
  const report = page.getByLabel('BetterVoting STAR text report');
  const download = page.getByRole('button', { name: 'Download .txt' });
  await expect(report).toContainText('A wins.');
  const text = await report.textContent();
  const position = await report.boundingBox();
  await page.locator('#cvr').fill('3,5,0,2\n2,1,3,2\n2,0,3,');
  await expect(page.getByText('Previous results · Check the input')).toBeVisible();
  await expect(report).toHaveText(text!);
  await expect(download).toBeDisabled();
  expect((await report.boundingBox())?.y).toBe(position?.y);
  await page.getByRole('button', { name: 'Charts' }).click();
  await expect(page.getByText('Race Details', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Text report' }).click();
  await expect(download).toBeDisabled();
  await page.locator('#cvr').press('End');
  await page.locator('#cvr').press('5');
  await expect(page.getByText('Results up to date')).toBeVisible();
  await expect(report).toContainText('D  9 stars');
  await expect(download).toBeEnabled();
});

test('equal scores across the ballot and equal support in a runoff are distinct', async ({ page }) => {
  await page.goto('/sandbox?example=snacks');
  await expect(page.getByRole('button', { name: 'Charts' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Text report' }).click();
  const report = page.getByLabel('BetterVoting STAR text report');
  await expect(report).toContainText('Popcorn wins.');
  await page.locator('#cvr').fill('3,3,3');
  await expect(report).toContainText('No ballots to tally.');
  await expect(report).not.toContainText('wins.');
  await page.getByRole('button', { name: 'Charts' }).click();
  await expect(page.getByText(/Each ballot gives every choice the same score/)).toBeVisible();
  await page.locator('#cvr').fill('3,3,3\n5,5,0');
  await page.getByRole('button', { name: 'Text report' }).click();
  await expect(report).toContainText('excluded one ballot');
  await expect(report).toContainText('1 counted − 1 equal support = 0 with a preference');
  await expect(report).toContainText('The Sandbox used candidate order to select Popcorn.');
  await expect(report).not.toContainText(/NaN|Infinity|Majority needed/);
});

test('a failed calculation keeps the previous report visible and disables downloads until retry', async ({ page }) => {
  await page.goto('/sandbox?example=snacks');
  await expect(page.getByRole('button', { name: 'Charts' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Text report' }).click();
  const report = page.getByLabel('BetterVoting STAR text report');
  await expect(report).toContainText('Popcorn wins.');
  await page.route('**/API/Sandbox', route => route.fulfill({ status: 503, json: { error: 'Unavailable' } }), { times: 1 });
  await page.locator('#cvr').fill('0,2,5');
  await expect(page.getByText(/Could not load results/)).toBeVisible();
  await expect(report).toContainText('Popcorn wins.');
  await expect(page.getByText('Previous results · Retry needed')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download .txt' })).toBeDisabled();
  await page.getByRole('button', { name: 'Get Results' }).click();
  await expect(report).toContainText('Chips wins.');
  await expect(page.getByRole('button', { name: 'Download .txt' })).toBeEnabled();
  await expect(page.getByText(/Could not load results/)).toHaveCount(0);
});

test('opening chart details keeps the tied names in both reports', async ({ page }) => {
  await page.goto('/sandbox?example=snacks');
  await page.locator('#candidates').fill('Adam,Bob,Cal');
  await page.locator('#cvr').fill('1,1,2');
  await expect(page.getByText('Cal wins!', { exact: false }).first()).toBeVisible();
  await page.getByText('Stats for Nerds', { exact: true }).click();
  const report = page.getByLabel('BetterVoting STAR text report');
  for (const view of ['Text report', 'Full report']) {
    await page.getByRole('button', { name: view }).click();
    await expect(report).toContainText('Adam and Bob tied at 1 star each.');
    await expect(report).toContainText('Head to head, Adam and Bob tied at 0 each.');
    await expect(report).toContainText('Adam and Bob each received 0 five-star ratings.');
  }
  await expect(report).not.toContainText('[Equal support in the runoff]');
  await expect(report).toContainText(/\* Adam >\s+\|\s+---\s+\|\s+0 - 1 - 0/);
  await expect(report).not.toContainText('[Divergence from STAR]');
});

test('full report explains method differences and downloads only the selected report', async ({ page }) => {
  await page.goto('/sandbox?example=snacks');
  const report = page.getByLabel('BetterVoting STAR text report');
  await page.getByRole('button', { name: 'Full report' }).click();
  await expect(report).toContainText('[Score Distribution]');
  await expect(report).toContainText(/Popcorn\s+1\s+1\s+1\s+1\s+0\s+0\s+\|\s+14\s+3\.5/);
  await expect(report).not.toContainText(/Same winner|\[Divergence from STAR]/);
  await expect(page.getByText(/Larry Hastings/)).toHaveCount(0);
  await page.locator('#cvr').fill('5,4,1\n4,3,0\n3,2,2\n2,1,0\n0,5,0');
  await expect(report).toContainText('Popcorn wins.');
  await expect(report).toContainText('Score Voting — Pretzels would win with 15 stars.');
  await expect(report).not.toContainText('Plurality');
  await expect(report).toContainText(/\* Pretzels >\s+\|\s+1 - 0 - 4/);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download .txt' }).click(),
  ]);
  let content = '';
  const stream = await download.createReadStream();
  stream.setEncoding('utf8');
  for await (const chunk of stream) content += chunk;
  expect(content).toBe(await report.textContent());
  await page.getByRole('button', { name: 'Text report' }).click();
  await expect(report).not.toContainText('[Divergence from STAR]');
});

test('full report distinguishes abstentions, shared favorites and ties', async ({ page }) => {
  await page.goto('/sandbox?example=snacks');
  await page.getByRole('button', { name: 'Full report' }).click();
  const report = page.getByLabel('BetterVoting STAR text report');
  await page.locator('#cvr').fill('3,3,3\n2:5,5,0');
  await expect(report).toContainText('Popcorn and Pretzels tie for first with 10 stars each.');
  await expect(report).toContainText('no projection. 2 ballots have a tie for highest score.');
  await expect(report).toContainText('No choice beats every opponent head to head.');
  await expect(report).toContainText(/\* Popcorn >\s+\|\s+---\s+\|\s+0 - 2 - 0/);
  await expect(report).toContainText(/Popcorn\s+2\s+0\s+0\s+0\s+0\s+0\s+\|\s+10\s+5\.0/);
  await expect(report).toContainText('No ballot preferred either finalist.');
  await expect(report).not.toContainText(/NaN|Infinity|%|Majority needed/);
  await page.locator('#cvr').fill('3,3,3');
  await expect(report).toContainText('No ballots to tally.');
  await expect(report).not.toContainText('[Divergence from STAR]');
});

test('full report separates equal support from abstention and explains both percentages', async ({ page }) => {
  await page.goto('/sandbox?example=snacks');
  await page.getByRole('button', { name: 'Full report' }).click();
  const report = page.getByLabel('BetterVoting STAR text report');
  await page.locator('#cvr').fill('2:5,3,0\n2,4,0\n4,4,0\n3,3,3');
  await expect(report).toContainText('excluded one ballot as an abstention');
  await expect(report).toContainText(/4\s+counted ballots\s+−\s+1\s+Equal Support\s+─\s+3\s+voters with a preference/);
  await expect(report).toContainText('Majority needed = 2');
  await expect(report).toContainText(/Popcorn\s+2\s+50%\s+66.67%/);
  await expect(report).toContainText(/Pretzels\s+1\s+25%\s+33.33%/);
  await expect(report).toContainText(/Equal support\s+1\s+25%\s+—/);
  await expect(report).toContainText('1 of 4 counted ballots gave Popcorn and Pretzels the same score.');
  await expect(report).toContainText(/Popcorn\s+2\s+1\s+0\s+1\s+0\s+0\s+\|\s+16\s+4\.0/);
  await page.locator('#candidates').fill('A,B');
  await page.locator('#cvr').fill('5,1\n4,4');
  await expect(report).toContainText(/1\s+counted ballot\s+−\s+0\s+Equal Support\s+─\s+1\s+voter with a preference/);
  await expect(report).not.toContainText('Runoff (Preference) Matrix');
});

test('the Sandbox explains a score tie followed by a runoff with no preferences', async ({ page }) => {
  await page.goto('/sandbox?example=same');
  await page.locator('#cvr').fill('5,5,5,4\n5,5,5,5');
  await page.getByRole('button', { name: 'Full report' }).click();
  const report = page.getByLabel('BetterVoting STAR text report');
  await expect(report).toContainText('A, B, and C each received 1 five-star rating.');
  await expect(report).toContainText(/1\s+counted ballot\s+−\s+1\s+Equal Support\s+─\s+0\s+voters with a preference/);
  await expect(report).toContainText('A wins by candidate order after a 0–0 runoff tie.');
  await expect(report).not.toContainText(/1 five-star ratings|Same winner|NaN|Infinity|%/);
});

test('the full report follows the Library layout and groups nonadjacent repeats', async ({ page }) => {
  await page.goto('/sandbox?example=snacks');
  await page.locator('#candidates').fill('Ada,Ben,Cara');
  await page.locator('#cvr').fill('1,5,0\n2,1,4\n1,5,0\n1,0,2');
  await page.getByRole('button', { name: 'Full report' }).click();
  const report = page.getByLabel('BetterVoting STAR text report');
  await expect(report).toContainText('TABULATION RESULTS');
  await expect(report).toContainText(/Count × Ada, Ben, Cara\s+2 ×\s+1,\s+5,\s+0/);
  await expect(report).toContainText(/Score\s+Candidate\s+5\s+4\s+3\s+2\s+1\s+0\s+\|\s+Total\s+Avg/);
  await expect(report).toContainText(/Ada\s+0\s+0\s+0\s+1\s+3\s+0\s+\|\s+5\s+1\.3/);
  await expect(report).toContainText(/Cara\s+0\s+1\s+0\s+1\s+0\s+2\s+\|\s+6\s+1\.5/);
  const text = await report.textContent();
  expect(text!.indexOf('Runoff (Preference) Matrix')).toBeGreaterThan(0);
  expect(text!.indexOf('[Score Distribution]')).toBeLessThan(text!.indexOf('[STAR Voting: Scoring Round]'));
  expect(text!.indexOf('[STAR Voting: Automatic Runoff Round]')).toBeGreaterThan(text!.indexOf('[STAR Voting: Scoring Round]'));
  await page.setViewportSize({ width: 320, height: 900 });
  expect(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});
