import { expect, test, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

// Use the real STAR tabulator with synthetic scores. Serve the result through
// the public results page without creating an election or submitting ballots.
async function openDistribution(page: Page, scores: (number | null)[][], seats = 1, visible = scores) {
  const candidates = scores[0].length === 4 ? ['A', 'B', 'C', 'D'] : ['Adam', 'Bob', 'Cal'];
  const response = await page.request.post('/API/Sandbox', {
    data: { candidates, cvr: scores, num_winners: seats, votingMethod: 'STAR' },
  });
  expect(response.ok()).toBeTruthy();
  const { results } = await response.json();
  const election_id = 'example903';
  const race_id = 'practice';
  const election = {
    election_id, title: 'Practice election', state: 'closed', owner_id: 'example',
    settings: { term_type: 'election', voter_authentication: {}, voter_access: 'open', public_results: true },
    races: [{
      race_id, title: 'Practice race', voting_method: 'STAR', num_winners: seats,
      candidates: candidates.map(name => ({ candidate_id: name, candidate_name: name })),
    }],
  };
  const ballots = visible.map((row, i) => ({
    ballot_id: String(i), election_id,
    votes: [{ race_id, scores: row.map((score, j) => ({ candidate_id: candidates[j], score })) }],
  }));
  const base = '**/API/Election/' + election_id;
  await page.route(base, route => route.fulfill({ json: {
    election, precinctFilteredElection: election, voterAuth: { permissions: [] },
  } }));
  await page.route(base + '/exists', route => route.fulfill({ json: { exists: true } }));
  await page.route(base + '/anonymizedBallots', route => route.fulfill({ json: { ballots } }));
  await page.route('**/API/ElectionResult/' + election_id, route =>
    route.fulfill({ json: { election, results: [results] } }));
  await page.goto('/' + election_id + '/results');
  await page.getByText('Race Details', { exact: true }).click();
  await page.getByText('Stats for Nerds', { exact: true }).click();
  // Opening Stats for Nerds scrolls the page. Use the keyboard so the
  // pointer cannot land outside the list while the panel is moving.
  // Hovering over the chart changes its labels to raw counts.
  await page.mouse.move(0, 0);
  await page.getByRole('combobox').last().press('Enter');
  await page.getByRole('option', { name: 'Equal Support by Score' }).press('Enter');
  return page.locator('.graph').filter({ hasText: 'Equal Support by Score' });
}

test('a tie between two other choices is not equal support for the finalists', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const chart = await openDistribution(page, [[1, 1, 2]]);
  await expect(page.getByText('1 voter', { exact: true })).toBeVisible();
  const runoff = page.locator('.graph').filter({ hasText: 'Automatic Runoff Round' });
  const bar = await runoff.getByText('Equal Support', { exact: true }).boundingBox();
  const legend = await runoff.getByText(/majority threshold/i).boundingBox();
  expect(legend!.y).toBeGreaterThan(bar!.y + bar!.height);
  await expect(chart).toContainText('No counted ballots gave Cal and Adam the same score.');
  await expect(chart.locator('.recharts-wrapper')).toHaveCount(0);
});

test('only counted ballots with equal finalist scores supply the percentages', async ({ page }) => {
  const chart = await openDistribution(page, [[5, 5, 0], [null, 0, 1], [4, 3, 0], [3, 3, 3]]);
  await expect(page.getByText(/^4 voters/)).toBeVisible();
  await expect(chart).toContainText('2 counted ballots gave Adam and Bob the same score.');
  await expect(chart.getByText('50%', { exact: true })).toHaveCount(2);
  await chart.locator('.recharts-wrapper').hover();
  await expect(chart.getByText('1', { exact: true })).toHaveCount(2);
});

test('each Bloc STAR seat uses its own runoff pair, including a last uncontested seat', async ({ page }) => {
  const chart = await openDistribution(page, [[1, 1, 2]], 3);
  await expect(chart).toContainText('No counted ballots gave Cal and Adam the same score.');
  await expect(chart).toContainText('One counted ballot gave Adam and Bob the same score.');
  await expect(chart.getByText('100%', { exact: true })).toHaveCount(1);
  await expect(chart).toContainText('Bob is the only');
  await expect(chart.locator('.recharts-wrapper')).toHaveCount(1);
});

test('missing ballot details do not imply zero equal support', async ({ page }) => {
  const chart = await openDistribution(page, [[5, 5, 0]], 1, []);
  await expect(chart).toContainText('The score breakdown is unavailable.');
  await expect(chart.locator('.recharts-wrapper')).toHaveCount(0);
});

test('all equal support has no percentage between finalists or majority line', async ({ page }) => {
  const chart = await openDistribution(page, [[5, 5, 5, 4], [5, 5, 5, 5]]);
  await expect(page.getByText('(includes 1 abstention)', { exact: true })).toBeVisible();
  await expect(page.getByText(/The runoff tied 0–0/)).toBeVisible();
  await expect(page.getByText(/majority threshold/i)).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(/NaN|Infinity/);
  const rows = page.locator('.starRunoffTable').getByRole('row');
  await expect(rows.nth(1).getByRole('cell')).toHaveText(['A', '0', '0%', '—']);
  await expect(rows.nth(2).getByRole('cell')).toHaveText(['B', '0', '0%', '—']);
  await expect(rows.nth(3).getByRole('cell')).toHaveText(['Equal Support', '1', '100%', '']);
  await expect(rows.nth(4).getByRole('cell')).toHaveText(['Total', '1', '100%', '—']);
  await expect(chart).toContainText('One counted ballot gave A and B the same score.');
});
