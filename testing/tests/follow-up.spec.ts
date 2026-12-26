import { test, expect, Page } from '@playwright/test';

// The follow-up form in a real browser, with a stand-in for its API: real links are only made by a script on
// the server. What the API does with these requests is tested in packages/backend/src/test/followUp*.test.ts.

// The link works without a login
test.use({ storageState: { cookies: [], origins: [] } });

const TOKEN = 'testtoken';
const LOGO_URL = 'https://images.test/logo.png';
const unanswered = {
    show_organization: null, organization_name: null, logo: null,
    consent_basic_info: null, consent_ballots: null,
    case_study_interest: null, private_feedback: null,
};
type Form = { answers: Record<string, boolean | string | null>, election_title: string, results_are_public: boolean, has_quotes: boolean, version: string };

const openForm = async (page: Page, { path = '', answers = {}, ...changes }: { path?: string } & Partial<Form> = {}) => {
    let form: Form = {
        answers: { ...unanswered, ...answers },
        election_title: 'Riverside Co-op board election', results_are_public: true, has_quotes: false, version: '1', ...changes,
    };
    const saves: Form['answers'][] = [];
    const uploads: Buffer[] = [];
    await page.route(/matomo/, route => route.abort());
    await page.route(LOGO_URL, route => route.fulfill({ contentType: 'image/png', body: uploads.at(-1) }));
    await page.route(`**/API/FollowUp/${TOKEN}`, async route => {
        if (route.request().method() === 'POST') {
            const body = route.request().postDataJSON();
            expect(body.expected_version).toBe(form.version);
            saves.push(body.answers);
            form = { ...form, answers: body.answers, version: `${saves.length + 1}` };
        }
        await route.fulfill({ json: form });
    });
    await page.route(`**/API/FollowUp/${TOKEN}/images`, async route => {
        const body = route.request().postDataBuffer()!;
        // The one file in the multipart body: after the blank line, up to the closing boundary
        uploads.push(body.subarray(body.indexOf('\r\n\r\n') + 4, body.lastIndexOf('\r\n--')));
        await route.fulfill({ json: { url: LOGO_URL } });
    });
    await page.goto(`/follow_up/${TOKEN}${path}`);
    await expect(page.getByRole('heading', { name: 'Display your logo?' })).toBeVisible();
    return { saves, uploads };
};
const save = async (page: Page) => {
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Everything is saved')).toBeVisible();
};
const logoQuestion = (page: Page, answer: 'Yes' | 'No') => page.getByRole('radiogroup', { name: 'Display your logo?' }).getByRole('radio', { name: answer });
const basicInfo = (page: Page) => page.getByRole('switch', { name: 'Basic information' });
const ballots = (page: Page) => page.getByRole('switch', { name: 'Anonymized ballots' });

test.describe('Display your logo', () => {
    for (const [path, answer, value] of [['/yes', 'Yes', true], ['/no', 'No', false]] as const) {
        test(`a link ending in ${path} fills in ${answer}, and only Save saves it`, async ({ page }) => {
            const { saves } = await openForm(page, { path });
            await expect(logoQuestion(page, answer)).toBeChecked();
            expect(saves).toHaveLength(0);
            await save(page);
            expect(saves).toMatchObject([{ show_organization: value }]);
        });
    }

    test('starts unanswered, and Yes asks for the name and logo', async ({ page }) => {
        await openForm(page);
        await expect(logoQuestion(page, 'Yes')).not.toBeChecked();
        await expect(logoQuestion(page, 'No')).not.toBeChecked();
        await expect(page.getByLabel('Organization name')).toBeHidden();
        await logoQuestion(page, 'Yes').check();
        await expect(page.getByLabel('Organization name')).toBeVisible();
        await expect(page.getByLabel('Add logo')).toBeAttached();
    });

    for (const has_quotes of [false, true]) {
        test(`changing a saved Yes to No says what comes down, ${has_quotes ? 'with' : 'without'} quotes`, async ({ page }) => {
            await openForm(page, { has_quotes, answers: { show_organization: true, organization_name: 'Co-op' } });
            const notice = page.getByText("When you save, your organization's name and logo come off our pages");
            await expect(notice).toBeHidden();
            await logoQuestion(page, 'No').check();
            await expect(notice).toHaveText(`When you save, your organization's name and logo come off our pages${has_quotes ? ', including from your quotes' : ''}.`);
            await save(page);
            await expect(notice).toBeHidden();
        });
    }

    // The same picture in every format: a red left half and a transparent right half
    const shapes = '<rect width="100" height="100" fill="red"/>';
    const xmlns = 'xmlns="http://www.w3.org/2000/svg"';
    const files: { name: string, svg?: string, size: [number, number] }[] = [
        { name: 'a large transparent PNG', size: [1000, 500] },
        { name: 'an SVG', svg: `<svg ${xmlns} width="20" height="10" viewBox="0 0 200 100">${shapes}</svg>`, size: [1000, 500] },
        { name: 'an SVG with no width or height', svg: `<svg ${xmlns} viewBox="0 0 200 100">${shapes}</svg>`, size: [1000, 500] },
        { name: 'an SVG sized in percent', svg: `<svg ${xmlns} width="100%" height="100%" viewBox="0 0 200 100" style="width:100%">${shapes}</svg>`, size: [1000, 500] },
        { name: 'an SVG with no viewBox', svg: `<svg ${xmlns} width="200px" height="100px">${shapes}</svg>`, size: [1000, 500] },
    ];
    for (const { name, svg, size } of files) {
        test(`${name} is uploaded as a PNG that keeps its transparency`, async ({ page }) => {
            const { saves, uploads } = await openForm(page, { path: '/yes' });
            const png = () => page.evaluate(() => {
                const canvas = document.createElement('canvas');
                Object.assign(canvas, { width: 2000, height: 1000 });
                const context = canvas.getContext('2d')!;
                context.fillStyle = 'red';
                context.fillRect(0, 0, 1000, 1000);
                return canvas.toDataURL('image/png').split(',')[1];
            });
            await page.getByLabel('Add logo').setInputFiles(svg
                ? { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) }
                : { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(await png(), 'base64') });
            await expect(page.getByRole('img', { name: 'Your logo' })).toBeVisible();

            expect(uploads).toHaveLength(1);
            expect(uploads[0].subarray(1, 4).toString()).toBe('PNG');
            const uploaded = await page.evaluate(async base64 => {
                const image = new Image();
                image.src = `data:image/png;base64,${base64}`;
                await image.decode();
                const canvas = document.createElement('canvas');
                Object.assign(canvas, { width: image.width, height: image.height });
                const context = canvas.getContext('2d')!;
                context.drawImage(image, 0, 0);
                const pixel = (x: number) => [...context.getImageData(Math.floor(image.width * x), Math.floor(image.height / 2), 1, 1).data];
                return { size: [image.width, image.height], left: pixel(0.25), right: pixel(0.75) };
            }, uploads[0].toString('base64'));
            expect(uploaded).toEqual({ size, left: [255, 0, 0, 255], right: [0, 0, 0, 0] });

            await page.getByLabel('Organization name').fill('Riverside Co-op');
            await save(page);
            expect(saves).toMatchObject([{ show_organization: true, organization_name: 'Riverside Co-op', logo: LOGO_URL }]);
        });
    }

    test('a wide logo is shown whole, and can be removed', async ({ page }) => {
        const { saves } = await openForm(page, { path: '/yes' });
        await page.getByLabel('Add logo').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(`<svg ${xmlns} viewBox="0 0 200 100">${shapes}</svg>`) });
        const box = await page.getByRole('img', { name: 'Your logo' }).boundingBox();
        expect(box!.width / box!.height).toBeCloseTo(2, 1);
        await page.getByRole('button', { name: 'Remove' }).click();
        await expect(page.getByLabel('Add logo')).toBeAttached();
        await save(page);
        expect(saves).toMatchObject([{ logo: null }]);
    });

    test('a file that is not an image says so and changes nothing', async ({ page }) => {
        const { uploads } = await openForm(page, { path: '/yes' });
        for (const name of ['broken.png', 'broken.svg']) {
            await page.getByLabel('Add logo').setInputFiles({ name, mimeType: name.endsWith('svg') ? 'image/svg+xml' : 'image/png', buffer: Buffer.from('<svg nope') });
            await expect(page.getByText("This image couldn't be read")).toBeVisible();
            await page.getByRole('button', { name: 'Close' }).click();
        }
        expect(uploads).toHaveLength(0);
        await expect(page.getByLabel('Add logo')).toBeAttached();
    });
});

test.describe('Share your election', () => {
    test('both switches start on and are saved as shown', async ({ page }) => {
        const { saves } = await openForm(page);
        await expect(page.getByText('Whatever you leave on can be shared publicly for “Riverside Co-op board election”.')).toBeVisible();
        await expect(basicInfo(page)).toBeChecked();
        await expect(ballots(page)).toBeChecked();
        await save(page);
        expect(saves).toMatchObject([{ consent_basic_info: true, consent_ballots: true }]);
    });

    test('turning off basic information turns off ballots', async ({ page }) => {
        const { saves } = await openForm(page);
        await basicInfo(page).click();
        await expect(ballots(page)).not.toBeChecked();
        await expect(ballots(page)).toBeDisabled();
        await save(page);
        expect(saves).toMatchObject([{ consent_basic_info: false, consent_ballots: false }]);
    });

    test('switches that were saved as off stay off', async ({ page }) => {
        await openForm(page, { answers: { consent_basic_info: true, consent_ballots: false } });
        await expect(basicInfo(page)).toBeChecked();
        await expect(ballots(page)).not.toBeChecked();
    });

    test('a title is never turned into a link', async ({ page }) => {
        await openForm(page, { election_title: '[Click](https://example.com) **now**' });
        await expect(page.getByText('“[Click](https://example.com) **now**”')).toBeVisible();
    });

    test('says when results are private, and links to no page that does not exist yet', async ({ page }) => {
        const note = page.getByText('Its results are private, so nothing here is shared unless you make them public.');
        await openForm(page);
        await expect(note).toBeHidden();
        await expect(page.locator('a[href*="/logos"], a[href*="/dataset"]')).toHaveCount(0);
        await page.unrouteAll();
        await openForm(page, { results_are_public: false });
        await expect(note).toBeVisible();
    });
});
