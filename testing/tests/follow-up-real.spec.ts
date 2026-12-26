import { test, expect, APIRequestContext, Page } from '@playwright/test';
import { randomUUID } from 'crypto';
import { Client } from 'pg';
import { API_BASE_URL } from './helperfunctions';

// The follow-up form with the real backend and database. follow-up.spec.ts covers the details with a stand-in API.

// The link works without a login
test.use({ storageState: { cookies: [], origins: [] } });

const { DATABASE_URL, CI } = process.env;
test.skip(!DATABASE_URL && !CI, 'Needs DATABASE_URL in testing/.env (see sample.env)');

// Nothing public gives out a token, so this adds a Follow-up to the database itself, like the follow_up_link script
// does. The owner is new each time, because all of an owner's elections share one Account.
const createLink = async (request: APIRequestContext, title: string) => {
    if (!DATABASE_URL) throw new Error('DATABASE_URL is missing: docker-compose.yml should set it');
    const response = await request.post(`${API_BASE_URL}/elections`, {
        data: {
            Election: {
                title, owner_id: randomUUID(), description: '', state: 'draft', frontend_url: '', is_public: false,
                races: [{
                    title: 'Race 1', race_id: randomUUID(), num_winners: 1, voting_method: 'STAR',
                    candidates: ['Ada', 'Grace'].map(candidate_name => ({ candidate_id: randomUUID(), candidate_name })),
                }],
                settings: {
                    voter_authentication: { voter_id: false, email: false, ip_address: false },
                    ballot_updates: false, public_results: true, time_zone: 'America/Denver', random_candidate_order: false,
                    require_instruction_confirmation: true, term_type: 'election', voter_access: 'open',
                },
            },
        },
    });
    await expect(response).toBeOK();
    const { election } = await response.json();

    const token = randomUUID().replaceAll('-', '');
    const database = new Client({ connectionString: DATABASE_URL });
    await database.connect();
    try {
        await database.query(
            `INSERT INTO "followUpsDB" (follow_up_id, election_id, token, update_date, head, updated_by) VALUES ($1, $2, $3, $4, true, 'end-to-end test')`,
            [`fu-${randomUUID()}`, election.election_id, token, Date.now().toString()],
        );
    } finally {
        await database.end();
    }
    return `/follow_up/${token}`;
};

const save = async (page: Page) => {
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Everything is saved')).toBeVisible();
};

test('open the link from Yes, save, return, edit, and delete a quote', async ({ page, request }) => {
    await page.route(/matomo/, route => route.abort());
    const link = await createLink(request, 'Riverside Co-op board election');
    const yes = page.getByRole('radiogroup', { name: 'Display your logo?' }).getByRole('radio', { name: 'Yes' });
    const organization = page.getByLabel('Organization name');
    const ballots = page.getByRole('switch', { name: 'Anonymized ballots' });
    const feedback = page.getByLabel('What could we do better?');
    const thankYou = page.getByRole('heading', { name: 'Thank you!' });

    await page.goto(`${link}/yes`);
    await expect(page.getByRole('heading', { name: 'Thanks for using BetterVoting!' })).toBeVisible();
    await expect(page.getByText('“Riverside Co-op board election”')).toBeVisible();
    await expect(yes).toBeChecked();
    await organization.fill('Riverside Co-op');
    await page.getByLabel('Your quote').fill('Easy to use');
    await page.getByLabel('Your name').fill('Ada');
    await feedback.fill('More colors');
    await save(page);
    await expect(thankYou).toBeVisible();

    await page.goto(`${link}/yes`);
    await expect(thankYou).toBeVisible();
    await expect(page.getByText('Everything is saved')).toBeVisible();
    await expect(organization).toHaveValue('Riverside Co-op');
    await expect(ballots).toBeChecked();
    await expect(feedback).toHaveValue('More colors');
    await expect(page.getByText('“Easy to use”')).toBeVisible();

    await ballots.click();
    await page.getByRole('button', { name: 'Edit' }).click();
    await page.getByLabel('Your quote').fill('Very easy to use');
    await expect(page.getByText('You have unsaved changes')).toBeVisible();
    await page.reload();
    await expect(page.getByText("but it isn't saved yet")).toBeVisible();
    await expect(page.getByLabel('Your quote')).toHaveValue('Very easy to use');
    await save(page);

    await page.goto(link);
    await expect(ballots).not.toBeChecked();
    await expect(page.getByText('“Very easy to use”')).toBeVisible();
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Delete quote' }).click();
    await expect(page.getByText('Quote deleted')).toBeVisible();

    await page.reload();
    await expect(page.getByText('Everything is saved')).toBeVisible();
    await expect(organization).toHaveValue('Riverside Co-op');
    await expect(page.getByText('Very easy to use')).toBeHidden();
    await expect(page.getByLabel('Your quote')).toHaveValue('');
});
