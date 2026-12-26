import request from 'supertest';
import { Account } from '@equal-vote/star-vote-shared/domain_model/Account';
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { FollowUpAnswers, FollowUpForm } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { Quote } from '@equal-vote/star-vote-shared/domain_model/Quote';
import ServiceLocator from '../ServiceLocator';
import { TestHelper } from './TestHelper';
import testInputs from './testInputs';

const th = new TestHelper();
const ctx = { contextId: 'test' };
// The mock stores and services, typed structurally: importing the mock classes from __mocks__ is a lint error
const accountRows = () => (ServiceLocator.accountsDb() as unknown as { _rows: Account[] })._rows;
const quoteRows = () => (ServiceLocator.quotesDb() as unknown as { _rows: Quote[] })._rows;
const blobService = ServiceLocator.blobService() as unknown as { uploaded: { contentType?: string, buffer: Buffer }[], clear: () => void };

let count = 0;
const newOwner = () => `7bdcad1b-55cd-4cfd-842f-${String(count++).padStart(12, '0')}`;
const start = async (owner_id = newOwner(), changes: Partial<Election> = {}) => {
    const election_id = `account${count++}`;
    await ServiceLocator.electionsDb().createElection({ ...testInputs.Election1, election_id, owner_id, title: 'Board election', ...changes } as Election, ctx, 'test');
    const { token } = await ServiceLocator.followUpsDb().findOrCreateForElection(election_id, 'script', ctx);
    return { election_id, owner_id, token: token! };
};
const changeOwner = async (election_id: string, owner_id: string) => {
    const election = (await ServiceLocator.electionsDb().getElectionByID(election_id, ctx))!;
    await ServiceLocator.electionsDb().updateElection({ ...election, owner_id }, ctx, 'test', election.update_date as string);
};
const open = async (token: string): Promise<FollowUpForm> => (await th.getRequest(`/API/FollowUp/${token}`, null)).body;
// Changes these answers on the page as it was opened, and presses Save
const save = (token: string, opened: FollowUpForm, answers: Partial<FollowUpAnswers>) =>
    th.postRequest(`/API/FollowUp/${token}`, { answers: { ...opened.answers, ...answers }, expected_version: opened.version }, null);
const rowsOf = (user_id: string) => accountRows().filter(row => row.user_id === user_id);
const setApproval = (user_id: string, approval: Account['approval']) => { rowsOf(user_id).at(-1)!.approval = approval; };

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const upload = (token: string, file: Buffer = PNG, contentType = 'image/png') =>
    request(th.expressApp).post(`/API/FollowUp/${token}/images`).attach('file', file, { filename: 'image', contentType });

afterEach(() => {
    jest.clearAllMocks();
    blobService.clear();
    th.afterEach();
});

describe("The owner's Account on the follow-up form", () => {
    it('saves the name, logo and answer to the Account of the election owner, awaiting approval', async () => {
        const { token, owner_id } = await start();
        const { url } = (await upload(token)).body;
        const answers = { show_organization: true, organization_name: ' Riverside Co-op ', logo: url };
        const saved = await save(token, await open(token), answers);
        expect(saved.statusCode).toBe(200);
        expect(await open(token)).toEqual(saved.body);
        expect(saved.body.answers).toMatchObject({ show_organization: true, organization_name: 'Riverside Co-op', logo: url });
        expect(rowsOf(owner_id)).toMatchObject([{ head: true, approval: 'pending', sector: null, updated_by: 'email link', organization_name: 'Riverside Co-op' }]);
    });

    it('is the same Account in every election of that owner, and out of reach of other tokens', async () => {
        const [mine, other] = [await start(), await start()];
        await save(mine.token, await open(mine.token), { show_organization: true, organization_name: 'Mine' });
        const { token: sibling } = await start(mine.owner_id);
        expect((await open(sibling)).answers.organization_name).toBe('Mine');
        expect((await open(other.token)).answers.organization_name).toBeNull();
        expect(rowsOf(other.owner_id)).toHaveLength(0);
    });

    it('goes back to pending when changed, and is left alone when other answers are saved', async () => {
        const { token, owner_id } = await start();
        await save(token, await open(token), { show_organization: true, organization_name: 'Co-op' });
        setApproval(owner_id, 'approved');

        await save(token, await open(token), { private_feedback: 'More colors', consent_basic_info: true, consent_ballots: false });
        expect(rowsOf(owner_id)).toHaveLength(1);
        expect(rowsOf(owner_id)[0].approval).toBe('approved');

        await save(token, await open(token), { show_organization: false });
        expect(rowsOf(owner_id)).toMatchObject([{ head: false }, { head: true, approval: 'pending', show_organization: false }]);
    });

    it('adds no Account when the section is left unanswered', async () => {
        const { token, owner_id } = await start();
        expect((await save(token, await open(token), { private_feedback: 'x' })).statusCode).toBe(200);
        expect(rowsOf(owner_id)).toHaveLength(0);
    });

    it('refuses the save if the election got another owner after the page was opened', async () => {
        const { token, election_id, owner_id } = await start();
        const opened = await open(token);
        const next = newOwner();
        await changeOwner(election_id, next);
        expect((await save(token, opened, { show_organization: true, private_feedback: 'x' })).statusCode).toBe(409);
        expect([...rowsOf(owner_id), ...rowsOf(next)]).toHaveLength(0);

        await save(token, await open(token), { show_organization: true });
        expect(rowsOf(owner_id)).toHaveLength(0);
        expect(rowsOf(next)).toHaveLength(1);
    });

    it('refuses the save if the election gets another owner while it is being saved, and saves none of it', async () => {
        const { token, election_id, owner_id } = await start();
        const opened = await open(token);
        const database = ServiceLocator.database();
        const transaction = database.transaction.bind(database);
        jest.spyOn(database, 'transaction').mockImplementationOnce(() => ({
            ...transaction(),
            execute: async (callback: never) => {
                await changeOwner(election_id, newOwner());
                return transaction().execute(callback);
            },
        }) as never);
        expect((await save(token, opened, { show_organization: true, private_feedback: 'x' })).statusCode).toBe(409);
        expect(rowsOf(owner_id)).toHaveLength(0);
        expect((await open(token)).answers.private_feedback).toBeNull();
    });

    it('refuses the save if the Account changed through another election', async () => {
        const first = await start();
        const second = await start(first.owner_id);
        const opened = await open(first.token);
        await save(second.token, await open(second.token), { organization_name: 'Second' });
        expect((await save(first.token, opened, { organization_name: 'First' })).statusCode).toBe(409);
        expect((await open(first.token)).answers.organization_name).toBe('Second');
    });

    it('saves on a page that was open while staff approved the Account and set its sector', async () => {
        const { token, owner_id } = await start();
        await save(token, await open(token), { show_organization: true, organization_name: 'Co-op' });
        const opened = await open(token);
        const account = await ServiceLocator.accountsDb().getByUserId(owner_id, ctx);
        await ServiceLocator.database().transaction().execute(trx =>
            ServiceLocator.accountsDb().save(owner_id, account, { approval: 'approved', sector: 'club' }, { updated_by: 'staff-1' }, ctx, trx));
        expect((await save(token, opened, { private_feedback: 'x' })).statusCode).toBe(200);
        expect(rowsOf(owner_id).at(-1)).toMatchObject({ approval: 'approved', sector: 'club' });
    });

    it('has no Account to save to if the owner has no login', async () => {
        const { token } = await start('v-bcdfghjkmpqrtvwx');
        expect((await save(token, await open(token), { private_feedback: 'x' })).statusCode).toBe(200);
        expect((await save(token, await open(token), { show_organization: true })).statusCode).toBe(400);
        expect(rowsOf('v-bcdfghjkmpqrtvwx')).toHaveLength(0);
    });

    it.each([
        ['another site', () => 'https://example.com/logo.png'],
        ['a script', () => 'javascript:alert(1)'],
        ['a made-up name in our storage', (url: string) => url.replace(/[^/]+$/, 'other.png')],
        ['an address that only ends like ours', (url: string) => `https://example.com/?${url}`],
        ['one of our addresses with more added', (url: string) => `${url}?x=1`],
        ['a candidate photo, which needs no token to upload', (url: string) => `https://mock.blob/candidate-photos/${url.split('/').pop()}`],
    ])('refuses a logo address from %s', async (_name, change) => {
        const { token, owner_id } = await start();
        const { url } = (await upload(token)).body;
        const res = await save(token, await open(token), { show_organization: true, logo: change(url) });
        expect(res.statusCode).toBe(400);
        expect(rowsOf(owner_id)).toHaveLength(0);
    });

    it('keeps a logo that was already saved, wherever staff got it', async () => {
        const { token, owner_id } = await start();
        await save(token, await open(token), { organization_name: 'Co-op' });
        rowsOf(owner_id)[0].logo = 'https://example.com/from-staff.png';
        expect((await save(token, await open(token), { organization_name: 'Co-op 2' })).statusCode).toBe(200);
    });
});

describe('What the follow-up form says about the election', () => {
    it.each([[true, true], [false, false], [undefined, false]])('public_results %s means public: %s', async (public_results, expected) => {
        const { token } = await start(undefined, { settings: { ...testInputs.Election1.settings, public_results } });
        expect(await open(token)).toMatchObject({ election_title: 'Board election', results_are_public: expected });
    });

    it('says whether the owner has quotes', async () => {
        const { token, owner_id } = await start();
        expect((await open(token)).has_quotes).toBe(false);
        quoteRows().push({ quote_id: 'q1', user_id: owner_id, head: true, deleted: true } as Quote);
        expect((await open(token)).has_quotes).toBe(false);
        quoteRows().push({ quote_id: 'q2', user_id: owner_id, head: true, deleted: false } as Quote);
        expect((await open(token)).has_quotes).toBe(true);
    });

    it('saves both switches, on or off', async () => {
        const { token } = await start();
        expect((await open(token)).answers).toMatchObject({ consent_basic_info: null, consent_ballots: null });
        for (const switches of [{ consent_basic_info: true, consent_ballots: true }, { consent_basic_info: true, consent_ballots: false }, { consent_basic_info: false, consent_ballots: false }]) {
            await save(token, await open(token), switches);
            expect((await open(token)).answers).toMatchObject(switches);
        }
    });
});

describe('Uploading an image through a follow-up link', () => {
    it('stores a PNG or a JPEG as what it is', async () => {
        const { token } = await start();
        const res = await upload(token);
        expect(res.statusCode).toBe(200);
        expect(res.body.url).toMatch(/\.png$/);
        // What the file is counts, not what the request calls it
        const jpeg = await upload(token, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0]), 'image/png');
        expect(jpeg.body.url).toMatch(/\.jpg$/);
        expect(blobService.uploaded.map(file => file.contentType)).toEqual(['image/png', 'image/jpeg']);
        expect(blobService.uploaded[0].buffer.equals(PNG)).toBe(true);
    });

    it('refuses a wrong token before reading the file', async () => {
        await start();
        // Not a readable upload, so reading it would give another error
        const res = await request(th.expressApp).post('/API/FollowUp/nope/images').set('Content-Type', 'multipart/form-data').send('x');
        expect(res.statusCode).toBe(404);
        expect((await upload('nope')).statusCode).toBe(404);
        expect(blobService.uploaded).toHaveLength(0);
    });

    it.each([
        ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml'],
        ['an SVG that claims to be a PNG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/png'],
        ['a file over 5 MB', Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 'image/png'],
    ])('refuses %s', async (_name, file, contentType) => {
        const { token } = await start();
        expect((await upload(token, file, contentType)).statusCode).toBe(400);
        expect(blobService.uploaded).toHaveLength(0);
    });

    it('refuses a request with no file', async () => {
        const { token } = await start();
        expect((await th.postRequest(`/API/FollowUp/${token}/images`, {}, null)).statusCode).toBe(400);
    });
});
