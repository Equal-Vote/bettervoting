import { test, expect, Page } from '@playwright/test';

// The follow-up form in a real browser, with a stand-in for its API: real links are only made by a script on
// the server. What the API does with these requests is tested in packages/backend/src/test/followUp*.test.ts.

// The link works without a login
test.use({ storageState: { cookies: [], origins: [] } });

const TOKEN = 'testtoken';
const LOGO_URL = 'https://images.test/logo.png';
const blankQuote = { quote_id: null, quote_text: '', author_name: null, author_title: null, author_photo: null };
const unanswered = {
    show_organization: null, organization_name: null, logo: null,
    consent_basic_info: null, consent_ballots: null,
    case_study_interest: null, private_feedback: null,
};
type Quote = Record<keyof typeof blankQuote, string | null>;
type Form = { answers: Record<string, boolean | string | null>, quotes: Quote[], election_title: string, results_are_public: boolean, has_quotes: boolean, version: string };

const openForm = async (page: Page, { path = '', answers = {}, ...changes }: { path?: string } & Partial<Form> = {}) => {
    let form: Form = {
        answers: { ...unanswered, ...answers },
        quotes: [], election_title: 'Riverside Co-op board election', results_are_public: true, has_quotes: false, version: '1', ...changes,
    };
    const saves: Form['answers'][] = [];
    const savedQuotes: Quote[][] = []; // what each save sent
    const deletes: string[] = [];
    const nextVersion = () => `${saves.length + deletes.length + 1}`;
    const uploads: Buffer[] = [];
    await page.route(/matomo/, route => route.abort());
    await page.route(LOGO_URL, route => route.fulfill({ contentType: 'image/png', body: uploads.at(-1) }));
    await page.route(`**/API/FollowUp/${TOKEN}`, async route => {
        if (route.request().method() === 'POST') {
            const body = route.request().postDataJSON();
            if (body.expected_version !== form.version) return route.fulfill({ status: 409, json: { error: 'Conflict' } });
            saves.push(body.answers);
            savedQuotes.push(body.quotes);
            const quotes = form.quotes.map(quote => body.quotes.find((edit: Quote) => edit.quote_id === quote.quote_id) ?? quote);
            const added = body.quotes.filter((quote: Quote) => !quote.quote_id && quote.quote_text).map((quote: Quote) => ({ ...quote, quote_id: `q-${saves.length}` }));
            form = { ...form, answers: body.answers, quotes: [...quotes, ...added], version: nextVersion() };
        }
        await route.fulfill({ json: form });
    });
    await page.route(`**/API/FollowUp/${TOKEN}/images`, async route => {
        const body = route.request().postDataBuffer()!;
        // The one file in the multipart body: after the blank line, up to the closing boundary
        uploads.push(body.subarray(body.indexOf('\r\n\r\n') + 4, body.lastIndexOf('\r\n--')));
        await route.fulfill({ json: { url: LOGO_URL } });
    });
    await page.route(`**/API/FollowUp/${TOKEN}/quotes/delete`, async route => {
        const { quote_id, expected_version } = route.request().postDataJSON();
        deletes.push(quote_id);
        const isUpToDate = expected_version === form.version;
        form = { ...form, quotes: form.quotes.filter(quote => quote.quote_id !== quote_id), version: nextVersion() };
        await route.fulfill({ json: { has_quotes: form.quotes.length > 0, version: isUpToDate ? form.version : expected_version } });
    });
    // As someone else with the same link
    const deleteElsewhere = (quote_id: string) => {
        deletes.push(quote_id);
        form = { ...form, quotes: form.quotes.filter(quote => quote.quote_id !== quote_id), version: nextVersion() };
    };
    const saveElsewhere = (answers: Form['answers'], quotes = form.quotes) => {
        form = { ...form, quotes, answers: { ...form.answers, ...answers }, version: `${form.version}-elsewhere` };
    };
    // As by following the link again
    const open = async (path = '') => {
        await page.goto(`/follow_up/${TOKEN}${path}`);
        await expect(page.getByRole('heading', { name: 'Display your logo?' })).toBeVisible();
    };
    await open(path);
    return { saves, savedQuotes, deletes, deleteElsewhere, saveElsewhere, uploads, open };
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

test.describe('Quote', () => {
    const quoteText = (page: Page) => page.getByLabel('Your quote');
    const addAnother = (page: Page) => page.getByRole('button', { name: 'Add another quote' });
    const feedback = (page: Page) => page.getByLabel('What could we do better?');
    const one = { ...blankQuote, quote_id: 'q-one', quote_text: 'Easy to use', author_name: 'Ada', author_title: 'Chair' };
    const two = { ...blankQuote, quote_id: 'q-two', quote_text: 'Clear results' };
    const deleteFirst = async (page: Page) => {
        await page.getByRole('button', { name: 'Delete' }).first().click();
        await page.getByRole('button', { name: 'Delete quote' }).click();
        await expect(page.getByText('Quote deleted')).toBeVisible();
    };

    test('its text alone is enough, and another can be added later', async ({ page }) => {
        const { savedQuotes } = await openForm(page);
        await expect(page.locator('a[href*="/quotes"]')).toHaveCount(0);
        await quoteText(page).fill('Easy to use');
        await save(page);
        expect(savedQuotes).toEqual([[{ ...blankQuote, quote_text: 'Easy to use' }]]);
        await expect(page.getByText('“Easy to use”')).toBeVisible();
        await expect(page.getByText('No name given')).toBeVisible();
        await expect(quoteText(page)).toBeHidden();

        await page.reload();
        await addAnother(page).click();
        await expect(quoteText(page)).toBeFocused();
        await expect(addAnother(page)).toBeHidden();
        await quoteText(page).fill('Clear results');
        await page.getByLabel('Your name').fill('Ada');
        await page.getByLabel('Your title').fill('Chair');
        await save(page);
        expect(savedQuotes[1]).toEqual([{ ...blankQuote, quote_text: 'Clear results', author_name: 'Ada', author_title: 'Chair' }]);
        await expect(page.getByText('“Easy to use”')).toBeVisible();
        await expect(page.getByText('Ada, Chair')).toBeVisible();
    });

    test('an empty card adds none', async ({ page }) => {
        const { savedQuotes } = await openForm(page, { quotes: [one] });
        await addAnother(page).click();
        await save(page);
        expect(savedQuotes.flat().filter(quote => quote.quote_text)).toHaveLength(0);
        await expect(addAnother(page)).toBeVisible();
    });

    test('a photo is uploaded as a small JPEG, fills the circle, and can be removed', async ({ page }) => {
        const { savedQuotes, uploads } = await openForm(page);
        const png = await page.evaluate(() => {
            const canvas = document.createElement('canvas');
            Object.assign(canvas, { width: 800, height: 400 });
            canvas.getContext('2d')!.fillRect(0, 0, 800, 400);
            return canvas.toDataURL('image/png').split(',')[1];
        });
        const pick = () => page.getByLabel('Add photo').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
        await pick();
        const photo = page.getByRole('img', { name: 'Your photo' });
        await expect(photo).toBeVisible();
        expect([...uploads[0].subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
        const box = await photo.boundingBox();
        expect(box!.width).toBeCloseTo(box!.height, 1);
        await page.getByRole('button', { name: 'Remove photo' }).click();
        await pick();
        await quoteText(page).fill('Easy to use');
        await save(page);
        expect(savedQuotes).toMatchObject([[{ author_photo: LOGO_URL }]]);
    });

    test('a photo that cannot be read says so', async ({ page }) => {
        const { uploads } = await openForm(page);
        await page.getByLabel('Add photo').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('nope') });
        await expect(page.getByText("This image couldn't be read")).toBeVisible();
        expect(uploads).toHaveLength(0);
    });

    test('a name without a quote is not dropped: Save asks for the quote', async ({ page }) => {
        const { saves, savedQuotes } = await openForm(page);
        await page.getByLabel('Your name').fill('Ada');
        await page.getByRole('button', { name: 'Save' }).click();
        await expect(page.getByText('Please write your quote, or clear the name, title and photo.')).toBeVisible();
        await expect(quoteText(page)).toBeFocused();
        expect(saves).toHaveLength(0);
        await quoteText(page).fill('Easy to use');
        await save(page);
        expect(savedQuotes).toMatchObject([[{ quote_text: 'Easy to use', author_name: 'Ada' }]]);
    });

    test('edits of several quotes and a new one are all kept, and an edit can be cancelled', async ({ page }) => {
        const { savedQuotes } = await openForm(page, { quotes: [one, two] });
        const edit = page.getByRole('button', { name: 'Edit' });
        await edit.first().click();
        await expect(quoteText(page)).toBeFocused();
        await expect(page.getByLabel('Your name')).toHaveValue('Ada');
        await quoteText(page).fill('Very easy');
        await edit.click(); // the other one
        await addAnother(page).click();
        await expect(quoteText(page)).toHaveCount(3);
        await quoteText(page).last().fill('A third');
        await quoteText(page).nth(1).fill('');
        await page.getByRole('button', { name: 'Save' }).click();
        await expect(page.getByText('Please write your quote, or delete it.')).toBeVisible();
        await page.getByRole('button', { name: 'Cancel' }).nth(1).click();
        await expect(page.getByText('“Clear results”')).toBeVisible();
        await save(page);
        expect(savedQuotes).toEqual([[{ ...one, quote_text: 'Very easy' }, { ...blankQuote, quote_text: 'A third' }]]);
        await expect(page.getByText('“Very easy”')).toBeVisible();
    });

    test('deleting asks first, applies without Save, and leaves everything unsaved as it was', async ({ page }) => {
        const { saves, savedQuotes, deletes } = await openForm(page, { quotes: [one, two], has_quotes: true });
        await feedback(page).fill('More colors');
        await page.getByRole('button', { name: 'Edit' }).last().click();
        await quoteText(page).fill('Very clear results');
        await addAnother(page).click();
        await page.getByLabel('Your name').last().fill('Grace');

        await page.getByRole('button', { name: 'Delete' }).first().click();
        await expect(page.getByText("It comes off our pages right away, and we'll stop using it anywhere else.")).toBeVisible();
        await page.getByRole('button', { name: 'Keep it' }).click();
        await expect(page.getByText('“Easy to use”')).toBeVisible();
        expect(deletes).toHaveLength(0);

        await deleteFirst(page);
        await expect(page.getByText('“Easy to use”')).toBeHidden();
        expect(deletes).toEqual(['q-one']);
        expect(saves).toHaveLength(0);
        await expect(feedback(page)).toHaveValue('More colors');
        await expect(quoteText(page).first()).toHaveValue('Very clear results');
        await expect(page.getByLabel('Your name').last()).toHaveValue('Grace');

        await quoteText(page).last().fill('Mine');
        await save(page);
        expect(saves).toMatchObject([{ private_feedback: 'More colors' }]);
        expect(savedQuotes).toMatchObject([[{ quote_text: 'Very clear results' }, { quote_text: 'Mine', author_name: 'Grace' }]]);
    });

    test('deleting the quote being edited removes its card', async ({ page }) => {
        const { savedQuotes } = await openForm(page, { quotes: [one] });
        await page.getByRole('button', { name: 'Edit' }).click();
        await quoteText(page).fill('Edited');
        await deleteFirst(page);
        await expect(quoteText(page)).toHaveValue('');
        await save(page);
        expect(savedQuotes).toEqual([[]]);
    });

    test('an edit is kept on screen when someone else deleted the quote', async ({ page }) => {
        const { saves, deleteElsewhere } = await openForm(page, { quotes: [one, two] });
        await page.getByRole('button', { name: 'Edit' }).first().click();
        await quoteText(page).fill('Edited');
        deleteElsewhere('q-one');
        await deleteFirst(page); // the other quote, from this page that's out of date
        await page.getByRole('button', { name: 'Save' }).click();
        await expect(page.getByText('Someone else saved changes through this link')).toBeVisible();
        await expect(quoteText(page)).toHaveValue('Edited');
        expect(saves).toHaveLength(0);
    });
});

const savedAnswers = { show_organization: true, organization_name: 'Co-op', consent_basic_info: true, consent_ballots: true };
const feedback = (page: Page) => page.getByLabel('What could we do better?');
const thankYou = (page: Page) => page.getByRole('heading', { name: 'Thank you!' });
const everythingSaved = (page: Page) => page.getByText('Everything is saved');
const unsavedChanges = (page: Page) => page.getByText('You have unsaved changes');
const canChange = (page: Page) => page.getByText('You can change or remove any of this later with the link in your email.');

test.describe('What is saved', () => {
    test('a first visit thanks them, and says nothing about saving until they change something', async ({ page }) => {
        await openForm(page, { path: '/yes' });
        await expect(page.getByRole('heading', { name: 'Thanks for using BetterVoting!' })).toBeVisible();
        await expect(unsavedChanges(page)).toBeHidden();
        await expect(everythingSaved(page)).toBeHidden();
        await feedback(page).fill('More colors');
        await expect(unsavedChanges(page)).toBeVisible();
        await feedback(page).fill('');
        await expect(page.getByRole('heading', { name: 'Thanks for using BetterVoting!' })).toBeVisible();
    });

    test('saving says so at the top of the page, to a screen reader too, and so does every later visit', async ({ page }) => {
        const { open } = await openForm(page);
        await save(page);
        await expect(thankYou(page)).toBeFocused();
        await expect(thankYou(page)).toBeInViewport();
        await expect(page.getByRole('status').filter({ hasText: 'Everything is saved' })).toBeVisible();
        await expect(canChange(page)).toBeVisible();
        await open();
        await expect(thankYou(page)).toBeVisible();
        await expect(everythingSaved(page)).toBeVisible();
        await expect(canChange(page)).toBeVisible();
        await expect(unsavedChanges(page)).toBeHidden();
    });

    test('every kind of change is unsaved until it is saved or undone', async ({ page }) => {
        const quote = { ...blankQuote, quote_id: 'q-one', quote_text: 'Easy to use' };
        await openForm(page, { answers: savedAnswers, quotes: [quote] });
        const changes: [change: () => Promise<void>, undo: () => Promise<void>][] = [
            [() => logoQuestion(page, 'No').check(), () => logoQuestion(page, 'Yes').check()],
            [() => page.getByLabel('Organization name').fill('Club'), () => page.getByLabel('Organization name').fill('Co-op')],
            [() => ballots(page).click(), () => ballots(page).click()],
            [() => feedback(page).fill('More colors'), () => feedback(page).fill('')],
        ];
        for (const [change, undo] of changes) {
            await expect(everythingSaved(page)).toBeVisible();
            await change();
            await expect(unsavedChanges(page)).toBeVisible();
            await expect(everythingSaved(page)).toBeHidden();
            await expect(thankYou(page)).toBeVisible();
            await undo();
            await expect(unsavedChanges(page)).toBeHidden();
        }
        // Opening a card changes nothing yet
        await page.getByRole('button', { name: 'Edit' }).click();
        await expect(everythingSaved(page)).toBeVisible();
        await page.getByLabel('Your quote').fill('Very easy');
        await expect(unsavedChanges(page)).toBeVisible();
        await save(page);
        await expect(unsavedChanges(page)).toBeHidden();
    });

    test('a link with another answer than the saved one is an unsaved change, and saving it settles it', async ({ page }) => {
        const { open, saves } = await openForm(page, { path: '/no', answers: savedAnswers });
        await expect(logoQuestion(page, 'No')).toBeChecked();
        await expect(unsavedChanges(page)).toBeVisible();
        await logoQuestion(page, 'Yes').check();
        await expect(everythingSaved(page)).toBeVisible();
        await open('/yes');
        await expect(everythingSaved(page)).toBeVisible();
        await open('/no');
        await save(page);
        expect(saves).toMatchObject([{ show_organization: false }]);
        // The address they came from said No. After changing their mind and saving that, a reload keeps it.
        await logoQuestion(page, 'Yes').check();
        await save(page);
        await page.reload();
        await expect(logoQuestion(page, 'Yes')).toBeChecked();
        await expect(everythingSaved(page)).toBeVisible();
    });

    // The answer belongs to the owner, so it can be saved through the link of another of their elections
    test('a link with another answer than the one saved through another election is an unsaved change, and is kept', async ({ page }) => {
        const answers = { show_organization: true, organization_name: 'Co-op' };
        const { open, saves } = await openForm(page, { path: '/no', answers });
        await expect(logoQuestion(page, 'No')).toBeChecked();
        await expect(unsavedChanges(page)).toBeVisible();
        await open();
        await expect(logoQuestion(page, 'No')).toBeChecked();
        await expect(unsavedChanges(page)).toBeVisible();

        await open('/yes');
        await expect(logoQuestion(page, 'Yes')).toBeChecked();
        await expect(unsavedChanges(page)).toBeHidden();
        await open('/no');
        await save(page);
        expect(saves).toMatchObject([{ show_organization: false }]);
    });

    test('an error from a failed save goes away once it is saved', async ({ page }) => {
        await openForm(page);
        await page.route(`**/API/FollowUp/${TOKEN}`, route => route.fulfill({ status: 500, json: { error: 'broken' } }), { times: 1 });
        await page.getByRole('button', { name: 'Save' }).click();
        await expect(page.getByText('Error making request')).toBeVisible();
        await expect(everythingSaved(page)).toBeHidden();
        await save(page);
        await expect(page.getByText('Error making request')).toBeHidden();
    });
});

test.describe('Unsaved answers', () => {
    const quoteText = (page: Page) => page.getByLabel('Your quote');
    const restored = (page: Page) => page.getByText("We kept what you typed last time in this browser, but it isn't saved yet. Press Save at the end of the page to save it.");
    const outdated = (page: Page) => page.getByText('The saved answers have changed since you were last here');
    const fillIn = (page: Page) => page.getByRole('button', { name: 'Fill in what I typed' });
    const discard = (page: Page) => page.getByRole('button', { name: 'Discard what I typed' });
    // Everything this site stored in the browser about follow-ups
    const stored = (page: Page) => page.evaluate(() => Object.entries(localStorage).filter(([key]) => /follow/i.test(key)));
    const one = { ...blankQuote, quote_id: 'q-one', quote_text: 'Easy to use', author_name: 'Ada' };
    const two = { ...blankQuote, quote_id: 'q-two', quote_text: 'Clear results' };

    test('come back with a notice, and are gone after saving', async ({ page }) => {
        const { open, saves, savedQuotes } = await openForm(page, { path: '/yes', quotes: [one] });
        await page.getByLabel('Organization name').fill('Riverside Co-op');
        await ballots(page).click();
        await feedback(page).fill('More colors');
        await page.getByRole('button', { name: 'Edit' }).click();
        await quoteText(page).fill('Very easy');
        await page.getByRole('button', { name: 'Add another quote' }).click();
        await page.getByLabel('Your name').last().fill('Grace');

        for (const reopen of [() => page.reload(), () => open(), () => open('/yes')]) {
            await reopen();
            await expect(restored(page)).toBeVisible();
            await expect(unsavedChanges(page)).toBeVisible();
            await expect(logoQuestion(page, 'Yes')).toBeChecked();
            await expect(page.getByLabel('Organization name')).toHaveValue('Riverside Co-op');
            await expect(basicInfo(page)).toBeChecked();
            await expect(ballots(page)).not.toBeChecked();
            await expect(feedback(page)).toHaveValue('More colors');
            await expect(quoteText(page).first()).toHaveValue('Very easy');
            await expect(page.getByLabel('Your name').last()).toHaveValue('Grace');
        }
        await quoteText(page).last().fill('Mine');
        await save(page);
        expect(saves).toMatchObject([{ show_organization: true, organization_name: 'Riverside Co-op', consent_ballots: false, private_feedback: 'More colors' }]);
        expect(savedQuotes).toMatchObject([[{ quote_id: 'q-one', quote_text: 'Very easy' }, { quote_id: null, quote_text: 'Mine' }]]);
        await expect(restored(page)).toBeHidden();
        expect(await stored(page)).toEqual([]);
        await feedback(page).fill('Another');
        await expect(restored(page)).toBeHidden();
        await feedback(page).fill('More colors');
        await open();
        await expect(everythingSaved(page)).toBeVisible();
    });

    test('opening the page stores nothing, and undoing every change removes what was stored', async ({ page }) => {
        await openForm(page, { path: '/yes' });
        await expect(logoQuestion(page, 'Yes')).toBeChecked();
        expect(await stored(page)).toEqual([]);
        await page.unrouteAll();
        await openForm(page, { answers: savedAnswers });
        await feedback(page).fill('More colors');
        await expect(unsavedChanges(page)).toBeVisible();
        expect(await stored(page)).toHaveLength(1);
        await feedback(page).fill('');
        await expect(everythingSaved(page)).toBeVisible();
        expect(await stored(page)).toEqual([]);
    });

    test('an answer changed from the link stays after a reload, but following the link again answers again', async ({ page }) => {
        const { open } = await openForm(page, { path: '/yes' });
        await logoQuestion(page, 'No').check();
        await page.reload();
        await expect(restored(page)).toBeVisible();
        await expect(logoQuestion(page, 'No')).toBeChecked();
        await open('/yes');
        await expect(logoQuestion(page, 'Yes')).toBeChecked();
    });

    test('never show on another link, and the token is not in the browser storage', async ({ page }) => {
        await openForm(page);
        await feedback(page).fill('Only for this election');
        await expect(unsavedChanges(page)).toBeVisible();
        expect(await stored(page)).toHaveLength(1);
        expect(JSON.stringify(await stored(page))).not.toContain(TOKEN);
        await page.route('**/API/FollowUp/othertoken', route => route.fulfill({
            json: { answers: unanswered, quotes: [], election_title: 'Other', results_are_public: true, has_quotes: false, version: '1' },
        }));
        await page.goto('/follow_up/othertoken');
        await expect(page.getByText('“Other”')).toBeVisible();
        await expect(feedback(page)).toHaveValue('');
        await expect(restored(page)).toBeHidden();
    });

    test('are kept when moving to another page of the site and back', async ({ page }) => {
        await openForm(page);
        await feedback(page).fill('More colors');
        await page.locator('header a[href="/"]').click();
        // That loads the other page again (see FollowUpBoundary.tsx)
        await page.waitForFunction(() => (window as { loadedOnFollowUp?: boolean }).loadedOnFollowUp === false);
        await page.goBack();
        await expect(feedback(page)).toHaveValue('More colors');
        await expect(restored(page)).toBeVisible();
    });

    test('are removed after 30 days, whichever page of the site is opened', async ({ page }) => {
        await page.clock.install({ time: new Date('2027-01-01T12:00:00Z') });
        const { open } = await openForm(page);
        await feedback(page).fill('More colors');
        await expect(unsavedChanges(page)).toBeVisible();
        await page.clock.setSystemTime(new Date('2027-01-30T12:00:00Z'));
        await page.goto('/about');
        expect(await stored(page)).toHaveLength(1);
        await page.clock.setSystemTime(new Date('2027-02-01T12:00:00Z'));
        await page.goto('/about');
        await expect.poll(() => stored(page)).toEqual([]);
        await open();
        await expect(feedback(page)).toHaveValue('');
    });

    test('never replace newer saved answers unless asked to', async ({ page }) => {
        const { open, saves, saveElsewhere } = await openForm(page, { answers: { ...savedAnswers, organization_name: 'Co-op' } });
        await feedback(page).fill('More colors');
        await page.getByLabel('Organization name').fill('My name for it');
        await expect(unsavedChanges(page)).toBeVisible();
        saveElsewhere({ organization_name: 'Their name for it', consent_ballots: false });

        // Told every time, until they decide
        for (let i = 0; i < 2; i++) {
            await open();
            await expect(outdated(page)).toBeVisible();
            await expect(restored(page)).toBeHidden();
            await expect(everythingSaved(page)).toBeHidden();
            await expect(feedback(page)).toHaveValue('');
            await expect(page.getByLabel('Organization name')).toHaveValue('Their name for it');
        }
        await fillIn(page).click();
        await expect(outdated(page)).toBeHidden();
        await expect(restored(page)).toBeVisible();
        await expect(unsavedChanges(page)).toBeVisible();
        await expect(feedback(page)).toHaveValue('More colors');
        await expect(page.getByLabel('Organization name')).toHaveValue('My name for it');
        await save(page);
        // What they hadn't touched stays as the other person saved it
        expect(saves).toMatchObject([{ private_feedback: 'More colors', organization_name: 'My name for it', consent_ballots: false }]);
        expect(await stored(page)).toEqual([]);
    });

    test('older ones can be discarded, and typing something else first loses neither', async ({ page }) => {
        const { open, saveElsewhere } = await openForm(page, { answers: savedAnswers });
        await feedback(page).fill('Older');
        await expect(unsavedChanges(page)).toBeVisible();
        saveElsewhere({ consent_ballots: false });
        await open();
        await page.getByLabel('Organization name').fill('Newer');
        await open();
        await expect(page.getByLabel('Organization name')).toHaveValue('Newer');
        await expect(feedback(page)).toHaveValue('');
        await expect(outdated(page)).toBeVisible();
        // A second round: both are now older than what's saved
        saveElsewhere({ case_study_interest: true });
        await open();
        await fillIn(page).click();
        await expect(page.getByLabel('Organization name')).toHaveValue('Newer');
        await expect(feedback(page)).toHaveValue('Older');

        saveElsewhere({ case_study_interest: false });
        await open();
        await discard(page).click();
        await expect(outdated(page)).toBeHidden();
        await expect(thankYou(page)).toBeFocused();
        await expect(everythingSaved(page)).toBeVisible();
        expect(await stored(page)).toEqual([]);
        await open();
        await expect(outdated(page)).toBeHidden();
    });

    test('after a refused save, what they typed can be filled in again', async ({ page }) => {
        const { saves, saveElsewhere } = await openForm(page, { answers: savedAnswers });
        await feedback(page).fill('More colors');
        saveElsewhere({ consent_ballots: false });
        await page.getByRole('button', { name: 'Save' }).click();
        await expect(page.getByText("so yours weren't saved. Reload the page to see their changes. What you typed is kept in this browser, and you can fill it in again.")).toBeVisible();
        await expect(feedback(page)).toHaveValue('More colors');
        await page.reload();
        await fillIn(page).click();
        await save(page);
        expect(saves).toMatchObject([{ private_feedback: 'More colors', consent_ballots: false }]);
    });

    test('that turn out to be saved are not mentioned', async ({ page }) => {
        const { open, saveElsewhere } = await openForm(page, { answers: savedAnswers });
        await feedback(page).fill('More colors');
        await quoteText(page).fill('Mine');
        // Saved, but the response never reached the page
        await page.route(`**/API/FollowUp/${TOKEN}`, route => {
            saveElsewhere({ private_feedback: 'More colors' }, [{ ...blankQuote, quote_id: 'q-new', quote_text: 'Mine' }]);
            return route.abort();
        }, { times: 1 });
        await page.getByRole('button', { name: 'Save' }).click();
        await expect(page.getByRole('alert')).toBeVisible();
        await open();
        await expect(everythingSaved(page)).toBeVisible();
        await expect(outdated(page)).toBeHidden();
        expect(await stored(page)).toEqual([]);
    });

    test('an edit of a quote that someone else deleted is shown, not filled in', async ({ page }) => {
        const { open, deleteElsewhere, savedQuotes } = await openForm(page, { answers: savedAnswers, quotes: [one, two] });
        await page.getByRole('button', { name: 'Edit' }).first().click();
        await quoteText(page).fill('My better wording');
        await feedback(page).fill('More colors');
        deleteElsewhere('q-one');
        await open();
        await expect(page.getByText('“My better wording” Ada')).toBeVisible();
        await fillIn(page).click();
        await expect(feedback(page)).toHaveValue('More colors');
        await expect(fillIn(page)).toBeHidden();
        await expect(page.getByText('“My better wording” Ada')).toBeVisible();
        await save(page);
        expect(savedQuotes).toEqual([[]]);
        await expect(page.getByText('My better wording')).toBeHidden();
    });

    test('deleting a quote does not make the rest look outdated', async ({ page }) => {
        const { open } = await openForm(page, { answers: savedAnswers, quotes: [one, two] });
        await feedback(page).fill('More colors');
        await page.getByRole('button', { name: 'Delete' }).first().click();
        await page.getByRole('button', { name: 'Delete quote' }).click();
        await expect(page.getByText('Quote deleted')).toBeVisible();
        await open();
        await expect(restored(page)).toBeVisible();
        await expect(feedback(page)).toHaveValue('More colors');
    });

    for (const [problem, breakStorage] of [
        ['blocked', () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } })],
        ['missing', () => Object.defineProperty(window, 'localStorage', { value: undefined })],
        ['full', () => { Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; }],
        ['without a way to hide the token', () => Object.defineProperty(crypto, 'subtle', { value: undefined })],
    ] as const) {
        test(`with storage ${problem} the form still works, and a refused save says to copy`, async ({ page }) => {
            // Only on this page: the rest of the site has its own uses of storage
            await page.addInitScript(breakStorage);
            const { saves, saveElsewhere } = await openForm(page, { path: '/yes' });
            await feedback(page).fill('More colors');
            saveElsewhere({});
            await page.getByRole('button', { name: 'Save' }).click();
            await expect(page.getByText('Copy anything you want to keep, then reload the page.')).toBeVisible();
            await page.reload();
            await expect(logoQuestion(page, 'Yes')).toBeChecked();
            await feedback(page).fill('More colors');
            await save(page);
            expect(saves).toMatchObject([{ private_feedback: 'More colors', show_organization: true }]);
        });
    }

    test('data from another version of the page, or no data at all, is ignored', async ({ page }) => {
        const { open } = await openForm(page, { answers: savedAnswers });
        await feedback(page).fill('More colors');
        await expect(unsavedChanges(page)).toBeVisible();
        const [[key, value]] = await stored(page);
        const valid = JSON.parse(value);
        const others = [
            'not json', 'null', '[]', '{}', '3',
            JSON.stringify({ ...valid, format: 0 }),
            JSON.stringify({ ...valid, current: { ...valid.current, answers: { private_feedback: 3 } } }),
            JSON.stringify({ ...valid, current: { ...valid.current, answers: null } }),
            JSON.stringify({ ...valid, current: { ...valid.current, quotes: [{ quote_id: null }] } }),
        ];
        for (const other of others) {
            await page.goto('about:blank');
            await page.goto('/about');
            await page.evaluate(([key, other]) => localStorage.setItem(key, other), [key, other]);
            await open();
            await expect(everythingSaved(page), other).toBeVisible();
            await expect(feedback(page)).toHaveValue('');
        }
        await feedback(page).fill('Still works');
        await open();
        await expect(feedback(page)).toHaveValue('Still works');
    });
});
