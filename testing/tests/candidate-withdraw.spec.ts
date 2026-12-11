import { test, expect } from '@playwright/test';

import { API_BASE_URL } from './helperfunctions';
let electionId = '';

// A candidate who withdraws after the election is finalized stays on the ballot
// voters see, but is left out of the results, and the audit log records it.
test('Withdraw a candidate after voting has started', async ({ page }) => {
	await page.goto('/');

	await page.getByRole('button', { name: 'Create Election' }).click();
	await page.getByRole('radio', { name: 'Poll' }).check();
	await page.getByRole('radio', { name: 'More than one' }).check();
	await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Playwright Withdrawal Election');
	await page.getByRole('button', { name: 'Next' }).first().click();
	await expect(page).toHaveURL(/\/admin\/build_ballot/, { timeout: 5000 });
	const urlArray = page.url().split('/');
	electionId = urlArray[urlArray.length - 3];

	// Preliminary results on, so the results page is visible while the poll is open
	await page.getByRole('link', { name: 'Settings' }).click();
	const prelimResults = page.getByRole('switch', { name: /Show Preliminary Results/ });
	await prelimResults.click();
	await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click();
	await expect(prelimResults).toBeChecked();

	await page.getByRole('link', { name: 'Build Ballot' }).click();
	await page.getByRole('button', { name: 'Add Race' }).click();
	await page.getByRole('textbox', { name: 'Title' }).fill('Treasurer');
	await page.getByRole('button', { name: 'Select the voting method' }).click();
	await page.getByRole('radio', { name: 'Single-Winner' }).check();
	await page.getByRole('radio', { name: 'STAR Voting' }).click();
	for (let i = 1; i <= 3; i++) {
		await page.getByRole('textbox', { name: `Candidate ${i} Name` }).fill(`Candidate ${i}`);
		await page.getByRole('textbox', { name: `Candidate ${i} Name` }).blur();
	}
	await page.getByRole('button', { name: 'Save' }).click();

	// No withdrawing in a draft: the candidate can simply be deleted there
	await expect(page.getByRole('button', { name: 'Withdraw: Candidate 1' })).toHaveCount(0);

	await page.getByRole('link', { name: 'Publish & Share' }).click();
	await page.getByRole('button', { name: 'Finalize Poll' }).click();
	await page.getByRole('button', { name: 'Submit' }).click();

	// Vote: Candidate 1 is the clear favourite
	await page.getByRole('link', { name: 'Live Ballot' }).click();
	await page.getByRole('link', { name: 'Vote', exact: true }).click();
	await page.waitForURL(`**/${electionId}/vote`);
	await page.getByRole('radio', { name: 'Score Candidate 1 5' }).click();
	await page.getByRole('radio', { name: 'Score Candidate 2 3' }).click();
	await page.getByRole('radio', { name: 'Score Candidate 3 1' }).click();
	await page.getByRole('button', { name: 'Submit' }).click();
	await page.getByRole('button', { name: 'Submit' }).click();
	await page.waitForTimeout(200);
	await page.goto(`/${electionId}/results`);
	await expect(page.getByText('Candidate 1 wins!')).toBeVisible({ timeout: 10000 });
	await expect(page.locator('.withdrawnNote')).toHaveCount(0);

	// Withdraw Candidate 1, with an explanation for the audit log
	await page.goto(`/${electionId}/admin/build_ballot`);
	await page.getByRole('button', { name: 'Withdraw: Candidate 1' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByText('Withdraw Candidate 1?')).toBeVisible();
	await dialog.getByRole('textbox', { name: 'Explanation (optional)' }).fill('Moved out of the district');
	await dialog.getByRole('button', { name: 'Withdraw' }).click();
	await expect(page.getByRole('button', { name: 'Reinstate: Candidate 1' })).toBeVisible();
	await expect(page.getByText('Withdrawn', { exact: true })).toBeVisible();

	// Results are tabulated without them, and say so
	await page.goto(`/${electionId}/results`);
	await expect(page.getByText('Candidate 2 wins!')).toBeVisible({ timeout: 10000 });
	await expect(page.locator('.withdrawnNote')).toHaveText('Candidate 1 withdrew and is not included in these results. Votes for them were ignored.');

	// The ballot voters see is unchanged
	await page.goto(`/${electionId}/vote`);
	await expect(page.getByRole('radio', { name: 'Score Candidate 1 5' })).toBeVisible();

	// The audit log records it, with the explanation
	await page.goto(`/${electionId}/history`);
	await expect(page.getByText('Candidate 1 withdrew from "Treasurer" and is no longer counted')).toBeVisible();
	await expect(page.getByText('Moved out of the district')).toBeVisible();

	// Reinstating brings the original result back
	await page.goto(`/${electionId}/admin/build_ballot`);
	await page.getByRole('button', { name: 'Reinstate: Candidate 1' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Reinstate' }).click();
	await expect(page.getByRole('button', { name: 'Withdraw: Candidate 1' })).toBeVisible();
	await page.goto(`/${electionId}/results`);
	await expect(page.getByText('Candidate 1 wins!')).toBeVisible({ timeout: 10000 });
	await expect(page.locator('.withdrawnNote')).toHaveCount(0);
});

test.afterEach(async ({ request }) => {
	if (electionId) {
		await request.delete(`${API_BASE_URL}/election/${electionId}`);
		console.log(`deleted election: ${electionId}`);
	}
});
