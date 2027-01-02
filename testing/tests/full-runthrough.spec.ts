import { test, expect } from '@playwright/test';

import { API_BASE_URL, setFeatureFlags } from './helperfunctions';
let electionId = '';

test('Full Runthrough', async ({ page }) => {
	await page.goto('/');

	// Fill out form
	await page.getByRole('button', { name: 'Create Election' }).click();
	await page.getByRole('radio', { name: 'Poll' }).check();
	await page.getByRole('radio', { name: 'More than one' }).check();
	await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Playwright Test Election');
	await page.getByRole('button', { name: 'Next' }).first().click();

	// Multi-race "Next" now applies sensible defaults (open access, device-ID auth)
	// and navigates directly to /admin/build_ballot.
	await expect(page).toHaveURL(/\/admin\/build_ballot/, { timeout: 5000 });
	const url = page.url();
	const urlArray = url.split('/');
	electionId = urlArray[urlArray.length - 3];
	// Auth settings moved to Manage Voters page
	await page.getByRole('link', { name: 'Manage Voters' }).click();
	await expect(page.getByRole('radio', { name: 'device' })).toBeChecked();
	await page.getByRole('link', { name: 'Admin Home' }).click();
	await expect(page.getByText('draft')).toBeVisible({ timeout: 2000 });
	await page.getByRole('button', { name: 'Edit Election Details' }).click();
	await page.getByRole('textbox', { name: 'Title' }).fill('Playwright Test Election Updated');
	await page.getByRole('textbox', { name: 'Election Description' }).fill('Playwright Test Election Description');
	await page.getByLabel('Enable Start/End Times?').click();
	await page.getByLabel('Time Zone').click();
	await page.getByRole('option', { name: 'Hawaii' }).click();
	const endTimeInput = await page.getByRole('textbox', { name: 'End Time' });
	const box = await endTimeInput.boundingBox();
	if (!box) {
		throw new Error('Could not find bounding box for end time input');
	}
	const { width, height } = box;
	await endTimeInput.click({
		position: {
			x: 0.75 * width,
			y: 16,
		},
	});
	await endTimeInput.pressSequentially('12122050');
	await page.getByRole('button', { name: 'Save' }).click();

	// Adding Race 1
	await page.getByRole('link', { name: 'Build Ballot' }).click();
	await page.getByRole('button', { name: 'Add Race' }).click();
	await page.getByRole('textbox', { name: 'Title' }).fill('Race 1');
	await page.getByRole('button', { name: /Description/ }).click();
	await page
		.getByRole('textbox', { name: 'Description' })
		.fill('Race 1 Description');
	await page.getByRole('button', { name: 'Select the voting method' }).click();
	await page.getByRole('radio', { name: 'Single-Winner' }).check();
	await page.getByRole('radio', { name: 'STAR Voting' }).click();
	await expect(page.getByRole('button', { name: 'Delete Candidate Number 2' })).toBeDisabled();
	await expect(
		page.getByRole('button', { name: 'Drag Candidate Number 2' })
	).toBeDisabled();
	for (let i = 1; i <= 6; i++) {
		await expect(page.getByRole('textbox', { name: `Candidate ${i} Name` })).toBeEnabled();
		await page.getByRole('textbox', { name: `Candidate ${i} Name` }).fill(`Candidate ${i}`);
		await page.getByRole('textbox', { name: `Candidate ${i} Name` }).blur();
	}
	await page.getByRole('button', { name: 'Save' }).click();

	// Adding Race 2
	await page
		.getByRole('button', { name: 'Add Race' })
		.click({ timeout: 10000 });
	const raceDialog = await page.getByRole('dialog', { name: 'Edit Race' });
	await raceDialog.getByRole('textbox', { name: 'Title' }).fill('Race 2');
	await raceDialog.getByRole('textbox', { name: 'Title' }).blur();
	await raceDialog.getByRole('button', { name: /Description/ }).click();
	await raceDialog
		.getByRole('textbox', { name: 'Description' })
		.fill('Race 2 Description');
	await raceDialog.getByRole('textbox', { name: 'Description' }).blur();
	await raceDialog.getByRole('button', { name: 'Select the voting method' }).click();
	await raceDialog.getByRole('radio', { name: 'Single-Winner' }).check();
	await raceDialog.getByLabel('Ranked Robin').click();
	for (let i = 1; i <= 10; i++) {
		await raceDialog
			.getByRole('textbox', { name: `Candidate ${i} Name` }).fill(`Candidate ${i}`);
		await raceDialog
			.getByRole('textbox', { name: `Candidate ${i} Name` }).blur();
	}
	await raceDialog.getByRole('button', { name: 'Drag Candidate Number 10' }).click();
	await raceDialog.getByRole('button', { name: 'Delete Candidate Number 10' }).click();
	await expect(raceDialog.getByLabel('Candidate 11 Form')).not.toBeVisible();
	await raceDialog.getByRole('textbox', { name: `Candidate 10 Name` }).fill(`Candidate 10`);
	await raceDialog.getByRole('textbox', { name: `Candidate 10 Name` }).blur();
	const dragSource = await raceDialog.getByRole('button', { name: 'Drag Candidate Number 10' });
	const dragTarget = await raceDialog.getByRole('button', { name: 'Drag Candidate Number 6' });
	await dragSource.dragTo(dragTarget);
	await expect(raceDialog.getByRole('textbox', { name: 'Candidate 6 Name' })).toHaveValue(
		'Candidate 10'
	);
	await raceDialog.getByRole('button', { name: 'Save' }).click();

	// Election Settings. The rank limit only applies to ranked races, so it is greyed out
	// until one exists (race 2 is Ranked Robin). It is an inline segmented control, one
	// toggle button per value, each labelled "<n> ranks"; pick "8". The control is behind
	// the RANK_LIMIT flag, but a custom limit stays visible after the organizer turns it off.
	await page.getByRole('link', { name: 'Settings' }).click();
	await expect(page.getByRole('switch', { name: /Allow Preliminary Results/ })).toBeVisible();
	await expect(page.getByRole('group', { name: 'Rank Limit' })).toHaveCount(0);
	// No race uses draggable ballots, so its setting goes in the "not used" box. The box is
	// hidden when the flags leave nothing to put in it.
	const notUsed = page.getByRole('group', { name: /Not used by this/ });
	await expect(notUsed).toHaveCount(0);
	await setFeatureFlags(page, { RANK_LIMIT: true, DRAGGABLE_BALLOT: true });
	await expect(notUsed.getByRole('switch', { name: /Use Draggable Ballots/ })).toBeDisabled();
	const rankEight = page.getByRole('button', { name: '8 ranks' });
	const saved = page.waitForResponse(`**/API/Election/${electionId}/edit`);
	await rankEight.click();
	expect((await saved).status()).toBe(200);
	await setFeatureFlags(page, {});
	await expect(notUsed).toHaveCount(0);
	await expect(rankEight).toHaveAttribute('aria-pressed', 'true');
	// Allow results to be revealed while voting is still open.
	const allowPreliminary = page.getByRole('switch', { name: /Allow Preliminary Results/ });
	await allowPreliminary.check();
	await expect(allowPreliminary).toBeChecked();

	// Finalize
	await page.getByRole('link', { name: 'Publish & Share' }).click();
	await page.getByRole('button', { name: 'Finalize Poll'}).click();
	await page.getByRole('button', { name: 'Submit'}).click();
	// Close the "finalized" success dialog
	await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();

	// Results start hidden, so reveal them (still on Publish & Share). The election is
	// open, so the dialog is the preliminary-results warning; confirm it.
	const published = page.waitForResponse(response =>
		response.url().endsWith(`/API/Election/${electionId}/setPublicResults`) &&
		response.request().method() === 'POST'
	);
	await page.getByRole('switch', { name: /Reveal Results/ }).click();
	await expect(page.getByRole('dialog')).toContainText('preliminary results');
	await page.getByRole('button', { name: 'Submit' }).click();
	expect((await (await published).json()).election.settings.public_results).toBe(true);

	// Vote
	await page.getByRole('link', { name: 'Live Ballot' }).click();
	const vote = async (page) => {
		await page.getByRole('link', { name: 'Vote', exact: true }).click();
		await page.waitForURL(`**/${electionId}/vote`)

		await page.getByRole('radio', { name: 'Score Candidate 1 5' }).click();
		await page.getByRole('radio', { name: 'Score Candidate 2 4' }).click();
		await page.getByRole('radio', { name: 'Score Candidate 3 3' }).click();
		await page.getByRole('radio', { name: 'Score Candidate 4 2' }).click();
		await page.getByRole('radio', { name: 'Score Candidate 5 1' }).click();
		await page.getByRole('radio', { name: 'Score Candidate 6 0' }).click();

		await page.getByRole('button', { name: 'Next' }).click();
		//check that the highest rank is 8
		const columnHeadings = await page.locator('.column-headings');
		const columnHeadingElements = await columnHeadings.evaluateAll(
			(elements) => elements.map((element) => element.textContent)
		);
		expect(columnHeadingElements.length).toBe(8);

		await page.getByRole('radio', { name: 'Rank Candidate 1 8' }).click();
		await page.getByRole('radio', { name: 'Rank Candidate 2 7' }).click();
		await page.getByRole('radio', { name: 'Rank Candidate 3 6' }).click();
		await page.getByRole('radio', { name: 'Rank Candidate 4 5' }).click();
		await page.getByRole('radio', { name: 'Rank Candidate 5 4' }).click();
		await page.getByRole('radio', { name: 'Rank Candidate 10 3' }).click();
		await page.getByRole('radio', { name: 'Rank Candidate 6 2' }).click();
		await page.getByRole('radio', { name: 'Rank Candidate 7 1' }).click();
		await page.getByRole('button', { name: 'Submit' }).click();
		await page.getByRole('button', { name: 'Submit' }).click();
	};
	await vote(page);
	await page.waitForTimeout(200) // give the backend a short window to process to ensure that the most recent vote is reflected in the results page
	await page.goto(`/${electionId}/results`);
	await expect(page.getByText('Candidate 1 wins!')).toBeVisible({
		timeout: 10000,
	});
});


test.afterEach(async ({ request }) => {
	//delete election when finished
	if (electionId) {
		await request.delete(`${API_BASE_URL}/election/${electionId}`);
		console.log(`deleted election: ${electionId}`);
	}
});
