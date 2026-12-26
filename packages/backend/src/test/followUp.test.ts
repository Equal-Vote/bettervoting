import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { FollowUp, FollowUpAnswers, FollowUpForm } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { FollowUpChanges } from '../Models/IFollowUpStore';
import ServiceLocator from '../ServiceLocator';
import { createFollowUpLink } from '../Controllers/FollowUp';
import { TestHelper } from './TestHelper';
import testInputs from './testInputs';

const th = new TestHelper();
const ctx = { contextId: 'test' };
const OWNER = '7bdcad1b-55cd-4cfd-842f-6be3fa89f1c3';

let count = 0;
const addElection = async (owner_id: string | null = OWNER): Promise<string> => {
    const election_id = `followup${count++}`;
    await ServiceLocator.electionsDb().createElection({ ...testInputs.Election1, election_id, owner_id, title: 'Secret title' } as Election, ctx, 'test');
    return election_id;
};
const addFollowUp = async () => ServiceLocator.followUpsDb().findOrCreateForElection(await addElection(), 'script', ctx);

const open = (token: string) => th.getRequest(`/API/FollowUp/${token}`, null);
const blankAnswers: FollowUpAnswers = {
    show_organization: null, organization_name: null, logo: null,
    consent_basic_info: null, consent_ballots: null,
    case_study_interest: null, private_feedback: null,
};
// Saves as someone who opened the link just now, unless given the version from when they opened it
const save = async (token: string, answers: Partial<FollowUpAnswers>, expected_version?: string) =>
    th.postRequest(`/API/FollowUp/${token}`, {
        answers: { ...blankAnswers, ...answers },
        expected_version: expected_version ?? (await open(token)).body.version ?? 'none',
    }, null);
// The mock store keeps every version, oldest first
const rowsOf = (followUp: FollowUp) => (ServiceLocator.followUpsDb() as unknown as { _rows: FollowUp[] })._rows.filter(r => r.follow_up_id === followUp.follow_up_id);

afterEach(() => {
    jest.clearAllMocks();
    th.afterEach();
});

describe('Follow-up form', () => {
    it('saves without a login, and the answers are there on return', async () => {
        const followUp = await addFollowUp();
        const opened = await open(followUp.token!);
        expect(opened.statusCode).toBe(200);
        expect(opened.body.answers).toEqual(blankAnswers);

        const saved = await save(followUp.token!, { case_study_interest: true, private_feedback: 'More colors' }, opened.body.version);
        expect(saved.statusCode).toBe(200);

        const returned = await open(followUp.token!);
        expect(returned.body.answers).toEqual({ ...blankAnswers, case_study_interest: true, private_feedback: 'More colors' });
        expect(returned.body).toEqual(saved.body);

        const [before, after] = rowsOf(followUp);
        expect(before).toMatchObject({ head: false, case_study_interest: null });
        expect(after).toMatchObject({ head: true, updated_by: 'email link' });
    });

    it('returns only the answers and what the form shows about the election', async () => {
        const followUp = await addFollowUp();
        await ServiceLocator.followUpsDb().save(followUp, { email_sent_to: OWNER }, { updated_by: 'staff-1', staff_note: 'Private note' }, ctx);
        const { body } = await open(followUp.token!);
        expect(Object.keys(body).sort()).toEqual(['answers', 'election_title', 'has_quotes', 'quotes', 'results_are_public', 'version']);
        expect(Object.keys(body.answers).sort()).toEqual(Object.keys(blankAnswers).sort());
    });

    it('adds no row when opened or saved without changes', async () => {
        const followUp = await addFollowUp();
        const { version } = (await open(followUp.token!)).body as FollowUpForm;
        const unchanged = await save(followUp.token!, {}, version);
        expect(unchanged.statusCode).toBe(200);
        expect(unchanged.body.version).toBe(version);
        // An emptied text box is the same as no answer
        expect((await save(followUp.token!, { private_feedback: '  ' }, version)).statusCode).toBe(200);
        expect(rowsOf(followUp)).toHaveLength(1);
    });

    it('records when the form was first saved, once', async () => {
        const followUp = await addFollowUp();
        const first = await save(followUp.token!, { case_study_interest: true });
        await save(followUp.token!, { case_study_interest: false }, first.body.version);
        const [created, one, two] = rowsOf(followUp);
        expect(created.first_saved_date).toBeNull();
        expect(one.first_saved_date).not.toBeNull();
        expect(two.first_saved_date).toBe(one.first_saved_date);
    });

    it('marks changed feedback as unread, but not feedback that stayed the same', async () => {
        const followUp = await addFollowUp();
        await save(followUp.token!, { private_feedback: 'One' });
        await ServiceLocator.followUpsDb().save(rowsOf(followUp)[1], { feedback_read: true }, { updated_by: 'staff-1' }, ctx);
        const other = await save(followUp.token!, { private_feedback: 'One', case_study_interest: true });
        expect(rowsOf(followUp).at(-1)!.feedback_read).toBe(true);
        await save(followUp.token!, { private_feedback: 'Two', case_study_interest: true }, other.body.version);
        expect(rowsOf(followUp).at(-1)!.feedback_read).toBe(false);
    });

    it('refuses a save if someone else saved after the page was opened', async () => {
        const followUp = await addFollowUp();
        const { version } = (await open(followUp.token!)).body as FollowUpForm;
        await save(followUp.token!, { private_feedback: 'Mine' }, version);
        const late = await save(followUp.token!, { private_feedback: 'Theirs' }, version);
        expect(late.statusCode).toBe(409);
        expect((await open(followUp.token!)).body.answers.private_feedback).toBe('Mine');
        expect(rowsOf(followUp)).toHaveLength(2);
    });

    // As the email job does when it records its send
    const saveElsewhere = async (followUp: FollowUp, changes: FollowUpChanges) => ServiceLocator.database().transaction().execute(trx =>
        ServiceLocator.followUpsDb().save(rowsOf(followUp).at(-1)!, changes, { updated_by: 'someone else' }, ctx, trx));

    it('saves on a page that was open when its email was recorded as sent, and keeps that record', async () => {
        const followUp = await addFollowUp();
        const { version } = (await open(followUp.token!)).body as FollowUpForm;
        await saveElsewhere(followUp, { email_sent_date: '2026-01-03T00:00:00.000Z', email_sent_to: OWNER });
        expect((await save(followUp.token!, { private_feedback: 'Mine' }, version)).statusCode).toBe(200);
        expect(rowsOf(followUp).at(-1)).toMatchObject({ private_feedback: 'Mine', email_sent_to: OWNER });
    });

    describe('when something else is saved between reading and writing', () => {
        const saveWhile = async (changes: FollowUpChanges) => {
            const followUp = await addFollowUp();
            const { version } = (await open(followUp.token!)).body as FollowUpForm;
            const database = ServiceLocator.database();
            const transaction = database.transaction.bind(database);
            jest.spyOn(database, 'transaction').mockImplementationOnce(() => ({
                execute: async (callback: never) => {
                    await saveElsewhere(followUp, changes);
                    return transaction().execute(callback);
                },
            }) as never);
            return { followUp, saved: await save(followUp.token!, { private_feedback: 'Mine' }, version) };
        };

        it('saves if it was only its email being recorded', async () => {
            const { followUp, saved } = await saveWhile({ email_sent_to: OWNER });
            expect(saved.statusCode).toBe(200);
            expect(rowsOf(followUp).at(-1)).toMatchObject({ private_feedback: 'Mine', email_sent_to: OWNER });
        });

        it('refuses if it was an answer', async () => {
            const { followUp, saved } = await saveWhile({ private_feedback: 'Theirs' });
            expect(saved.statusCode).toBe(409);
            expect(rowsOf(followUp).at(-1)).toMatchObject({ private_feedback: 'Theirs' });
        });
    });

    it.each([
        ['no answers', { expected_version: '1' }],
        ['a missing answer', { answers: { case_study_interest: true }, expected_version: '1' }],
        ['a wrong type', { answers: { ...blankAnswers, case_study_interest: 'yes' }, expected_version: '1' }],
        ['a switch that is not on or off', { answers: { ...blankAnswers, consent_basic_info: 'yes' }, expected_version: '1' }],
        ['a name that is not text', { answers: { ...blankAnswers, organization_name: {} }, expected_version: '1' }],
        ['ballots shared without basic information', { answers: { ...blankAnswers, consent_basic_info: false, consent_ballots: true }, expected_version: '1' }],
        ['no version', { answers: blankAnswers }],
    ])('refuses a save with %s', async (_name, body) => {
        const followUp = await addFollowUp();
        expect((await th.postRequest(`/API/FollowUp/${followUp.token}`, body, null)).statusCode).toBe(400);
        expect(rowsOf(followUp)).toHaveLength(1);
    });

    it('gives a wrong token nothing', async () => {
        const followUp = await addFollowUp();
        for (const token of ['nope', followUp.follow_up_id, followUp.election_id!, followUp.token!.slice(0, -1), 'null', '%00', '%25']) {
            const opened = await open(token);
            expect(opened.statusCode).toBe(404);
            expect(Object.keys(opened.body)).toEqual(['error']);
            expect(opened.body.error).toMatch(/^Link not found/);
            expect((await save(token, { private_feedback: 'x' })).statusCode).toBe(404);
        }
        expect(rowsOf(followUp)).toHaveLength(1);
    });

    it('reaches only its own Follow-up', async () => {
        const [mine, other] = [await addFollowUp(), await addFollowUp()];
        await save(mine.token!, { private_feedback: 'Mine' });
        expect((await open(other.token!)).body.answers.private_feedback).toBeNull();
        expect(rowsOf(other)).toHaveLength(1);
    });

    it('says the election is gone if it was deleted', async () => {
        const followUp = await addFollowUp();
        await ServiceLocator.electionsDb().delete(followUp.election_id!, ctx, 'test');
        expect((await open(followUp.token!)).statusCode).toBe(410);
        expect((await save(followUp.token!, { private_feedback: 'x' })).statusCode).toBe(410);
        expect(rowsOf(followUp)).toHaveLength(1);
    });

    it('is never part of what the election API returns', async () => {
        const followUp = await addFollowUp();
        await save(followUp.token!, { private_feedback: 'Private words' });
        const res = await th.getRequest(`/API/Election/${followUp.election_id}`, testInputs.user1token);
        expect(res.statusCode).toBe(200);
        expect(res.text).not.toContain('Private words');
        expect(res.text).not.toContain(followUp.token!);
    });
});

describe('createFollowUpLink', () => {
    it('gives the same link each time, and the link works', async () => {
        const election_id = await addElection();
        const link = await createFollowUpLink(election_id, ctx);
        expect(link).toMatch(/^https?:\/\/[^/]+\/follow_up\/[a-z0-9]{32}$/);
        expect(await createFollowUpLink(election_id, ctx)).toBe(link);
        expect((await open(link.split('/').pop()!)).statusCode).toBe(200);
    });

    it.each([
        ['a temporary owner', 'v-bcdfghjkmpqrtvwx'],
        ['no owner', null],
        ['the placeholder owner', '0'],
    ])('refuses an election with %s', async (_name, owner) => {
        await expect(createFollowUpLink(await addElection(owner), ctx)).rejects.toThrow('has no login');
    });

    it('refuses an election that does not exist', async () => {
        await expect(createFollowUpLink('missing', ctx)).rejects.toThrow('not found');
    });
});
