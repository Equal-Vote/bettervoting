// What only a real Postgres and pg-boss can check about the follow-up email; followUpEmail.test.ts covers the rest.
// See PostgresTestDatabase for how to turn it on.
jest.unmock('../ServiceLocator');
import { randomUUID } from 'crypto';
import { Pool } from 'pg';
import { Ballot } from '@equal-vote/star-vote-shared/domain_model/Ballot';
import { Election } from '@equal-vote/star-vote-shared/domain_model/Election';
import { FollowUp } from '@equal-vote/star-vote-shared/domain_model/FollowUp';
import { UPDATED_BY_EMAIL_LINK } from '@equal-vote/star-vote-shared/domain_model/VersionInfo';
import { FOLLOW_UP_EMAIL_QUEUE, handleFollowUpEmailEvent, scheduleFollowUpEmail } from '../Controllers/FollowUp';
import { createMigrator } from '../Migrators/migration-utils';
import ServiceLocator from '../ServiceLocator';
import { EventHandler } from '../Services/EventQueue/IEventQueue';
import PGBossEventQueue from '../Services/EventQueue/PGBossEventQueue';
import { createTestDatabase, describeWithPostgres } from './PostgresTestDatabase';
import testInputs from './testInputs';

const ctx = { contextId: 'test' };
const OWNER = testInputs.keycloakUserId;
const DAY_MS = 24 * 60 * 60 * 1000;

describeWithPostgres('Follow-up email on Postgres', () => {
    let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
    let pool: Pool;
    let sendEmails: jest.SpyInstance;
    let getUserEmail: jest.SpyInstance;

    beforeAll(async () => {
        testDatabase = await createTestDatabase();
        process.env.DATABASE_URL = testDatabase.url;
        process.env.DEV_DATABASE = 'FALSE';
        process.env.SENDGRID_FOLLOW_UP_GROUP_ID = '777';
        const { error } = await createMigrator().migrator.migrateToLatest();
        if (error) throw error;
        pool = new Pool({ connectionString: testDatabase.url });
        pool.on('error', () => {}); // dropping the database ends its connections
    }, 60_000);

    afterAll(async () => {
        await pool.end();
        await ServiceLocator.database().destroy();
        await testDatabase?.drop();
    });

    beforeEach(() => {
        sendEmails = jest.spyOn(ServiceLocator.emailService(), 'sendEmails').mockResolvedValue(undefined);
        getUserEmail = jest.spyOn(ServiceLocator.keycloakService(), 'getUserEmail').mockResolvedValue({ email: 'owner@example.com', emailVerified: true });
    });

    afterEach(() => jest.restoreAllMocks());

    const addBallots = (election_id: string, number: number, status = 'submitted') => ServiceLocator.ballotsDb().bulkSubmitBallots(
        Array.from({ length: number }, (_, i) => ({ ballot_id: `${election_id}-${status}-${i}`, election_id, status, date_submitted: Date.now(), votes: [] } as unknown as Ballot)), ctx, 'test');
    // A new owner each time by default, since earlier emails to an owner count
    const addElection = async (election_id: string, end_time: Date, owner_id: string = randomUUID()) => {
        const election = { ...testInputs.Election1, election_id, owner_id, state: 'finalized', end_time: end_time.toISOString() } as Election;
        await ServiceLocator.electionsDb().createElection(election, ctx, 'test');
        await addBallots(election_id, 10);
        return election;
    };
    const versions = (election_id: string) => ServiceLocator.database().selectFrom('followUpsDB').where('election_id', '=', election_id).selectAll().orderBy('update_date').execute();

    const start = async () => new PGBossEventQueue().init({ connectionString: testDatabase.url }, ctx);
    const stop = (queue: PGBossEventQueue) => queue._boss.stop({ graceful: false, destroy: true });
    const job = async () => (await pool.query(`SELECT * FROM pgboss.job WHERE name = $1`, [FOLLOW_UP_EMAIL_QUEUE])).rows[0];
    // Has the same effect as time passing: everything pg-boss knows happened that much longer ago
    const passDays = (days: number) => pool.query(`UPDATE pgboss.job SET startafter = startafter - $1 * interval '1 day',
        createdon = createdon - $1 * interval '1 day', keepuntil = keepuntil - $1 * interval '1 day', startedon = startedon - $1 * interval '1 day'
        WHERE name = $2`, [days, FOLLOW_UP_EMAIL_QUEUE]);
    // What pg-boss runs every few minutes: expiring, archiving and deleting
    const maintain = async (queue: PGBossEventQueue) => {
        const boss = queue._boss as unknown as Record<'expire' | 'archive' | 'purge', () => Promise<void>>;
        await boss.expire();
        await boss.archive();
        await boss.purge();
    };
    const until = async (isDone: () => Promise<boolean> | boolean) => {
        const deadline = Date.now() + 15_000;
        while (!await isDone()) {
            if (Date.now() > deadline) throw new Error('Timed out');
            await new Promise(resolve => setTimeout(resolve, 100));
        }
    };

    it('waits months for its time through maintenance and restarts, retries while Keycloak is down, and sends once', async () => {
        let queue = await start();
        jest.spyOn(ServiceLocator, 'eventQueue').mockImplementation(async () => queue);
        const end_time = new Date(Date.now() + 200 * DAY_MS);
        try {
            await scheduleFollowUpEmail(await addElection('fue1', end_time, OWNER), ctx);
            const added = await job();
            expect(added).toMatchObject({ state: 'created', data: { election_id: 'fue1' } });
            expect(added.startafter.getTime()).toBe(end_time.getTime() + 2 * DAY_MS);

            await passDays(201.9);
            await stop(queue);
            queue = await start();
            queue.subscribe(FOLLOW_UP_EMAIL_QUEUE, handleFollowUpEmailEvent as EventHandler);
            await maintain(queue);
            await new Promise(resolve => setTimeout(resolve, 2000));
            expect(await job()).toMatchObject({ id: added.id, state: 'created' });
            expect(sendEmails).not.toHaveBeenCalled();

            getUserEmail.mockRejectedValue(new Error('Keycloak user lookup failed'));
            await passDays(0.2);
            await until(async () => (await job()).state === 'retry');
            const failed = await job();
            expect(failed.startafter.getTime() - Date.now()).toBeGreaterThan(50_000);
            expect(failed.retrylimit).toBe(10);
            expect(await versions('fue1')).toEqual([]);

            await maintain(queue);
            getUserEmail.mockResolvedValue({ email: 'owner@example.com', emailVerified: true });
            await passDays(0.1);
            await until(async () => (await job()).state === 'completed');
            expect(sendEmails).toHaveBeenCalledTimes(1);
            expect(await versions('fue1')).toMatchObject([
                { head: false, email_sent_date: null, updated_by: 'follow-up email' },
                { head: true, email_sent_to: OWNER, updated_by: 'follow-up email' },
            ]);
        } finally {
            await stop(queue);
        }
    }, 60_000);

    it('sends once when many runs overlap', async () => {
        await addElection('fue2', new Date());
        const runs = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => handleFollowUpEmailEvent({ id: `${i}`, data: { election_id: 'fue2' } })));
        expect(runs.some(r => r.status === 'fulfilled')).toBe(true);
        expect(sendEmails).toHaveBeenCalledTimes(1);
        expect(await versions('fue2')).toHaveLength(2);
    });

    it('does nothing for an election that was deleted', async () => {
        await addElection('fue3', new Date());
        await ServiceLocator.electionsDb().delete('fue3', ctx, 'test');
        await handleFollowUpEmailEvent({ id: '1', data: { election_id: 'fue3' } });
        expect(sendEmails).not.toHaveBeenCalled();
        expect(await versions('fue3')).toEqual([]);
    });

    const run = (election_id: string) => handleFollowUpEmailEvent({ id: election_id, data: { election_id } });
    const followUps = ServiceLocator.followUpsDb;
    const findFollowUp = (election_id: string) => followUps().findOrCreateForElection(election_id, 'test', ctx);
    const saveFollowUp = async (election_id: string, changes: Partial<FollowUp>, updated_by: string) => {
        const current = await findFollowUp(election_id);
        return ServiceLocator.database().transaction().execute(trx => followUps().save(current, changes, { updated_by }, ctx, trx));
    };
    const changeOwner = async (election_id: string, owner_id: string) => {
        const election = (await ServiceLocator.electionsDb().getElectionByID(election_id, ctx))!;
        await ServiceLocator.electionsDb().updateElection({ ...election, owner_id }, ctx, 'test', election.update_date as string);
    };
    const pause = () => new Promise(resolve => setTimeout(resolve, 5)); // so that versions get different times

    it("sends one email when many of an owner's elections are handled at once, more than there are connections", async () => {
        for (let round = 0; round < 5; round++) {
            sendEmails.mockClear();
            const owner = randomUUID();
            const ids = Array.from({ length: 25 }, (_, i) => `burst${round}-${i}`);
            for (const id of ids) await addElection(id, new Date(), owner);
            // Lets every run get past the lookup before any of them records an email
            let arrived = 0;
            let open = () => {};
            const everyoneArrived = new Promise<void>(resolve => { open = resolve; });
            getUserEmail.mockImplementation(async () => {
                if (++arrived === ids.length) open();
                await everyoneArrived;
                return { email: 'owner@example.com', emailVerified: true };
            });
            await Promise.all(ids.map(run)); // none of them fails, so none is retried
            expect(sendEmails).toHaveBeenCalledTimes(1);
            const recorded = await ServiceLocator.database().selectFrom('followUpsDB').where('election_id', 'in', ids).selectAll().execute();
            expect(recorded).toMatchObject([{ head: false, email_sent_to: null }, { head: true, email_sent_to: owner }]);
        }
    }, 60_000);

    it('has no transaction open while calling Keycloak or SendGrid', async () => {
        await addElection('idle', new Date());
        const inTransaction = async () => (await pool.query(`SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE datname = current_database() AND pid <> pg_backend_pid() AND xact_start IS NOT NULL`)).rows[0].n;
        const seen: number[] = [];
        getUserEmail.mockImplementation(async () => {
            seen.push(await inTransaction());
            return { email: 'owner@example.com', emailVerified: true };
        });
        sendEmails.mockImplementation(async () => { seen.push(await inTransaction()); });
        await run('idle');
        expect(seen).toEqual([0, 0]);
    });

    it('counts only the current versions of submitted ballots', async () => {
        await addElection('ballots', new Date());
        await addBallots('ballots', 3, 'saved');
        const ballot = (await ServiceLocator.ballotsDb().getBallotByID('ballots-submitted-0', ctx))!;
        await pause();
        await ServiceLocator.ballotsDb().updateBallot(ballot, ctx, 'test', ballot.update_date as string);
        expect(await ServiceLocator.ballotsDb().countSubmittedBallots('ballots', ctx)).toBe(10);
    });

    it('counts each email once, for the user it was sent to', async () => {
        const [owner, newOwner] = [randomUUID(), randomUUID()];
        await addElection('count1', new Date(), owner);
        await run('count1');
        for (const private_feedback of ['a', 'b', 'c']) await saveFollowUp('count1', { private_feedback }, 'staff-1');
        await changeOwner('count1', newOwner);
        const history = (user_id: string) => ServiceLocator.database().transaction().execute(trx => followUps().getEmailHistory(user_id, ctx, trx));
        expect(await history(owner)).toEqual({ emails: [{ election_id: 'count1', sent_date: expect.stringMatching(/^\d{4}-.*Z$/) }], saved_form: false });
        expect(await history(newOwner)).toEqual({ emails: [], saved_form: false });
        // The history outlives the election
        await ServiceLocator.electionsDb().delete('count1', ctx, 'test');
        expect((await history(owner)).emails).toHaveLength(1);
    });

    it('counts a saved form for the owner at the time and whoever was emailed the link', async () => {
        const [first, second, third] = [randomUUID(), randomUUID(), randomUUID()];
        const savedForm = (user_id: string) => ServiceLocator.database().transaction().execute(async trx => (await followUps().getEmailHistory(user_id, ctx, trx)).saved_form);
        await addElection('saved1', new Date(), first);
        await pause();
        await saveFollowUp('saved1', { case_study_interest: false }, UPDATED_BY_EMAIL_LINK);
        await pause();
        await changeOwner('saved1', second);
        expect([await savedForm(first), await savedForm(second)]).toEqual([true, false]);

        // The email goes to the new owner, who never saved a form. A staff edit doesn't change that.
        await run('saved1');
        expect(sendEmails).toHaveBeenCalledTimes(1);
        await saveFollowUp('saved1', { feedback_read: true }, 'staff-1');
        expect(await savedForm(second)).toBe(false);

        await pause();
        await changeOwner('saved1', third);
        await pause();
        await saveFollowUp('saved1', { case_study_interest: true }, UPDATED_BY_EMAIL_LINK);
        expect([await savedForm(first), await savedForm(second), await savedForm(third)]).toEqual([true, true, true]);
        expect(await savedForm(randomUUID())).toBe(false);

        // Saving only the organization adds no Follow-up version
        const fourth = randomUUID();
        const saveAccount = (updated_by: string, organization_name: string) => ServiceLocator.database().transaction().execute(async trx =>
            ServiceLocator.accountsDb().save(fourth, await ServiceLocator.accountsDb().getByUserId(fourth, ctx), { organization_name }, { updated_by }, ctx, trx));
        await saveAccount('staff-1', 'A');
        expect(await savedForm(fourth)).toBe(false);
        await saveAccount(UPDATED_BY_EMAIL_LINK, 'B');
        await saveAccount('staff-1', 'C');
        expect(await savedForm(fourth)).toBe(true);
    });
});
