import request from 'supertest';
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { FollowUpAnswers, FollowUpForm, QuoteEdit } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { Quote } from '@equal-vote/star-vote-shared/domain_model/Quote';
import ServiceLocator from '../ServiceLocator';
import { TestHelper } from './TestHelper';
import testInputs from './testInputs';

const th = new TestHelper();
const ctx = { contextId: 'test' };
// Every version, oldest first. Typed structurally: importing the mock classes from __mocks__ is a lint error
const quoteRows = () => (ServiceLocator.quotesDb() as unknown as { _rows: Quote[] })._rows;
const rowsOf = (quote_id: string) => quoteRows().filter(row => row.quote_id === quote_id);

let count = 0;
const newOwner = () => `7bdcad1b-55cd-4cfd-842f-${String(count++).padStart(12, '0')}`;
const start = async (owner_id = newOwner()) => {
    const election_id = `quotes${count++}`;
    await ServiceLocator.electionsDb().createElection({ ...testInputs.Election1, election_id, owner_id, title: 'Board election' } as Election, ctx, 'test');
    const { token, follow_up_id } = await ServiceLocator.followUpsDb().findOrCreateForElection(election_id, 'script', ctx);
    return { election_id, owner_id, follow_up_id, token: token! };
};
const changeOwner = async (election_id: string, owner_id: string) => {
    const election = (await ServiceLocator.electionsDb().getElectionByID(election_id, ctx))!;
    await ServiceLocator.electionsDb().updateElection({ ...election, owner_id }, ctx, 'test', election.update_date as string);
};
const blank: QuoteEdit = { quote_id: null, quote_text: '', author_name: null, author_title: null, author_photo: null };
const open = async (token: string): Promise<FollowUpForm> => (await th.getRequest(`/API/FollowUp/${token}`, null)).body;
// Presses Save on the page as it was opened, with these quotes added or edited
const save = (token: string, opened: FollowUpForm, quotes: unknown, answers: Partial<FollowUpAnswers> = {}) =>
    th.postRequest(`/API/FollowUp/${token}`, { answers: { ...opened.answers, ...answers }, quotes, expected_version: opened.version }, null);
const addQuote = async (token: string, quote: Partial<QuoteEdit> = {}) =>
    (await save(token, await open(token), [{ ...blank, quote_text: 'Easy to use', ...quote }])).body.quotes.at(-1);
const deleteQuote = (token: string, quote_id: unknown, expected_version: unknown) =>
    th.postRequest(`/API/FollowUp/${token}/quotes/delete`, { quote_id, expected_version }, null);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const upload = async (token: string): Promise<string> =>
    (await request(th.expressApp).post(`/API/FollowUp/${token}/images`).attach('file', PNG, { filename: 'image', contentType: 'image/png' })).body.url;

afterEach(() => {
    jest.clearAllMocks();
    th.afterEach();
});

describe('Quotes on the follow-up form', () => {
    it('saves a quote with its text alone, linked to the Follow-up and the Account, awaiting approval', async () => {
        const { token, owner_id, follow_up_id } = await start();
        const opened = await open(token);
        expect(opened.quotes).toEqual([]);
        const saved = await save(token, opened, [{ ...blank, quote_text: ' Easy to use ' }]);
        expect(saved.statusCode).toBe(200);
        expect(saved.body.quotes).toEqual([{ ...blank, quote_id: expect.any(String), quote_text: 'Easy to use' }]);
        expect(saved.body.has_quotes).toBe(true);
        expect(await open(token)).toEqual(saved.body);
        expect(rowsOf(saved.body.quotes[0].quote_id)).toMatchObject([{
            head: true, user_id: owner_id, follow_up_id, approval: 'pending', deleted: false, updated_by: 'email link', first_published_date: null,
        }]);
    });

    it('saves a name, title and photo, together with the rest of the page', async () => {
        const { token } = await start();
        const author_photo = await upload(token);
        const quote = { quote_id: null, quote_text: 'Easy', author_name: ' Ada ', author_title: 'Chair', author_photo };
        const saved = await save(token, await open(token), [quote], { private_feedback: 'More colors' });
        expect(saved.body.quotes).toEqual([{ ...quote, quote_id: expect.any(String), author_name: 'Ada' }]);
        expect(saved.body.answers.private_feedback).toBe('More colors');
    });

    it('adds no quote for an empty card', async () => {
        const { token } = await start();
        for (const quotes of [undefined, [], [blank], [{ ...blank, quote_text: ' \n', author_name: ' ', author_title: '' }]]) {
            const saved = await save(token, await open(token), quotes);
            expect(saved.statusCode).toBe(200);
            expect(saved.body.quotes).toEqual([]);
        }
    });

    it('adds a second quote on a later visit, and lists them in the order they were added, even after an edit', async () => {
        const { token } = await start();
        const first = await addQuote(token, { quote_text: 'First' });
        await addQuote(token, { quote_text: 'Second' });
        await save(token, await open(token), [{ ...first, quote_text: 'First, edited' }]);
        expect((await open(token)).quotes.map(q => q.quote_text)).toEqual(['First, edited', 'Second']);
    });

    it('goes back to pending when edited, and adds no row when saved without changes', async () => {
        const { token } = await start();
        const quote = await addQuote(token, { author_name: 'Ada' });
        // As staff might have stored it
        Object.assign(rowsOf(quote.quote_id)[0], { approval: 'approved', author_title: ' Chair ' });

        const opened = await open(token);
        expect((await save(token, opened, [], { private_feedback: 'x' })).statusCode).toBe(200);
        expect((await save(token, await open(token), opened.quotes)).statusCode).toBe(200);
        expect(rowsOf(quote.quote_id)).toMatchObject([{ approval: 'approved' }]);

        await save(token, await open(token), [{ ...opened.quotes[0], quote_text: 'Edited' }]);
        expect(rowsOf(quote.quote_id)).toMatchObject([{ head: false, approval: 'approved' }, { head: true, approval: 'pending', quote_text: 'Edited' }]);
    });

    it('saves on a page that was open while staff approved a quote', async () => {
        const { token } = await start();
        const { quote_id } = await addQuote(token);
        const opened = await open(token);
        await ServiceLocator.database().transaction().execute(trx =>
            ServiceLocator.quotesDb().save(rowsOf(quote_id)[0], { approval: 'approved' }, { updated_by: 'staff-1' }, ctx, trx));
        expect((await save(token, opened, [], { private_feedback: 'x' })).statusCode).toBe(200);
        expect(rowsOf(quote_id).at(-1)).toMatchObject({ approval: 'approved' });
    });

    it.each([
        ['a name', { author_name: 'Ada' }],
        ['a title', { author_title: 'Chair' }],
        ['a photo', { author_photo: 'https://example.com/photo.jpg' }],
    ])('refuses %s without a quote, rather than dropping it, and saves none of the page', async (_name, changes) => {
        const { token } = await start();
        const res = await save(token, await open(token), [{ ...blank, ...changes }], { private_feedback: 'x' });
        expect(res.statusCode).toBe(400);
        expect((await open(token)).answers.private_feedback).toBeNull();
    });

    it('refuses to empty a saved quote, since that is what deleting is for', async () => {
        const { token } = await start();
        const { quote_id } = await addQuote(token);
        expect((await save(token, await open(token), [{ ...blank, quote_id }])).statusCode).toBe(400);
        expect(rowsOf(quote_id)).toHaveLength(1);
    });

    it.each([
        ['quotes that are not a list', {}],
        ['an empty item', [null]],
        ['no id', [{ ...blank, quote_id: undefined, quote_text: 'x' }]],
        ['text that is not text', [{ ...blank, quote_text: 1 }]],
        ['a name that is not text', [{ ...blank, quote_text: 'x', author_name: {} }]],
        ['a photo from another site', [{ ...blank, quote_text: 'x', author_photo: 'https://example.com/photo.jpg' }]],
        ['a quote that does not exist', [{ ...blank, quote_id: 'q-nope', quote_text: 'x' }]],
    ])('refuses %s', async (_name, quotes) => {
        const { token } = await start();
        expect((await save(token, await open(token), quotes)).statusCode).toBe(400);
        expect((await open(token)).quotes).toEqual([]);
    });

    it('returns only what the form shows about a quote', async () => {
        const { token } = await start();
        const { quote_id } = await addQuote(token);
        rowsOf(quote_id)[0].staff_note = 'Private note';
        expect(Object.keys((await open(token)).quotes[0]).sort()).toEqual(['author_name', 'author_photo', 'author_title', 'quote_id', 'quote_text']);
    });

    it('is out of reach of every other token, even for another election of the same owner', async () => {
        const mine = await start();
        const { quote_id } = await addQuote(mine.token);
        for (const { token } of [await start(mine.owner_id), await start()]) {
            const opened = await open(token);
            expect(opened.quotes).toEqual([]);
            expect((await save(token, opened, [{ ...blank, quote_id, quote_text: 'Changed' }])).statusCode).toBe(400);
            expect((await deleteQuote(token, quote_id, opened.version)).statusCode).toBe(404);
        }
        expect((await deleteQuote('nope', quote_id, 'x')).statusCode).toBe(404);
        expect(rowsOf(quote_id)).toHaveLength(1);
    });

    it('has no Account when the owner has no login', async () => {
        const { token } = await start('v-bcdfghjkmpqrtvwx');
        const { quote_id } = await addQuote(token);
        expect(rowsOf(quote_id)).toMatchObject([{ user_id: null }]);
        expect((await deleteQuote(token, quote_id, (await open(token)).version)).body.has_quotes).toBe(false);
    });

    it('refuses the save if the election gets another owner while it is being saved', async () => {
        const { token, election_id } = await start();
        const opened = await open(token);
        const database = ServiceLocator.database();
        const transaction = database.transaction.bind(database);
        jest.spyOn(database, 'transaction').mockImplementationOnce(() => ({
            execute: async (callback: never) => {
                await changeOwner(election_id, newOwner());
                return transaction().execute(callback);
            },
        }) as never);
        expect((await save(token, opened, [{ ...blank, quote_text: 'x' }], { private_feedback: 'x' })).statusCode).toBe(409);
        expect(await open(token)).toMatchObject({ quotes: [], answers: { private_feedback: null } });
    });
});

describe('Deleting a quote', () => {
    it('takes effect right away, keeps the history, and changes nothing else', async () => {
        const { token } = await start();
        const quote = await addQuote(token);
        const other = await addQuote(token, { quote_text: 'Other' });
        const before = await open(token);
        const res = await deleteQuote(token, quote.quote_id, before.version);
        expect(res.statusCode).toBe(200);
        expect(await open(token)).toEqual({ ...before, quotes: [other], ...res.body });
        expect(rowsOf(quote.quote_id)).toMatchObject([
            { head: false, deleted: false, quote_text: 'Easy to use' },
            { head: true, deleted: true, quote_text: 'Easy to use', updated_by: 'email link' },
        ]);
        expect(res.body.has_quotes).toBe(true);
        expect((await deleteQuote(token, other.quote_id, res.body.version)).body.has_quotes).toBe(false);
    });

    it('lets the same page save afterwards', async () => {
        const { token } = await start();
        const { quote_id } = await addQuote(token);
        const opened = await open(token);
        const { version } = (await deleteQuote(token, quote_id, opened.version)).body;
        const saved = await save(token, { ...opened, version }, [{ ...blank, quote_text: 'New' }], { private_feedback: 'x' });
        expect(saved.statusCode).toBe(200);
        expect(saved.body.quotes).toMatchObject([{ quote_text: 'New' }]);
    });

    it('works on a page that is out of date, but does not let that page overwrite what someone else saved', async () => {
        const { token } = await start();
        const { quote_id } = await addQuote(token);
        const mine = await open(token);
        await save(token, mine, [], { private_feedback: 'Theirs' });

        const res = await deleteQuote(token, quote_id, mine.version);
        expect(res.statusCode).toBe(200);
        expect((await open(token)).quotes).toEqual([]);
        expect((await save(token, { ...mine, version: res.body.version }, [], { private_feedback: 'Mine' })).statusCode).toBe(409);
        expect((await open(token)).answers.private_feedback).toBe('Theirs');
    });

    it('refuses an edit of a quote that someone else deleted in the meantime', async () => {
        const { token } = await start();
        const quote = await addQuote(token);
        const mine = await open(token);
        await deleteQuote(token, quote.quote_id, mine.version);
        const edit = [{ ...quote, quote_text: 'Edited' }];
        expect((await save(token, mine, edit)).statusCode).toBe(409);
        // Not even with an up-to-date version
        expect((await save(token, await open(token), edit)).statusCode).toBe(400);
        expect(rowsOf(quote.quote_id).at(-1)).toMatchObject({ deleted: true, quote_text: 'Easy to use' });
    });

    it('deletes a quote that someone else edited in the meantime', async () => {
        const { token } = await start();
        const quote = await addQuote(token);
        const mine = await open(token);
        await save(token, mine, [{ ...quote, quote_text: 'Edited' }]);
        expect((await deleteQuote(token, quote.quote_id, mine.version)).statusCode).toBe(200);
        expect((await open(token)).quotes).toEqual([]);
    });

    it('is fine if someone else already deleted it, and adds no row', async () => {
        const { token } = await start();
        const { quote_id } = await addQuote(token);
        const { version } = await open(token);
        await deleteQuote(token, quote_id, version);
        const again = await deleteQuote(token, quote_id, version);
        expect(again.statusCode).toBe(200);
        expect(again.body.version).toBe(version); // that page is still out of date
        expect(rowsOf(quote_id)).toHaveLength(2);
    });

    it.each([['no id', undefined, 'v'], ['an id that is not text', {}, 'v'], ['no version', 'q-1', undefined]])('refuses %s', async (_name, quote_id, version) => {
        expect((await deleteQuote((await start()).token, quote_id, version)).statusCode).toBe(400);
    });

    it('is not possible once the election is deleted, like every other change', async () => {
        const { token, election_id } = await start();
        const { quote_id } = await addQuote(token);
        const { version } = await open(token);
        await ServiceLocator.electionsDb().delete(election_id, ctx, 'test');
        expect((await deleteQuote(token, quote_id, version)).statusCode).toBe(410);
        expect(rowsOf(quote_id)).toHaveLength(1);
    });
});
