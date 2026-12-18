import { test, expect, Page } from '@playwright/test';

// Fills in the landing page wizard for a one-question poll and presses "Publish Now".
const publishQuickPoll = async (page: Page, title: string) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Create Election' }).click();
    const pollButton = page.getByRole('radio', { name: 'Poll' })
    await expect(pollButton).toBeInViewport({timeout: 2000});
    await pollButton.check();
    await page.getByRole('radio', { name: 'Just one' }).check();
    await page.getByRole('textbox', { name: 'Question Title' }).fill(title);
    await page.getByRole('textbox', { name: 'Question Title' }).blur();
    await page.getByRole('button', { name: 'Select the voting method' }).click();
    await page.getByRole('radio', { name: 'Single-Winner' }).check();
    await page.getByRole('radio', { name: 'STAR Voting' }).check();
    for (const [i, name] of ['Pear', 'Apple', 'Strawberry'].entries()) {
        await page.getByRole('textbox', { name: `Candidate ${i + 1} Name` }).fill(name);
        await page.getByRole('textbox', { name: `Candidate ${i + 1} Name` }).blur();
    }
    await page.getByRole('button', { name: 'Next' }).nth(2).click();
    await page.getByRole('button', { name: 'Publish Now' }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
}

const openMyPolls = async (page: Page) => {
    await page.getByRole('button', { name: 'Hello, Test' }).click();
    await page.getByRole('menuitem', { name: 'My Elections & Polls' }).click();
}

test.describe('Quick poll ownership', () => {
    test('Logged in: a "Publish Now" poll shows up in My Elections & Polls', async ({ page }) => {
        const title = `Owned Quick Poll ${Date.now()}`;
        await publishQuickPoll(page, title);

        // It already belongs to the account, so there is nothing to claim
        await expect(page.getByText('You created this poll')).toHaveCount(0);

        await openMyPolls(page);
        await expect(page.getByText(title)).toBeVisible();
    });

    test.describe('Logged out', () => {
        test.use({ storageState: { cookies: [], origins: [] } });

        test('a "Publish Now" poll can be claimed by signing in', async ({ page }) => {
            const title = `Claimed Quick Poll ${Date.now()}`;
            await publishQuickPoll(page, title);

            // Nobody administers it yet: no admin sidebar, but the creator is offered a way to keep it
            await expect(page.getByText('You created this poll')).toBeVisible();
            await page.getByRole('button', { name: 'Sign In', exact: true }).last().click();

            await page.fill('input[name="username"]', 'PlayWrightTest');
            await page.fill('input[name="password"]', 'test');
            await page.getByRole('button', { name: 'Sign In', exact: true }).click();

            await expect(page.getByText('Election has been claimed to your account')).toBeVisible();
            await expect(page.getByText(title)).toBeVisible();
        });
    });
});
