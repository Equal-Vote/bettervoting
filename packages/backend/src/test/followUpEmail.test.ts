import sgMail from '@sendgrid/mail';
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { FollowUp } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { FOLLOW_UP_EMAIL_QUEUE, handleFollowUpEmailEvent } from '../Controllers/FollowUp';
import RealEmailService from '../Services/Email/EmailService';
import { KeycloakUserEmail } from '../Services/Keycloak/KeycloakService';
import ServiceLocator from '../ServiceLocator';
import { TestHelper } from './TestHelper';
import testInputs from './testInputs';

const th = new TestHelper();
const ctx = { contextId: 'test' };
const OWNER = '7bdcad1b-55cd-4cfd-842f-6be3fa89f1c3';

const keycloak = ServiceLocator.keycloakService() as unknown as {
    setUser(userId: string, user: KeycloakUserEmail): void;
    setUnavailable(unavailable?: boolean): void;
    clear(): void;
};
const followUps = ServiceLocator.followUpsDb();
const rows = () => (followUps as unknown as { _rows: FollowUp[] })._rows;
let publish: jest.SpyInstance;
let sendEmails: jest.SpyInstance;

const originalEnv = process.env;
beforeEach(async () => {
    process.env = { ...originalEnv, SENDGRID_FOLLOW_UP_GROUP_ID: '777', FROM_EMAIL_ADDRESS: 'elections@example.com' };
    publish = jest.spyOn(await th.eventQueue, 'publish').mockResolvedValue('job-id');
    sendEmails = jest.spyOn(ServiceLocator.emailService(), 'sendEmails').mockResolvedValue(undefined);
    keycloak.setUser(OWNER, { email: 'owner@example.com', emailVerified: true });
});

afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
    keycloak.clear();
    th.afterEach();
});

// What sample.env and docker-compose have in the existing group's place, with and without the quotes
const OFF_VALUES = [undefined, '', ' ', '<insert group id>', "'<insert group id>'", '0', '12abc'];
const setGroup = (value: string | undefined) => {
    if (value === undefined) delete process.env.SENDGRID_FOLLOW_UP_GROUP_ID;
    else process.env.SENDGRID_FOLLOW_UP_GROUP_ID = value;
};

describe('Finalizing an election', () => {
    const finalize = async (end_time?: string) => {
        const { election } = await th.createElection({ ...testInputs.Election1, state: 'draft', end_time } as Election, testInputs.user1token);
        return { election_id: election.election_id, ...await th.finalizeElection(election.election_id, testInputs.user1token) };
    };

    it('schedules one email for 2 days after the end date', async () => {
        const { election_id, statusCode } = await finalize('2031-03-08T17:00:00.000Z');
        expect(statusCode).toBe(200);
        expect(publish.mock.calls).toEqual([[FOLLOW_UP_EMAIL_QUEUE, { election_id }, expect.objectContaining({ startAfter: new Date('2031-03-10T17:00:00.000Z') })]]);
    });

    it('schedules nothing without an end date', async () => {
        expect((await finalize()).statusCode).toBe(200);
        expect(publish).not.toHaveBeenCalled();
    });

    it.each(OFF_VALUES)('schedules nothing while the unsubscribe group is %p', async (value) => {
        setGroup(value);
        expect((await finalize('2031-03-08T17:00:00.000Z')).statusCode).toBe(200);
        expect(publish).not.toHaveBeenCalled();
    });

    it('still succeeds if scheduling fails, and logs the error', async () => {
        publish.mockRejectedValue(new Error('queue is down'));
        const { statusCode, election } = await finalize('2031-03-08T17:00:00.000Z');
        expect(statusCode).toBe(200);
        expect(election.state).toBe('finalized');
        expect(th.logger.logs.join('\n')).toContain('queue is down');
    });
});

describe('The follow-up email job', () => {
    let count = 0;
    const addElection = async (overrides: Partial<Election> = {}) => {
        const election_id = `followupemail${count++}`;
        await ServiceLocator.electionsDb().createElection({
            ...testInputs.Election1, election_id, owner_id: OWNER, title: 'Best Pizza', state: 'closed', end_time: '2026-01-01T00:00:00.000Z', ...overrides,
        } as Election, ctx, 'test');
        return election_id;
    };
    const run = (election_id: string) => handleFollowUpEmailEvent({ id: 'job-id', data: { election_id } });
    const rowsOf = (election_id: string) => rows().filter(r => r.election_id === election_id);
    const headOf = (election_id: string) => rowsOf(election_id).find(r => r.head)!;

    it('emails the owner, and records when and to which user', async () => {
        const election_id = await addElection();
        await run(election_id);
        expect(sendEmails).toHaveBeenCalledTimes(1);
        expect(sendEmails.mock.calls[0][0]).toMatchObject([{ to: 'owner@example.com', from: 'elections@example.com' }]);
        const { email_sent_to, email_sent_date } = headOf(election_id);
        expect(email_sent_to).toBe(OWNER);
        expect(Math.abs(Date.now() - Date.parse(email_sent_date!))).toBeLessThan(10_000);
    });

    it('emails the current owner, not the one who finalized it', async () => {
        const newOwner = '11111111-55cd-4cfd-842f-6be3fa89f1c3';
        keycloak.setUser(newOwner, { email: 'new@example.com', emailVerified: true });
        const election_id = await addElection();
        const election = (await ServiceLocator.electionsDb().getElectionByID(election_id, ctx))!;
        await ServiceLocator.electionsDb().updateElection({ ...election, owner_id: newOwner }, ctx, 'test', election.update_date as string);
        await run(election_id);
        expect(sendEmails.mock.calls[0][0]).toMatchObject([{ to: 'new@example.com' }]);
        expect(headOf(election_id).email_sent_to).toBe(newOwner);
    });

    it('sends exactly this message to SendGrid', async () => {
        const election_id = await addElection();
        const request = jest.fn().mockResolvedValue([{ statusCode: 202, headers: {} }, '']);
        const realClient = (sgMail as unknown as { client: object }).client;
        sgMail.setClient({ request, setApiKey: jest.fn(), setDefaultRequest: jest.fn() } as never);
        try {
            sendEmails.mockImplementation(new RealEmailService().sendEmails);
            await run(election_id);
        } finally {
            sgMail.setClient(realClient as never);
        }
        const link = `${ServiceLocator.globalData().mainUrl}/follow_up/${headOf(election_id).token}`;
        expect(request).toHaveBeenCalledTimes(1);
        // mail_settings is there if the developer's .env sets EMAIL_TEST_MODE
        const { html, text, mail_settings: _mail_settings, ...rest } = readBody(JSON.parse(JSON.stringify(request.mock.calls[0][0].body)));
        expect(rest).toEqual({
            from: { email: 'elections@example.com' },
            subject: 'Following up on "Best Pizza"',
            personalizations: [{ to: [{ email: 'owner@example.com' }] }],
            asm: { group_id: 777 },
            tracking_settings: { click_tracking: { enable: false, enable_text: false } },
        });
        expect(text).toBe([
            'Congrats on finishing your election! Running an election is no small task, and we hope that everything went smoothly.',
            'BetterVoting is an open source project built by volunteers, and seeing groups like yours use it helps others trust it too.',
            'May we display your logo, and say your organization trusts BetterVoting?',
            `Yes, we trust BetterVoting: ${link}/yes`,
            `No, thanks: ${link}/no`,
            'Either button opens a short form, and nothing is shared until you press Save.',
        ].join('\n\n'));
        for (const copy of [
            '>Congrats on finishing your election! Running an election is no small task, and we hope that everything went smoothly.</p>',
            '>BetterVoting is an open source project built by volunteers, and seeing groups like yours use it helps others trust it too.</p>',
            '<strong>May we display your logo, and say your organization trusts BetterVoting?</strong>',
            '>Yes, we trust BetterVoting</a>',
            '>No, thanks</a>',
            '>Either button opens a short form, and nothing is shared until you press Save.</p>',
        ]) expect(html).toContain(copy);
        // Every link, so none is left that could be tracked
        expect([...html.matchAll(/<a [^>]*>/g)].map(([a]) => [/href="([^"]*)"/.exec(a)![1], a.includes('clicktracking="off"')]))
            .toEqual([[`${link}/yes?`, true], [`${link}/no?`, true]]);
        expect(html).not.toContain('text-transform: capitalize');
        expect(html).toContain('<%asm_group_unsubscribe_url%>');
    });

    it('keeps line breaks out of the subject, and the title out of the HTML', async () => {
        const election_id = await addElection({ title: 'A & B\r\nBcc: x@example.com\u2028<img src=x> 👩‍🔬\t' });
        await run(election_id);
        const [{ subject, html }] = sendEmails.mock.calls[0][0];
        expect(subject).toBe('Following up on "A & B Bcc: x@example.com <img src=x> 👩‍🔬"');
        expect(html).not.toContain('x@example.com');
        expect(html).not.toContain('<img src=x>');
    });

    it.each(OFF_VALUES)('does nothing while the unsubscribe group is %p', async (value) => {
        setGroup(value);
        const election_id = await addElection();
        await run(election_id);
        expect(sendEmails).not.toHaveBeenCalled();
        expect(rowsOf(election_id)).toEqual([]);
    });

    it('does nothing if the election was deleted', async () => {
        const before = rows().length;
        await run('deleted');
        expect(sendEmails).not.toHaveBeenCalled();
        expect(rows()).toHaveLength(before);
    });

    it.each([
        ['has no account', 'v-abc123'],
        ['no longer exists', '22222222-55cd-4cfd-842f-6be3fa89f1c3'],
        ['has no email', '33333333-55cd-4cfd-842f-6be3fa89f1c3'],
    ])('does nothing if the owner %s', async (_name, owner_id) => {
        keycloak.setUser('33333333-55cd-4cfd-842f-6be3fa89f1c3', { email: null, emailVerified: false });
        const election_id = await addElection({ owner_id });
        await run(election_id);
        expect(sendEmails).not.toHaveBeenCalled();
        expect(rowsOf(election_id)).toEqual([]);
    });

    it('uses the Follow-up the election already has', async () => {
        const election_id = await addElection();
        const existing = await followUps.findOrCreateForElection(election_id, 'script', ctx);
        await run(election_id);
        expect(headOf(election_id)).toMatchObject({ follow_up_id: existing.follow_up_id, token: existing.token, email_sent_to: OWNER });
        expect(sendEmails.mock.calls[0][0][0].text).toContain(`/follow_up/${existing.token}/yes`);
    });

    describe('when it is retried', () => {
        it('sends once after Keycloak could not be reached', async () => {
            const election_id = await addElection();
            keycloak.setUnavailable();
            await expect(run(election_id)).rejects.toThrow('Keycloak');
            expect(rowsOf(election_id)).toEqual([]);
            keycloak.setUnavailable(false);
            await run(election_id);
            await run(election_id);
            expect(sendEmails).toHaveBeenCalledTimes(1);
        });

        it('sends once after recording failed, with the same Follow-up', async () => {
            const election_id = await addElection();
            jest.spyOn(followUps, 'save').mockRejectedValueOnce(new Error('connection lost'));
            await expect(run(election_id)).rejects.toThrow('connection lost');
            expect(sendEmails).not.toHaveBeenCalled();
            await run(election_id);
            expect(sendEmails).toHaveBeenCalledTimes(1);
            expect(new Set(rowsOf(election_id).map(r => r.follow_up_id)).size).toBe(1);
        });

        it('sends nothing if it stopped between recording and sending', async () => {
            const election_id = await addElection();
            const followUp = await followUps.findOrCreateForElection(election_id, 'test', ctx);
            await followUps.save(followUp, { email_sent_date: new Date().toISOString(), email_sent_to: OWNER }, { updated_by: 'test' }, ctx);
            await run(election_id);
            expect(sendEmails).not.toHaveBeenCalled();
        });

        it('sends nothing more after SendGrid failed, which is already recorded and is not an error for the queue', async () => {
            const election_id = await addElection();
            sendEmails.mockImplementation(async () => {
                expect(headOf(election_id).email_sent_to).toBe(OWNER);
                // What axios throws has the whole message and the API key in it
                throw Object.assign(new Error('connect ETIMEDOUT'), { config: { data: headOf(election_id).token, headers: { Authorization: 'secret-key' } } });
            });
            await run(election_id);
            await run(election_id);
            expect(sendEmails).toHaveBeenCalledTimes(1);
            const logs = th.logger.logs.join('\n');
            expect(logs).toContain('connect ETIMEDOUT');
            expect(logs).not.toContain('secret-key');
            expect(logs).not.toContain(headOf(election_id).token);
        });

        it('sends once when two runs overlap', async () => {
            const election_id = await addElection();
            await Promise.allSettled([run(election_id), run(election_id)]);
            expect(sendEmails).toHaveBeenCalledTimes(1);
        });
    });

    // pg-boss stores what a failed job throws, including every property of the error
    it('keeps the token and the email address out of the logs and the errors it throws', async () => {
        const election_id = await addElection();
        const { token } = await followUps.findOrCreateForElection(election_id, 'test', ctx);
        jest.spyOn(followUps, 'save').mockRejectedValueOnce(Object.assign(new Error('violates check constraint'), { detail: `Failing row contains (${token})` }));
        const err = await run(election_id).catch(e => e);
        expect(err.message).toContain('violates check constraint');
        expect(Object.keys(err)).toEqual([]);
        await run(election_id);
        const logs = th.logger.logs.join('\n');
        expect(logs).toContain(election_id);
        expect(logs).not.toContain(token);
        expect(logs).not.toContain('owner@example.com');
    });
});

const readBody = ({ content, ...rest }: { content: { type: string, value: string }[] }): Record<string, unknown> & { html: string, text: string } => ({
    ...rest,
    text: content.find(c => c.type === 'text/plain')!.value,
    html: content.find(c => c.type === 'text/html')!.value,
});
